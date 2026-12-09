const path = require('path');
const express = require('express');
const QRCode = require('qrcode');
const store = require('./db');
const chat = require('./chat');
const messaging = require('./messaging');
const retention = require('./retention');
const { defaultSettings, sampleMenu } = require('./defaults');
const U = require('./util');

function createApp() {
  const db = store.load();
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));
  app.use('/static', express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));

  const page = file => (req, res) => res.sendFile(path.join(__dirname, '..', 'public', file));
  app.get('/', (req, res) => res.redirect(db.restaurants.length ? '/admin' : '/setup'));
  app.get('/r/:slug', page('menu.html'));
  app.get(['/admin', '/setup'], page('admin.html'));
  app.get('/health', (req, res) => res.json({ ok: true }));

  const bySlug = slug => db.restaurants.find(r => r.slug === String(slug).toLowerCase());
  const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

  // ---------- Guest side ----------
  function restaurantParam(req, res, next) {
    const r = bySlug(req.params.slug);
    if (!r) return bad(res, 'Restaurante no encontrado', 404);
    req.restaurant = r;
    const tok = U.unsign(req.get('x-customer-token'), db.meta.secret);
    req.customer = tok && tok.r === r.id ? db.customers.find(c => c.id === tok.c) : null;
    next();
  }

  function publicCustomer(c) {
    if (!c) return null;
    return {
      name: c.name, firstName: c.name.split(/\s+/)[0], points: c.points || 0, referralCode: c.referralCode,
      rewards: retention.activeRewards(c.id).map(r => ({ code: r.code, title: r.title, type: r.type, expiresAt: r.expiresAt })),
    };
  }

  app.get('/api/r/:slug', restaurantParam, (req, res) => {
    const r = req.restaurant, s = r.settings;
    const ref = req.query.ref ? db.customers.find(c => c.restaurantId === r.id && c.referralCode === String(req.query.ref).toUpperCase()) : null;
    res.json({
      slug: r.slug,
      settings: {
        name: s.name, tagline: s.tagline, currency: s.currency, locale: s.locale, brandColor: s.brandColor, accentColor: s.accentColor, backgroundColor: s.backgroundColor, fontStyle: s.fontStyle, logoUrl: s.logoUrl, showNameWithLogo: s.showNameWithLogo,
        address: s.address, phone: s.phone, ordering: s.ordering, welcomeOffer: s.welcomeOffer,
        loyalty: { enabled: s.loyalty.enabled, pointsPerUnit: s.loyalty.pointsPerUnit, rewardThreshold: s.loyalty.rewardThreshold, rewardTitle: s.loyalty.rewardTitle },
        referral: s.referral, feedback: { enabled: s.feedback.enabled, hasReviewLink: !!s.feedback.googleReviewUrl, reviewPromptMinStars: s.feedback.reviewPromptMinStars },
        assistantName: s.ai.assistantName,
      },
      hoursText: U.hoursText(s.hours),
      isOpen: U.isOpen(s.hours, s.timezone),
      menu: { categories: r.menu.categories.map(c => ({ ...c, items: c.items.filter(i => i.available !== false) })).filter(c => c.items.length) },
      referredBy: ref ? ref.name.split(/\s+/)[0] : null,
      customer: publicCustomer(req.customer),
      aiEnabled: !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
    });
  });

  app.post('/api/r/:slug/signup', restaurantParam, ah(async (req, res) => {
    const r = req.restaurant, s = r.settings;
    const name = String(req.body.name || '').trim().slice(0, 80);
    const phone = U.normalizePhone(req.body.phone);
    const email = String(req.body.email || '').trim().slice(0, 120);
    let birthday = String(req.body.birthday || '').trim(); // "MM-DD" or "YYYY-MM-DD"
    if (/^\d{4}-\d{2}-\d{2}$/.test(birthday)) birthday = birthday.slice(5);
    if (birthday && !/^\d{2}-\d{2}$/.test(birthday)) birthday = '';
    if (!name) return bad(res, 'Escribe tu nombre');
    if (phone.replace('+', '').length < 7) return bad(res, 'Escribe un número de teléfono válido');
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad(res, 'Revisa tu correo');

    let c = db.customers.find(x => x.restaurantId === r.id && x.phone === phone);
    const isNew = !c;
    if (!c) {
      const codes = new Set(db.customers.filter(x => x.restaurantId === r.id).map(x => x.referralCode));
      c = {
        id: U.newId('cus'), restaurantId: r.id, name, phone, email, birthday, optIn: !!req.body.optIn,
        points: 0, lifetimePoints: 0, visits: 0, referralCode: U.rewardCode(name, codes).replace('-', ''),
        referredBy: null, createdAt: new Date().toISOString(), lastVisitAt: new Date().toISOString(),
      };
      db.customers.push(c);
    } else {
      Object.assign(c, { name, email: email || c.email, birthday: birthday || c.birthday, optIn: !!req.body.optIn || c.optIn, lastVisitAt: new Date().toISOString() });
    }

    let reward = null;
    if (isNew) {
      const referrer = req.body.ref ? db.customers.find(x => x.restaurantId === r.id && x.referralCode === String(req.body.ref).toUpperCase() && x.id !== c.id) : null;
      if (referrer && s.referral.enabled) {
        c.referredBy = referrer.id;
        reward = retention.issueReward(r, c, { type: 'referral', title: s.referral.friendRewardTitle, validDays: s.referral.validDays });
        const thanks = retention.issueReward(r, referrer, { type: 'referral', title: s.referral.referrerRewardTitle, validDays: s.referral.validDays });
        await retention.notify(r, referrer, 'referral', 'referralThanks', thanks);
      } else if (s.welcomeOffer.enabled) {
        reward = retention.issueReward(r, c, { type: 'welcome', title: s.welcomeOffer.title, validDays: s.welcomeOffer.validDays });
      }
      if (reward) await retention.notify(r, c, 'welcome', 'welcome', reward);
    }
    store.save();
    const token = U.sign({ r: r.id, c: c.id }, db.meta.secret);
    res.json({ token, isNew, reward: reward && { code: reward.code, title: reward.title, expiresAt: reward.expiresAt }, customer: publicCustomer(c) });
  }));

  app.get('/api/r/:slug/me', restaurantParam, (req, res) => {
    if (!req.customer) return bad(res, 'No has iniciado sesión', 401);
    res.json({ customer: publicCustomer(req.customer) });
  });

  const hits = new Map();
  function rateLimit(limit, windowMs) {
    return (req, res, next) => {
      const key = `${req.path}:${req.ip}`, now = Date.now();
      const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
      if (arr.length >= limit) return bad(res, 'Demasiadas solicitudes, espera un momento', 429);
      arr.push(now); hits.set(key, arr); next();
    };
  }

  app.post('/api/r/:slug/chat', rateLimit(30, 60000), restaurantParam, ah(async (req, res) => {
    const q = String(req.body.message || '').trim();
    if (!q) return bad(res, 'Mensaje vacío');
    res.json(await chat.answer(q, req.body.history, req.restaurant));
  }));

  app.post('/api/r/:slug/orders', rateLimit(10, 60000), restaurantParam, (req, res) => {
    const r = req.restaurant, s = r.settings;
    if (!s.ordering.enabled) return bad(res, 'Los pedidos desde la mesa están desactivados. Pídele a tu mesero.');
    if (!s.ordering.allowWhenClosed && !U.isOpen(s.hours, s.timezone)) return bad(res, 'Estamos cerrados ahora, así que no podemos recibir pedidos.');
    const items = chat.flatItems(r.menu);
    const lines = [];
    for (const l of req.body.items || []) {
      const it = items.find(i => i.id === l.id);
      const qty = Math.max(1, Math.min(50, parseInt(l.qty, 10) || 1));
      if (it) lines.push({ itemId: it.id, name: it.name, price: Number(it.price), qty });
    }
    if (!lines.length) return bad(res, 'Tu pedido está vacío');
    const total = Math.round(lines.reduce((a, l) => a + l.price * l.qty, 0) * 100) / 100;
    const order = {
      id: U.newId('ord'), number: db.orders.filter(o => o.restaurantId === r.id).length + 1,
      restaurantId: r.id, customerId: req.customer ? req.customer.id : null,
      customerName: req.customer ? req.customer.name : (String(req.body.name || '').trim().slice(0, 60) || 'Invitado'),
      table: String(req.body.table || '').slice(0, 20), note: String(req.body.note || '').slice(0, 300),
      items: lines, total, status: 'new', createdAt: new Date().toISOString(),
    };
    db.orders.push(order);
    if (req.customer) req.customer.lastVisitAt = order.createdAt;
    store.save();
    res.json({ order: { id: order.id, number: order.number, total, items: lines, customerName: order.customerName, table: order.table, note: order.note } });
  });

  app.post('/api/r/:slug/feedback', rateLimit(5, 60000), restaurantParam, (req, res) => {
    const r = req.restaurant, s = r.settings;
    const rating = Math.max(1, Math.min(5, parseInt(req.body.rating, 10) || 0));
    if (!rating) return bad(res, 'Elige una calificación');
    db.feedback.push({
      id: U.newId('fb'), restaurantId: r.id, customerId: req.customer ? req.customer.id : null,
      customerName: req.customer ? req.customer.name : 'Invitado', orderId: req.body.orderId || null,
      rating, comment: String(req.body.comment || '').slice(0, 1000), createdAt: new Date().toISOString(),
    });
    store.save();
    // Every guest may be invited to post a public review (Google does not allow asking only happy guests).
    // reviewPromptMinStars only controls how strongly we highlight it.
    res.json({
      reviewUrl: s.feedback.googleReviewUrl || null,
      highlightReview: rating >= Number(s.feedback.reviewPromptMinStars || 4),
    });
  });

  // ---------- Admin ----------
  const COOKIE = 'rmb_admin';
  function auth(req, res, next) {
    const raw = (req.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`));
    const tok = raw && U.unsign(decodeURIComponent(raw.slice(COOKIE.length + 1)), db.meta.secret);
    const r = tok && db.restaurants.find(x => x.id === tok.r);
    if (!r) return bad(res, 'Inicia sesión', 401);
    req.restaurant = r;
    next();
  }
  function setCookie(res, restaurant) {
    const tok = U.sign({ r: restaurant.id, exp: Date.now() + 30 * 86400000 }, db.meta.secret);
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(tok)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${secure}`);
  }

  app.get('/api/setup', (req, res) => res.json({ needsKey: db.restaurants.length > 0, hasSetupKey: !!process.env.SETUP_KEY }));
  app.post('/api/setup', (req, res) => {
    // The first restaurant can be created freely. More restaurants need SETUP_KEY.
    if (db.restaurants.length > 0) {
      if (!process.env.SETUP_KEY) return bad(res, 'Configura la variable SETUP_KEY en el servidor para agregar más restaurantes.', 403);
      if (req.body.setupKey !== process.env.SETUP_KEY) return bad(res, 'Clave de configuración incorrecta', 403);
    }
    const name = String(req.body.name || '').trim();
    const slug = String(req.body.slug || name).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').slice(0, 40);
    const password = String(req.body.password || '');
    if (!name) return bad(res, 'Escribe el nombre del restaurante');
    if (!slug) return bad(res, 'Escribe un nombre para la dirección web');
    if (password.length < 8) return bad(res, 'La contraseña necesita al menos 8 caracteres');
    if (bySlug(slug)) return bad(res, 'Esa dirección web ya está en uso');
    const r = {
      id: U.newId('rst'), slug, passwordHash: U.hashPassword(password), createdAt: new Date().toISOString(),
      settings: defaultSettings(name), menu: req.body.sampleMenu === true ? sampleMenu() : { categories: [] },
    };
    db.restaurants.push(r);
    store.save();
    setCookie(res, r);
    res.json({ slug });
  });

  app.post('/api/admin/login', rateLimit(10, 60000), (req, res) => {
    const r = bySlug(req.body.slug || '');
    if (!r || !U.verifyPassword(String(req.body.password || ''), r.passwordHash)) return bad(res, 'Restaurante o contraseña incorrectos', 401);
    setCookie(res, r);
    res.json({ slug: r.slug });
  });
  app.post('/api/admin/logout', (req, res) => {
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; Max-Age=0`);
    res.json({ ok: true });
  });
  app.post('/api/admin/password', auth, (req, res) => {
    if (!U.verifyPassword(String(req.body.current || ''), req.restaurant.passwordHash)) return bad(res, 'La contraseña actual es incorrecta', 403);
    if (String(req.body.next || '').length < 8) return bad(res, 'La nueva contraseña necesita al menos 8 caracteres');
    req.restaurant.passwordHash = U.hashPassword(req.body.next);
    store.save();
    res.json({ ok: true });
  });

  app.get('/api/admin/me', auth, (req, res) => {
    const r = req.restaurant;
    res.json({
      slug: r.slug, settings: r.settings, menu: r.menu,
      guestUrl: `${req.protocol}://${req.get('host')}/r/${r.slug}`,
      messagingProvider: messaging.provider(),
      aiEnabled: !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
    });
  });

  // Merge only known keys so a bad request can't wipe the settings shape.
  function mergeKnown(target, src) {
    for (const k of Object.keys(target)) {
      if (!(k in (src || {}))) continue;
      const tv = target[k], sv = src[k];
      if (tv && typeof tv === 'object' && !Array.isArray(tv)) { if (sv && typeof sv === 'object') mergeKnown(tv, sv); }
      else if (typeof tv === 'number') { const n = Number(sv); if (!Number.isNaN(n)) target[k] = n; }
      else if (typeof tv === 'boolean') target[k] = !!sv;
      else target[k] = String(sv ?? '');
    }
    return target;
  }
  app.put('/api/admin/settings', auth, (req, res) => {
    const s = req.restaurant.settings;
    // Keep any new default keys added in later versions.
    const fresh = defaultSettings(s.name);
    const merged = mergeKnown(mergeKnown(fresh, s), req.body || {});
    try { new Intl.DateTimeFormat('en-US', { timeZone: merged.timezone }); } catch { return bad(res, `Zona horaria desconocida "${merged.timezone}"`); }
    try { new Intl.NumberFormat(merged.locale, { style: 'currency', currency: merged.currency }); } catch { return bad(res, 'Moneda o formato regional desconocido'); }
    const hex = /^#[0-9a-f]{6}$/i;
    if (!hex.test(merged.brandColor)) return bad(res, 'El color principal debe ser un color como #8b5cf6');
    if (merged.accentColor && !hex.test(merged.accentColor)) return bad(res, 'El color de acento debe ser un color como #f59e0b');
    if (!hex.test(merged.backgroundColor)) return bad(res, 'El color de fondo debe ser un color como #0d0b14');
    if (!['moderna', 'clasica', 'redondeada'].includes(merged.fontStyle)) merged.fontStyle = 'moderna';
    if (merged.logoUrl && !/^https:\/\//i.test(merged.logoUrl) && !/^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(merged.logoUrl)) return bad(res, 'El logo debe ser una imagen subida o un enlace que empiece con https://');
    merged.ordering.whatsapp = merged.ordering.whatsapp.replace(/\D/g, '');
    if (merged.ordering.whatsapp && (merged.ordering.whatsapp.length < 8 || merged.ordering.whatsapp.length > 15)) return bad(res, 'El número de WhatsApp debe incluir el indicativo del país, p. ej. +57 300 123 4567');
    if (merged.logoUrl.length > 400000) return bad(res, 'El logo es muy pesado. Usa una imagen más pequeña.');
    req.restaurant.settings = merged;
    store.save();
    res.json({ settings: merged });
  });

  function cleanMenu(menu) {
    const cats = [];
    for (const c of (menu && menu.categories) || []) {
      const name = String(c.name || '').trim();
      if (!name) continue;
      cats.push({
        id: c.id || U.newId('cat'), name,
        items: (c.items || []).filter(i => String(i.name || '').trim()).map(i => ({
          id: i.id || U.newId('itm'),
          name: String(i.name).trim().slice(0, 100),
          description: String(i.description || '').trim().slice(0, 300),
          price: Math.max(0, Math.round(Number(i.price || 0) * 100) / 100),
          tags: [...new Set((i.tags || []).map(t => String(t).trim().toLowerCase()).filter(Boolean))],
          allergens: [...new Set((i.allergens || []).map(t => String(t).trim().toLowerCase()).filter(Boolean))],
          available: i.available !== false,
        })),
      });
    }
    return { categories: cats };
  }
  app.put('/api/admin/menu', auth, (req, res) => {
    req.restaurant.menu = cleanMenu(req.body);
    store.save();
    res.json({ menu: req.restaurant.menu });
  });

  // CSV columns: category,name,description,price,tags,allergens  (tags/allergens separated by |)
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim()));
  }
  app.post('/api/admin/menu/import', auth, (req, res) => {
    const rows = parseCsv(String(req.body.csv || ''));
    if (rows.length && /categor/i.test(rows[0][0])) rows.shift();
    const menu = req.body.mode === 'append' ? JSON.parse(JSON.stringify(req.restaurant.menu)) : { categories: [] };
    let count = 0;
    for (const [category, name, description, price, tags, allergens] of rows) {
      if (!category || !name) continue;
      let cat = menu.categories.find(c => c.name.toLowerCase() === category.trim().toLowerCase());
      if (!cat) { cat = { name: category.trim(), items: [] }; menu.categories.push(cat); }
      cat.items.push({ name, description, price: Number(String(price || '0').replace(/[^\d.]/g, '')), tags: (tags || '').split('|'), allergens: (allergens || '').split('|') });
      count++;
    }
    if (!count) return bad(res, 'No se encontraron filas. Usa las columnas: categoria,nombre,descripcion,precio,etiquetas,alergenos');
    req.restaurant.menu = cleanMenu(menu);
    store.save();
    res.json({ menu: req.restaurant.menu, imported: count });
  });

  const mine = (list, req) => list.filter(x => x.restaurantId === req.restaurant.id);
  const newestFirst = (a, b) => (b.createdAt > a.createdAt ? 1 : -1);

  app.get('/api/admin/stats', auth, (req, res) => {
    const orders = mine(db.orders, req), fb = mine(db.feedback, req), rw = mine(db.rewards, req), cus = mine(db.customers, req), msgs = mine(db.messages, req);
    const since = Date.now() - 30 * 86400000;
    res.json({
      customers: cus.length,
      newCustomers30d: cus.filter(c => new Date(c.createdAt) > since).length,
      returningCustomers: cus.filter(c => (c.visits || 0) >= 2).length,
      orders30d: orders.filter(o => new Date(o.createdAt) > since).length,
      revenue30d: orders.filter(o => new Date(o.createdAt) > since && o.status !== 'cancelled').reduce((a, o) => a + o.total, 0),
      avgRating: fb.length ? Math.round(fb.reduce((a, f) => a + f.rating, 0) / fb.length * 10) / 10 : null,
      ratings: fb.length,
      rewardsIssued: rw.length,
      rewardsRedeemed: rw.filter(r => r.redeemedAt).length,
      referrals: cus.filter(c => c.referredBy).length,
      messagesPending: msgs.filter(m => m.status === 'pending').length,
      messagesSent: msgs.filter(m => m.status === 'sent').length,
    });
  });

  app.get('/api/admin/orders', auth, (req, res) => res.json({ orders: mine(db.orders, req).sort(newestFirst).slice(0, 200) }));
  app.patch('/api/admin/orders/:id', auth, ah(async (req, res) => {
    const o = mine(db.orders, req).find(x => x.id === req.params.id);
    if (!o) return bad(res, 'Pedido no encontrado', 404);
    const status = String(req.body.status);
    if (!['new', 'preparing', 'served', 'completed', 'cancelled'].includes(status)) return bad(res, 'Estado desconocido');
    let points = null;
    // Points are awarded once, when staff marks the order completed (paid).
    if (status === 'completed' && !o.pointsAwarded && o.customerId) {
      const c = db.customers.find(x => x.id === o.customerId);
      if (c) {
        c.visits = (c.visits || 0) + 1;
        c.lastVisitAt = new Date().toISOString();
        points = await retention.awardPoints(req.restaurant, c, o.total);
        o.pointsAwarded = points.added;
      }
    }
    o.status = status;
    store.save();
    res.json({ order: o, points });
  }));

  app.get('/api/admin/customers', auth, (req, res) => {
    const list = mine(db.customers, req).sort(newestFirst).map(c => ({ ...c, activeRewards: retention.activeRewards(c.id).length }));
    res.json({ customers: list });
  });
  app.patch('/api/admin/customers/:id', auth, (req, res) => {
    const c = mine(db.customers, req).find(x => x.id === req.params.id);
    if (!c) return bad(res, 'Cliente no encontrado', 404);
    if (req.body.pointsDelta) c.points = Math.max(0, (c.points || 0) + parseInt(req.body.pointsDelta, 10));
    if ('optIn' in req.body) c.optIn = !!req.body.optIn;
    store.save();
    res.json({ customer: c });
  });
  // Record an in-person visit (used when ordering from the table is off): adds a visit and points for the amount spent.
  app.post('/api/admin/customers/:id/visit', auth, ah(async (req, res) => {
    const c = mine(db.customers, req).find(x => x.id === req.params.id);
    if (!c) return bad(res, 'Cliente no encontrado', 404);
    const amount = Math.max(0, Number(String(req.body.amount || '0').replace(/[^\d.]/g, '')) || 0);
    c.visits = (c.visits || 0) + 1;
    c.lastVisitAt = new Date().toISOString();
    const points = await retention.awardPoints(req.restaurant, c, amount);
    store.save();
    res.json({ customer: c, points });
  }));
  app.post('/api/admin/customers/:id/rewards', auth, ah(async (req, res) => {
    const c = mine(db.customers, req).find(x => x.id === req.params.id);
    if (!c) return bad(res, 'Cliente no encontrado', 404);
    const title = String(req.body.title || '').trim();
    if (!title) return bad(res, 'Escribe cuál es el regalo');
    const r = retention.issueReward(req.restaurant, c, { type: 'gift', title, validDays: Number(req.body.validDays) || 14 });
    if (req.body.notify) await retention.notify(req.restaurant, c, 'gift', 'loyaltyReward', r);
    res.json({ reward: r });
  }));

  app.get('/api/admin/rewards', auth, (req, res) => {
    let list = mine(db.rewards, req);
    if (req.query.code) list = list.filter(r => r.code === String(req.query.code).toUpperCase().trim());
    const withNames = list.sort(newestFirst).slice(0, 300).map(r => ({ ...r, customerName: (db.customers.find(c => c.id === r.customerId) || {}).name }));
    res.json({ rewards: withNames });
  });
  app.post('/api/admin/rewards/:code/redeem', auth, (req, res) => {
    const r = mine(db.rewards, req).find(x => x.code === String(req.params.code).toUpperCase().trim());
    if (!r) return bad(res, 'No hay ninguna recompensa con ese código', 404);
    if (r.redeemedAt) return bad(res, `Ya se usó el ${new Date(r.redeemedAt).toLocaleDateString('es')}`);
    if (new Date(r.expiresAt) < new Date()) return bad(res, 'Esta recompensa ya venció');
    r.redeemedAt = new Date().toISOString();
    const c = db.customers.find(x => x.id === r.customerId);
    if (c) c.lastVisitAt = r.redeemedAt;
    store.save();
    res.json({ reward: r });
  });

  app.get('/api/admin/feedback', auth, (req, res) => res.json({ feedback: mine(db.feedback, req).sort(newestFirst).slice(0, 300) }));

  app.get('/api/admin/messages', auth, (req, res) => res.json({ messages: mine(db.messages, req).sort(newestFirst).slice(0, 300), provider: messaging.provider() }));
  app.patch('/api/admin/messages/:id', auth, (req, res) => {
    const m = mine(db.messages, req).find(x => x.id === req.params.id);
    if (!m) return bad(res, 'Mensaje no encontrado', 404);
    if (['sent', 'skipped', 'pending'].includes(req.body.status)) {
      m.status = req.body.status;
      m.sentAt = req.body.status === 'sent' ? new Date().toISOString() : m.sentAt;
    }
    store.save();
    res.json({ message: m });
  });
  app.post('/api/admin/messages/:id/retry', auth, ah(async (req, res) => {
    const m = mine(db.messages, req).find(x => x.id === req.params.id);
    if (!m) return bad(res, 'Mensaje no encontrado', 404);
    res.json({ message: await messaging.deliver(m) });
  }));

  app.post('/api/admin/automations/run', auth, ah(async (req, res) => res.json({ summary: await retention.runAutomations() })));

  app.post('/api/admin/chat-test', auth, ah(async (req, res) => res.json(await chat.answer(String(req.body.message || ''), [], req.restaurant))));

  app.get('/api/admin/qr.png', auth, ah(async (req, res) => {
    const base = (req.restaurant.settings.publicUrl || process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const table = String(req.query.table || '').trim();
    const url = `${base}/r/${req.restaurant.slug}${table ? `?t=${encodeURIComponent(table)}` : ''}`;
    const png = await QRCode.toBuffer(url, { width: 900, margin: 2, errorCorrectionLevel: 'M' });
    res.type('png').set('Content-Disposition', `inline; filename="qr-${req.restaurant.slug}${table ? `-table-${table}` : ''}.png"`).send(png);
  }));

  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    console.error(err);
    res.status(500).json({ error: 'Algo salió mal' });
  });
  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`Retention Menu Bot running on http://localhost:${port}`));
  const every = Number(process.env.AUTOMATION_INTERVAL_MIN || 15) * 60000;
  const tick = () => retention.runAutomations().then(s => { if (s.birthday + s.reminders + s.winback) console.log('[automations]', s); }).catch(e => console.error('[automations]', e));
  setTimeout(tick, 5000);
  setInterval(tick, every);
}

module.exports = { createApp };
