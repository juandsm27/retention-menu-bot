const path = require('path');
const express = require('express');
const store = require('./db');
const { defaultProducts } = require('./defaults');
const U = require('./util');

const COOKIE = 'rmb_admin';
const hits = new Map();
function rateLimit(limit, windowMs) {
  return (req, res, next) => {
    const key = `${req.path}:${req.ip}`, now = Date.now();
    const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
    if (arr.length >= limit) return res.status(429).json({ error: 'Demasiadas solicitudes' });
    arr.push(now); hits.set(key, arr); next();
  };
}

function createApp() {
  const db = store.load();
  // Seed the sample inventory on first run (same pattern as the menu bot's sample menu).
  if (!db.products.length) { db.products = defaultProducts(); store.saveNow(); }

  const app = express();
  app.use(express.json({ limit: '2mb' }));
  const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

  app.get('/health', (req, res) => res.status(200).send('ok'));

  // ---------- Guest side ----------
  app.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'guest.html')));
  app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'admin.html')));
  app.get('/api/products', (req, res) => res.json({
    products: db.products.map(({ id, name, description, stock }) => ({ id, name, description, stock })),
  }));

  app.post('/api/orders', (req, res) => {
    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) return bad(res, 'El pedido está vacío');
    // Validate and combine repeated ids before touching stock.
    const byId = new Map();
    for (const it of items) {
      if (!it || typeof it.id !== 'string') return bad(res, 'Cada artículo necesita un id');
      const p = db.products.find(p => p.id === it.id);
      if (!p) return bad(res, `Producto no encontrado: ${it.id}`);
      const qty = Number(it.qty);
      if (!Number.isInteger(qty) || qty < 1) return bad(res, 'La cantidad debe ser un entero >= 1');
      const cur = byId.get(it.id) || { product: p, qty: 0 };
      cur.qty += qty;
      byId.set(it.id, cur);
    }
    const orderItems = [...byId.values()].map(l => ({ id: l.product.id, name: l.product.name, price: l.product.price, qty: l.qty }));
    // Stock check against combined quantities.
    for (const l of orderItems) {
      const p = db.products.find(p => p.id === l.id);
      if (p.stock < l.qty) return bad(res, `Stock insuficiente para "${p.name}" (quedan ${p.stock})`);
    }
    const total = Math.round(orderItems.reduce((a, l) => a + l.price * l.qty, 0) * 100) / 100;
    const order = {
      id: U.newId('ord'), number: db.orders.length + 1,
      items: orderItems, total, status: 'new',
      customerName: String(body.name || '').trim().slice(0, 60) || 'Invitado',
      createdAt: new Date().toISOString(),
    };
    for (const l of orderItems) {
      const p = db.products.find(p => p.id === l.id);
      p.stock -= l.qty;
    }
    db.orders.push(order);
    store.save();
    res.json({
      order: {
        id: order.id,
        number: order.number,
        items: orderItems.map(({ id, name, qty }) => ({ id, name, qty })),
        customerName: order.customerName,
        status: order.status,
      },
    });
  });

  // ---------- Admin ----------
  function auth(req, res, next) {
    const raw = (req.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`));
    const tok = raw && U.unsign(decodeURIComponent(raw.slice(COOKIE.length + 1)), db.meta.secret);
    if (!tok) return res.status(401).json({ error: 'Inicia sesión' });
    req.admin = true;
    next();
  }
  function setCookie(res, token) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400000}${secure}`);
  }

  // Keep the convenience password for local demos, but require an explicit secret in production.
  function adminPasswordOk(pw) {
    const expected = process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === 'production' ? '' : 'admin');
    return String(pw || '') === expected;
  }

  app.post('/api/admin/login', (req, res) => {
    if (process.env.NODE_ENV === 'production' && !process.env.ADMIN_PASSWORD) {
      return bad(res, 'Configura ADMIN_PASSWORD antes de habilitar el acceso de gestión', 503);
    }
    if (!adminPasswordOk(req.body.password)) return res.status(401).json({ error: 'Contraseña incorrecta' });
    // Sign a token with the db secret so it can't be forged.
    setCookie(res, U.sign({ a: 'admin' }, db.meta.secret));
    res.json({ ok: true });
  });
  app.post('/api/admin/logout', (req, res) => {
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; Max-Age=0`);
    res.json({ ok: true });
  });

  // Products
  app.get('/api/admin/products', auth, (req, res) => res.json({ products: db.products }));
  app.put('/api/admin/products', auth, (req, res) => {
    const b = req.body || {};
    if (!b.name || !String(b.name).trim()) return bad(res, 'Escribe el nombre del producto');
    const price = Number(b.price);
    if (!Number.isFinite(price) || price < 0) return bad(res, 'El precio debe ser un número >= 0');
    if (!Number.isInteger(b.stock) || b.stock < 0) return bad(res, 'El stock debe ser un entero >= 0');
    let p;
    if (b.id) {
      p = db.products.find(p => p.id === b.id);
      if (!p) return bad(res, 'Producto no encontrado');
      p.name = String(b.name).trim();
      p.description = String(b.description || '').trim();
      p.price = Math.round(price * 100) / 100;
      p.stock = b.stock;
    } else {
      p = { id: U.newId('prd'), name: String(b.name).trim(), description: String(b.description || '').trim(), price: Math.round(price * 100) / 100, stock: b.stock };
      db.products.push(p);
    }
    store.save();
    res.json({ product: p });
  });

  // Orders management
  app.get('/api/admin/orders', auth, (req, res) => res.json({ orders: db.orders }));
  app.patch('/api/admin/orders/:id', auth, (req, res) => {
    const o = db.orders.find(o => o.id === req.params.id);
    if (!o) return bad(res, 'Pedido no encontrado', 404);
    const status = String((req.body || {}).status || '');
    const transitions = {
      new: ['processing', 'cancelled'],
      processing: ['paid', 'cancelled'],
      paid: ['cancelled'],
      cancelled: [],
    };
    if (!transitions[o.status] || !transitions[o.status].includes(status)) {
      return bad(res, `No se puede cambiar de ${o.status} a ${status || 'ese estado'}`);
    }
    if (status === 'cancelled') {
      for (const it of o.items) {
        const p = db.products.find(p => p.id === it.id);
        if (p) p.stock += it.qty;
      }
    }
    o.status = status;
    store.save();
    res.json({ order: o });
  });

  // Static files
  app.use('/static', require('express').static(path.join(__dirname, '..', 'public')));

  // Error handler
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    console.error(err);
    res.status(500).json({ error: 'Algo salió mal' });
  });
  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`Inventory Bot running on http://localhost:${port}`));
}

module.exports = { createApp };
