// Rewards, points and the automated follow-ups that bring guests back.
const store = require('./db');
const messaging = require('./messaging');
const { newId, rewardCode, render, addDays, daysBetween, localNow } = require('./util');

function publicLink(restaurant) {
  const base = (restaurant.settings.publicUrl || process.env.PUBLIC_URL || '').replace(/\/$/, '');
  return base ? `${base}/r/${restaurant.slug}` : '';
}

function vars(restaurant, customer, reward) {
  return {
    name: customer.name,
    first_name: (customer.name || '').split(/\s+/)[0] || 'cliente',
    restaurant: restaurant.settings.name,
    reward: reward ? reward.title : '',
    code: reward ? reward.code : '',
    days_left: reward ? Math.max(0, daysBetween(new Date(), reward.expiresAt)) : '',
    points: customer.points || 0,
    link: publicLink(restaurant),
    referral_link: publicLink(restaurant) ? `${publicLink(restaurant)}?ref=${customer.referralCode}` : '',
  };
}

function issueReward(restaurant, customer, { type, title, validDays }) {
  const db = store.get();
  const existing = new Set(db.rewards.filter(r => r.restaurantId === restaurant.id).map(r => r.code));
  const reward = {
    id: newId('rwd'), restaurantId: restaurant.id, customerId: customer.id, type, title,
    code: rewardCode(customer.name, existing),
    createdAt: new Date().toISOString(),
    expiresAt: addDays(new Date(), Number(validDays) || 14).toISOString(),
    redeemedAt: null,
  };
  db.rewards.push(reward);
  store.save();
  return reward;
}

async function notify(restaurant, customer, kind, templateKey, reward) {
  const body = render(restaurant.settings.templates[templateKey], vars(restaurant, customer, reward));
  return messaging.queue({ restaurant, customer, kind, body });
}

function activeRewards(customerId) {
  const now = Date.now();
  return store.get().rewards.filter(r => r.customerId === customerId && !r.redeemedAt && new Date(r.expiresAt).getTime() > now);
}

// Award points for a completed order. Issues a loyalty reward each time the threshold is reached.
async function awardPoints(restaurant, customer, amount) {
  const L = restaurant.settings.loyalty;
  if (!L.enabled || !customer) return { added: 0, rewards: [] };
  const added = Math.floor(Number(amount) * Number(L.pointsPerUnit || 0));
  customer.points = (customer.points || 0) + added;
  customer.lifetimePoints = (customer.lifetimePoints || 0) + added;
  const rewards = [];
  const threshold = Number(L.rewardThreshold) || 0;
  while (threshold > 0 && customer.points >= threshold) {
    customer.points -= threshold;
    const r = issueReward(restaurant, customer, { type: 'loyalty', title: L.rewardTitle, validDays: L.rewardValidDays });
    rewards.push(r);
    await notify(restaurant, customer, 'loyalty', 'loyaltyReward', r);
  }
  store.save();
  return { added, rewards };
}

function once(key) {
  const db = store.get();
  if (db.automationLog.includes(key)) return false;
  db.automationLog.push(key);
  store.save();
  return true;
}

// Runs every few minutes. Every check is idempotent (dedupe keys), so running it often is safe.
async function runAutomations(now = new Date()) {
  const db = store.get();
  const summary = { birthday: 0, reminders: 0, winback: 0 };
  for (const restaurant of db.restaurants) {
    const s = restaurant.settings;
    const today = localNow(s.timezone, now);
    const customers = db.customers.filter(c => c.restaurantId === restaurant.id);

    // Birthday: N days before, issue a gift + message (once per year).
    if (s.birthday.enabled) {
      for (const c of customers) {
        if (!c.birthday) continue; // "MM-DD"
        const [mm, dd] = c.birthday.split('-').map(Number);
        if (!mm || !dd) continue;
        let bday = Date.UTC(today.year, mm - 1, dd);
        const todayUtc = Date.UTC(today.year, today.month - 1, today.dom);
        if (bday < todayUtc) bday = Date.UTC(today.year + 1, mm - 1, dd);
        const daysTo = Math.round((bday - todayUtc) / 86400000);
        if (daysTo <= Number(s.birthday.daysBefore) && once(`bday:${c.id}:${new Date(bday).getUTCFullYear()}`)) {
          const r = issueReward(restaurant, c, { type: 'birthday', title: s.birthday.rewardTitle, validDays: Number(s.birthday.validDays) + daysTo });
          await notify(restaurant, c, 'birthday', 'birthday', r);
          summary.birthday++;
        }
      }
    }

    // Reward about to expire: one reminder per reward.
    if (s.reminders.enabled) {
      for (const r of db.rewards.filter(r => r.restaurantId === restaurant.id && !r.redeemedAt)) {
        const left = daysBetween(now, r.expiresAt);
        if (left > 0 && left <= Number(s.reminders.daysBeforeExpiry) && once(`remind:${r.id}`)) {
          const c = customers.find(x => x.id === r.customerId);
          if (c) { await notify(restaurant, c, 'reminder', 'rewardReminder', r); summary.reminders++; }
        }
      }
    }

    // Win-back: no visit for N days. At most once per absence period.
    if (s.winback.enabled) {
      for (const c of customers) {
        const last = c.lastVisitAt || c.createdAt;
        if (daysBetween(last, now) >= Number(s.winback.afterDays) && once(`winback:${c.id}:${last}`)) {
          await notify(restaurant, c, 'winback', 'winback', null);
          summary.winback++;
        }
      }
    }
  }
  return summary;
}

module.exports = { issueReward, notify, activeRewards, awardPoints, runAutomations, publicLink, vars };
