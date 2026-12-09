// The "AI menu": answers guest questions using only the restaurant's own menu.
// - With ANTHROPIC_API_KEY set, Claude answers (natural language, any phrasing, any language).
// - Without it, a built-in rule engine handles the common questions (dietary, allergens,
//   price, "do you have chicken", hours, location, recommendations). No cost, no setup.
const { hoursText, isOpen, money } = require('./util');

const DIET = [
  { tag: 'gluten-free', label: 'gluten-free', words: ['gluten free', 'gluten-free', 'gf', 'celiac', 'coeliac', 'no gluten', 'without gluten', 'gluten'] },
  { tag: 'vegan', label: 'vegan', words: ['vegan', 'plant based', 'plant-based'] },
  { tag: 'vegetarian', label: 'vegetarian', words: ['vegetarian', 'veggie', 'meatless', 'no meat'] },
  { tag: 'dairy-free', label: 'dairy-free', words: ['dairy free', 'dairy-free', 'lactose', 'no dairy', 'without dairy', 'dairy'] },
  { tag: 'nut-free', label: 'nut-free', words: ['nut free', 'nut-free', 'no nuts', 'nut allergy', 'without nuts', 'nuts', 'peanut'] },
  { tag: 'spicy', label: 'spicy', words: ['spicy', 'hot', 'picante', 'chili'] },
];
// For allergen-type tags an item also qualifies when its allergen list is filled in and doesn't contain it.
const ALLERGEN_FOR_TAG = { 'gluten-free': 'gluten', 'dairy-free': 'dairy', 'nut-free': 'nuts' };

const STOP = new Set(('a an the is are do does did you your yours we our have has any some what whats which ' +
  'can could i me my to of for on in with without and or but please there it its this that these those ' +
  'menu dish dishes option options food foods something thing things anything item items get got want would like ' +
  'like how much many about tell show give recommend suggest good best free no not one ones serve offer ' +
  'has have available today tonight under less than cheap cheapest price prices cost costs order eat ' +
  'hi hello hey thanks thank yes ok okay contain contains made allergic allergy safe kind kinds type types also ' +
  'popular favorite favourite signature must try make more other else').split(' '));

