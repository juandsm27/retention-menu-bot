const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rmb-'));
process.env.DATA_FILE = path.join(dir, 'db.json');
process.env.MESSAGING_PROVIDER = 'manual';
delete process.env.ANTHROPIC_API_KEY;

const { createApp } = require('../src/server');
const store = require('../src/db');
const retention = require('../src/retention');

let server, base, cookie = '';
async function call(method, url, body, headers = {}) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

test.before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

test('full guest journey', async () => {
  // Owner sets up
  let r = await call('POST', '/api/setup', { name: 'Bella Casa', password: 'secret123', sampleMenu: true });
  assert.equal(r.status, 200); assert.equal(r.json.slug, 'bella-casa');
  r = await call('POST', '/api/setup', { name: 'Other', password: 'secret123' });
  assert.equal(r.status, 403, 'second restaurant needs SETUP_KEY');

  // Open 24/7 so ordering works whatever time the test runs
  const me = (await call('GET', '/api/admin/me')).json;
  for (const d of Object.keys(me.settings.hours)) me.settings.hours[d] = { open: '00:00', close: '00:00', closed: false };
  me.settings.feedback.googleReviewUrl = 'https://g.page/r/test/review';
  assert.equal(me.settings.ordering.enabled, false, 'ordering is off by default');
  me.settings.ordering.enabled = true;
  r = await call('PUT', '/api/admin/settings', me.settings);
  assert.equal(r.status, 200);

  // Guest loads menu
  r = await call('GET', '/api/r/bella-casa');
  assert.equal(r.json.isOpen, true);
  assert.ok(r.json.menu.categories.length > 0);

  // Signs up and gets a welcome reward
  r = await call('POST', '/api/r/bella-casa/signup', { name: 'Mary Johnson', phone: '+1 (555) 014-2290', email: 'mary@example.com', birthday: '06-14', optIn: true });
  assert.equal(r.status, 200);
  assert.match(r.json.reward.code, /^MJ-[A-Z2-9]{4}$/);
  const token = r.json.token;
  const referral = r.json.customer.referralCode;

  // Chat
  r = await call('POST', '/api/r/bella-casa/chat', { message: '¿El pollo es sin gluten?' });
  assert.match(r.json.reply, /Pollo a la parrilla con limón/);
  assert.equal(r.json.item_ids.length, 1);
  const chickenId = r.json.item_ids[0];

  // Order
  r = await call('POST', '/api/r/bella-casa/orders', { items: [{ id: chickenId, qty: 2 }], table: '7' }, { 'x-customer-token': token });

  // WhatsApp number for orders: normalized to digits, bad numbers refused, guest name kept on the order
  {
    const m = (await call('GET', '/api/admin/me')).json;
    m.settings.ordering.whatsapp = '12';
    assert.equal((await call('PUT', '/api/admin/settings', m.settings)).status, 400);
    m.settings.ordering.whatsapp = '+57 300 123 4567';
    const w = await call('PUT', '/api/admin/settings', m.settings);
    assert.equal(w.json.settings.ordering.whatsapp, '573001234567');
    assert.equal((await call('GET', '/api/r/bella-casa')).json.settings.ordering.whatsapp, '573001234567');
    const g = await call('POST', '/api/r/bella-casa/orders', { items: [{ id: chickenId, qty: 1 }], table: '3', note: 'sin cebolla', name: 'Laura' });
    assert.equal(g.status, 200);
    assert.equal(g.json.order.customerName, 'Laura');
    assert.equal(g.json.order.note, 'sin cebolla');
  }
  assert.equal(r.status, 200); assert.equal(r.json.order.total, 36);
  const orderId = r.json.order.id;

  // Feedback
  r = await call('POST', '/api/r/bella-casa/feedback', { rating: 5, comment: 'Great!' });
  assert.equal(r.json.highlightReview, true); assert.ok(r.json.reviewUrl);
  r = await call('POST', '/api/r/bella-casa/feedback', { rating: 2 });
  assert.equal(r.json.highlightReview, false); assert.ok(r.json.reviewUrl, 'low ratings still see the review link');

  // Staff completes the order -> points
  r = await call('PATCH', `/api/admin/orders/${orderId}`, { status: 'completed' });
  assert.equal(r.json.points.added, 36);
  r = await call('PATCH', `/api/admin/orders/${orderId}`, { status: 'completed' });
  assert.equal(r.json.points, null, 'points only once');

  // Friend joins through referral
  r = await call('GET', `/api/r/bella-casa?ref=${referral}`);
  assert.equal(r.json.referredBy, 'Mary');
  r = await call('POST', '/api/r/bella-casa/signup', { name: 'Sam Lee', phone: '5550001111', optIn: true, ref: referral });
  assert.equal(r.json.reward.title, '15% de descuento en su primera visita');
  r = await call('GET', '/api/r/bella-casa/me', null, { 'x-customer-token': token });
  assert.equal(r.json.customer.points, 36);
  assert.equal(r.json.customer.rewards.length, 2, 'welcome + referral thanks');

  // Redeem the welcome code
  const code = r.json.customer.rewards.find(x => x.title === 'Entrada gratis').code;
  r = await call('POST', `/api/admin/rewards/${code}/redeem`);
  assert.equal(r.status, 200);
  r = await call('POST', `/api/admin/rewards/${code}/redeem`);
  assert.equal(r.status, 400, 'cannot redeem twice');

  // Messages were queued for staff (manual mode)
  r = await call('GET', '/api/admin/messages');
  assert.ok(r.json.messages.some(m => m.kind === 'welcome' && m.body.includes('Mary')));
  assert.ok(r.json.messages.some(m => m.kind === 'referral'));
});

test('automations: birthday, expiry reminder, win-back run once', async () => {
  const db = store.get();
  const mary = db.customers.find(c => c.name === 'Mary Johnson');
  // Pretend it's 5 days before her birthday, and she last came 40 days ago.
  const now = new Date(Date.UTC(2027, 5, 9, 15));
  mary.lastVisitAt = new Date(now.getTime() - 40 * 86400000).toISOString();
  const s1 = await retention.runAutomations(now);
  assert.equal(s1.birthday, 1);
  assert.ok(s1.winback >= 1);
  const s2 = await retention.runAutomations(now);
  assert.equal(s2.birthday, 0); assert.equal(s2.winback, 0);

  // A reward expiring in 3 days gets one reminder
  const rw = db.rewards.find(r => r.customerId === mary.id && !r.redeemedAt);
  rw.expiresAt = new Date(Date.now() + 3 * 86400000).toISOString();
  const s3 = await retention.runAutomations(new Date());
  assert.ok(s3.reminders >= 1);
  const s4 = await retention.runAutomations(new Date());
  assert.equal(s4.reminders, 0);
});

test('ordering off blocks orders; setup defaults to an empty menu; visits add points', async () => {
  const me = (await call('GET', '/api/admin/me')).json;
  me.settings.ordering.enabled = false;
  await call('PUT', '/api/admin/settings', me.settings);
  const item = me.menu.categories[0].items[0];
  let r = await call('POST', '/api/r/bella-casa/orders', { items: [{ id: item.id, qty: 1 }] });
  assert.equal(r.status, 400);
  const mary = store.get().customers.find(c => c.name === 'Mary Johnson');
  const before = mary.points;
  r = await call('POST', `/api/admin/customers/${mary.id}/visit`, { amount: '25' });
  assert.equal(r.json.points.added, 25);
  assert.equal(mary.points, before + 25);
  process.env.SETUP_KEY = 'k';
  r = await call('POST', '/api/setup', { name: 'Vacio', password: 'secret123', setupKey: 'k' });
  assert.equal(r.status, 200);
  r = await call('GET', '/api/admin/me');
  assert.equal(r.json.menu.categories.length, 0);
  r = await call('POST', '/api/r/vacio/chat', { message: 'hola' });
  assert.match(r.json.reply, /preparando/);
  await call('POST', '/api/admin/login', { slug: 'bella-casa', password: 'secret123' });
});

test('menu CSV import and validation', async () => {
  let r = await call('POST', '/api/admin/menu/import', { mode: 'replace', csv: 'categoria,nombre,descripcion,precio,etiquetas,alergenos\nTacos,Al pastor,"Cerdo, piña",4.5,picante|popular,\nTacos,Hongos,Champiñones,4,vegano|sin gluten,' });
  assert.equal(r.json.imported, 2);
  assert.equal(r.json.menu.categories[0].items[0].price, 4.5);
  r = await call('POST', '/api/r/bella-casa/chat', { message: '¿qué es vegano?' });
  assert.match(r.json.reply, /vegan/);
  r = await call('PUT', '/api/admin/settings', { timezone: 'Not/AZone' });
  assert.equal(r.status, 400);
});

test('branding: logo and colors reach the guest page, bad values are refused', async () => {
  const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  let r = await call('PUT', '/api/admin/settings', { brandColor: '#c2410c', accentColor: '#9a3412', backgroundColor: '#fbf5ec', fontStyle: 'clasica', logoUrl: logo, showNameWithLogo: false });
  assert.equal(r.status, 200);
  r = await call('GET', '/api/r/bella-casa');
  const s = r.json.settings;
  assert.equal(s.brandColor, '#c2410c'); assert.equal(s.backgroundColor, '#fbf5ec'); assert.equal(s.fontStyle, 'clasica');
  assert.equal(s.logoUrl, logo); assert.equal(s.showNameWithLogo, false);
  for (const bad of [{ brandColor: 'red' }, { backgroundColor: '#12' }, { logoUrl: 'javascript:alert(1)' }, { logoUrl: 'http://insecure.example/logo.png' }]) {
    r = await call('PUT', '/api/admin/settings', bad);
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
});