function stem(w) {
  w = w.toLowerCase();
  if (w.length > 4 && /(sh|ch|x|ss)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}
const words = s => String(s || '').toLowerCase().match(/[a-z0-9áéíóúñü']+/g) || [];

function flatItems(menu) {
  const out = [];
  for (const c of menu.categories || []) for (const it of c.items || []) {
    if (it.available === false) continue;
    out.push({ ...it, category: c.name });
  }
  return out;
}

function satisfies(item, tag) {
  const tags = (item.tags || []).map(t => t.toLowerCase());
  if (tags.includes(tag)) return true;
  if (tag === 'vegetarian' && tags.includes('vegan')) return true;
  // Allergen-type questions: a dish whose allergen list is filled in and doesn't contain it counts as free of it.
  const a = ALLERGEN_FOR_TAG[tag];
  const al = (item.allergens || []).map(x => x.toLowerCase());
  if (a && al.length && !al.includes(a) && !(a === 'nuts' && al.includes('peanuts'))) return true;
  return false;
}
function hasAllergen(item, tag) {
  const a = ALLERGEN_FOR_TAG[tag];
  return a && (item.allergens || []).map(x => x.toLowerCase()).includes(a);
}

function listNames(items) {
  const n = items.map(i => i.name);
  if (n.length <= 1) return n.join('');
  return `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

function ruleAnswer(question, restaurant) {
  const s = restaurant.settings;
  const q = ` ${String(question || '').toLowerCase()} `;
  const all = flatItems(restaurant.menu);
  const cur = v => money(v, s.currency, s.locale);
  const result = (reply, items = []) => ({ reply, item_ids: items.slice(0, 6).map(i => i.id), engine: 'rules' });

  if (/^\s*(hi|hello|hey|hola|good (morning|evening|afternoon))\b[\s!.]*$/.test(q)) {
    return result(`Hi! I can help you pick something from the ${s.name} menu. Ask me things like "what's gluten-free?" or "anything under ${cur(15)}?"`);
  }
  if (/\b(hours?|open|close|closing|opening)\b/.test(q) && !/\bopen(ed)? (a|the)\b/.test(q)) {
    const open = isOpen(s.hours, s.timezone);
    return result(`We're ${open ? 'open right now' : 'closed right now'}. Our hours:\n${hoursText(s.hours)}`);
  }
  if (/\b(address|where are you|location|located|parking|directions)\b/.test(q)) {
    return result(s.address ? `You'll find us at ${s.address}.` : 'Please ask your server for directions.');
  }
  if (/\b(phone|call|reservation|reserve|book a table)\b/.test(q)) {
    return result(s.phone ? `You can reach us at ${s.phone}.` : 'Please ask your server about reservations.');
  }
  if (/\b(points?|rewards?|loyalty|birthday|coupon|discount|code)\b/.test(q)) {
    const bits = [];
    if (s.loyalty.enabled) bits.push(`you earn ${s.loyalty.pointsPerUnit} point${s.loyalty.pointsPerUnit === 1 ? '' : 's'} per ${cur(1)} spent, and at ${s.loyalty.rewardThreshold} points you get ${s.loyalty.rewardTitle}`);
    if (s.birthday.enabled) bits.push(`we send you a birthday gift (${s.birthday.rewardTitle})`);
    if (s.referral.enabled) bits.push(`when you bring a friend you get ${s.referral.referrerRewardTitle} and they get ${s.referral.friendRewardTitle}`);
    return result(bits.length ? `As a member, ${bits.join('; ')}. Tap "My rewards" to see your codes.` : 'Ask your server about current offers.');
  }

  // Dietary constraints
  const diets = DIET.filter(d => d.words.some(w => q.includes(` ${w} `) || q.includes(` ${w}?`) || q.includes(` ${w},`) || q.includes(` ${w}.`)));
  const dietWordSet = new Set(diets.flatMap(d => d.words.flatMap(words)));

  // Price limit
  let maxPrice = null;
  const pm = q.match(/(?:under|below|less than|max|cheaper than|up to)\s*\$?\s*(\d+(?:\.\d+)?)/);
  if (pm) maxPrice = Number(pm[1]);
  const wantsCheap = /\b(cheap|cheapest|budget|affordable|inexpensive)\b/.test(q);
  const wantsPopular = /\b(recommend|suggest|popular|best|favou?rite|signature|must try|special)\b/.test(q);

  // Keyword search over names, descriptions and categories
  const kws = [...new Set(words(q).filter(w => !STOP.has(w) && !dietWordSet.has(w) && !/^\d/.test(w) && w.length > 1).map(stem))];
  const itemStems = it => new Set(words(`${it.name} ${it.description} ${it.category} ${(it.tags || []).join(' ')}`).map(stem));
  let matched = all;
  let matchedKw = [];
  if (kws.length) {
    const hits = all.filter(it => { const st = itemStems(it); return kws.some(k => st.has(k)); });
    matchedKw = kws.filter(k => all.some(it => itemStems(it).has(k)));
    if (hits.length) matched = hits;
    else if (!diets.length && maxPrice == null && !wantsCheap && !wantsPopular) {
      const fav = all.filter(i => satisfies(i, 'popular')).slice(0, 3);
      return result(`I couldn't find "${kws.join(' ')}" on our menu.${fav.length ? ` Our guests love ${listNames(fav)}:` : ''}`, fav);
    }
  }

  if (maxPrice != null) matched = matched.filter(i => Number(i.price) <= maxPrice);
  if (wantsCheap) matched = [...matched].sort((a, b) => a.price - b.price);

  const kwLabel = matchedKw.length ? matchedKw.join(' ') : '';
  const lines = [];
  let show = matched;

  if (diets.length) {
    const ok = matched.filter(i => diets.every(d => satisfies(i, d.tag)));
    const notOk = matched.filter(i => !ok.includes(i));
    const label = diets.map(d => d.label).join(' and ');
    const allergyish = diets.some(d => ALLERGEN_FOR_TAG[d.tag]);
    if (kwLabel && matched.length) {
      if (!ok.length) {
        const alt = all.filter(i => diets.every(d => satisfies(i, d.tag))).slice(0, 4);
        lines.push(`${matched.length === 1 ? `No, ${matched[0].name} isn't ${label}` : `None of our ${kwLabel} dishes are ${label}`}, sorry.${alt.length ? ` Here are some ${label} options:` : ''}`);
        show = alt;
      } else if (notOk.length) {
        const contains = notOk.filter(i => diets.some(d => hasAllergen(i, d.tag)));
        lines.push(`${contains.length ? `${listNames(contains)} ${contains.length > 1 ? 'are' : 'is'} not ${label}` : `Not all of them are ${label}`}, but ${listNames(ok)} ${ok.length > 1 ? 'are' : 'is'}. I'd go with ${ok.length > 1 ? 'one of these' : 'this one'}:`);
        show = ok;
      } else {
        lines.push(`Yes! ${ok.length > 1 ? `All ${ok.length} are` : `${ok[0].name} is`} ${label}:`);
        show = ok;
      }
    } else {
      show = ok;
      lines.push(ok.length ? `Here's what we have that's ${label}${maxPrice != null ? ` under ${cur(maxPrice)}` : ''}:` : `I don't see anything ${label}${maxPrice != null ? ` under ${cur(maxPrice)}` : ''}. Please ask your server.`);
    }
    if (allergyish) {
      lines[lines.length - 1] = lines[lines.length - 1].replace(/:$/, '.');
      lines.push('If you have a severe allergy, please also tell your server so the kitchen can take care.');
    }
  } else if (kwLabel) {
    lines.push(matched.length ? `Yes! We have ${matched.length} ${kwLabel} option${matched.length > 1 ? 's' : ''}${maxPrice != null ? ` under ${cur(maxPrice)}` : ''}:` : `Nothing with ${kwLabel} under ${cur(maxPrice)}, sorry.`);
  } else if (maxPrice != null || wantsCheap) {
    lines.push(matched.length ? (maxPrice != null ? `Here's what's under ${cur(maxPrice)}:` : 'Our most affordable picks:') : `Nothing under ${cur(maxPrice)}, sorry.`);
  } else if (wantsPopular) {
    const fav = all.filter(i => satisfies(i, 'popular'));
    show = fav.length ? fav : all.slice(0, 4);
    lines.push(fav.length ? "Here are our guests' favorites:" : 'A few good places to start:');
  } else {
    return result(`I can answer questions about our dishes, prices, ingredients, allergens and hours. Try "what's vegan?", "do you have chicken?" or "anything under ${cur(12)}?"`);
  }
  return result(lines.join(' ').replace(/:$/, ':'), show);
}

// ---------- Claude ----------
let client = null;
function getClient() {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) return null;
  if (!client) {
    const Anthropic = require('@anthropic-ai/sdk').default || require('@anthropic-ai/sdk');
    client = new Anthropic();
  }
  return client;
}

const SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string', description: 'Short, friendly answer for the guest (1-3 sentences).' },
    item_ids: { type: 'array', items: { type: 'string' }, description: 'IDs of menu items to show as tappable cards, best first. Empty if none.' },
  },
  required: ['reply', 'item_ids'],
  additionalProperties: false,
};

function systemPrompt(restaurant) {
  const s = restaurant.settings;
  const menu = flatItems(restaurant.menu).map(i => ({
    id: i.id, name: i.name, category: i.category, price: i.price, description: i.description,
    tags: i.tags, allergens: i.allergens,
  }));
  return [
    `You are "${s.ai.assistantName}", the menu assistant for the restaurant ${s.name}. Guests are at the table, scanning a QR code on their phone.`,
    'Answer only from the menu and restaurant facts below. Never invent dishes, prices, ingredients or allergen facts.',
    'Tags like "gluten-free" or "vegan" are set by the restaurant. The allergens list is what the dish contains. If allergen information is missing or uncertain, say so, and for any allergy question remind the guest to tell their server.',
    'Recommend specific dishes and put their ids in item_ids so the guest can add them to their order. Keep replies short and warm. Reply in the guest\'s language.',
    `Prices are in ${s.currency}. Restaurant is ${isOpen(s.hours, s.timezone) ? 'open' : 'closed'} right now.`,
    `Hours:\n${hoursText(s.hours)}`,
    s.address ? `Address: ${s.address}` : '',
    s.phone ? `Phone: ${s.phone}` : '',
    s.ai.extraInstructions ? `Owner notes: ${s.ai.extraInstructions}` : '',
    `Menu (JSON):\n${JSON.stringify(menu)}`,
  ].filter(Boolean).join('\n\n');
}

async function claudeAnswer(question, history, restaurant) {
  const c = getClient();
  const msgs = [];
  for (const h of (history || []).slice(-8)) {
    if (h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim()) {
      msgs.push({ role: h.role, content: h.content.slice(0, 1000) });
    }
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  // Merge consecutive same-role turns
  const merged = [];
  for (const m of msgs) {
    if (merged.length && merged[merged.length - 1].role === m.role) merged[merged.length - 1].content += `\n${m.content}`;
    else merged.push({ ...m });
  }
  if (merged.length && merged[merged.length - 1].role === 'user') merged.pop();
  merged.push({ role: 'user', content: String(question).slice(0, 1000) });

  const response = await c.beta.messages.create({
    model: process.env.CLAUDE_MODEL || 'claude-opus-5-5',
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: systemPrompt(restaurant),
    messages: merged,
    output_config: { effort: process.env.CLAUDE_EFFORT || 'low', format: { type: 'json_schema', schema: SCHEMA } },
  });
  if (response.stop_reason === 'refusal') throw new Error('refusal');
  const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const parsed = JSON.parse(text);
  const valid = new Set(flatItems(restaurant.menu).map(i => i.id));
  return { reply: String(parsed.reply || ''), item_ids: (parsed.item_ids || []).filter(id => valid.has(id)).slice(0, 6), engine: 'claude' };
}

async function answer(question, history, restaurant) {
  if (getClient()) {
    try { return await claudeAnswer(question, history, restaurant); }
    catch (e) { console.warn('[chat] Claude failed, using rules:', e.message); }
  }
  return ruleAnswer(question, restaurant);
}

module.exports = { answer, ruleAnswer, flatItems };
