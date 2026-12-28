const crypto = require('crypto');
const path = require('path');
const { promisify } = require('util');
const express = require('express');
const PDFDocument = require('pdfkit');
const store = require('./db');
const { LINE_CATALOG, defaultProducts } = require('./defaults');
const U = require('./util');

const ADMIN_COOKIE = 'rmb_admin';
const CONSULTANT_COOKIE = 'rmb_consultant';
const CATALOG_VERSION = 5;
const SESSION_AGE = 30 * 24 * 60 * 60;
const TIER_IDS = ['level1', 'level2', 'level3'];
const WAREHOUSES = [
  { id: 'warehouse-1', name: 'Barcelona' },
  { id: 'warehouse-2', name: 'Transito' },
  { id: 'warehouse-3', name: 'Delicias' },
  { id: 'warehouse-4', name: 'A2' },
];
const ACTUAL_INVENTORY_BY_SKU = {
  'warehouse-1': { // Barcelona (23/12/26)
    'MO-BEL-1111-1KG': 12,
    'MO-BEL-1111-2KG': 3,
    'MO-BEL-1161-5KG': 1,
    'MO-BEL-1212-450G': 16,
    'MO-BEL-1221-125G': 5,
    'MO-BEL-1251-1KG': 3,
    'MO-BEL-1391T-1KG': 4,
    'MO-BEL-1311-2KG': 1,
    'MO-BEL-1321-1KG': 2,
    'MO-BEL-1983-3L': 5,
    'MO-BEL-2111-500G': 17,
    'MO-BEL-2311-75G': 3,
    'MO-BEL-2921-2911-125G': 7,
    'MO-BEL-5831-4L-GRIS': 1,
    'MO-BEL-9111-1PINTA': 4,
    'MO-BEL-9341-4M-X25CM': 5,
    'MO-BEL-9381-64M-X25-4CM': 1,
    'MO-BEL-9382-100M-X10CM': 1,
    'MO-BEL-9411-100G': 1,
    'MO-BEL-9611-BARRA-54CM3': 5,
  },
  'warehouse-2': { // Transito (11/12/2026)
    'MO-BEL-1111-1KG': 204,
    'MO-BEL-1121-1KG': 96,
    'MO-BEL-1212-450G': 144,
    'MO-BEL-1221-125G': 60,
    'MO-BEL-1321-1KG': 48,
    'MO-BEL-1812-5KG-X4': 4,
    'MO-BEL-2921-2911-125G': 24,
    'MO-BEL-4311-1-5KG': 4,
    'MO-BEL-5111-3-5L-BLANCO': 6,
    'MO-BEL-5811-4L-GRIS': 4,
    'MO-BEL-5811-15L': 10,
    'MO-BEL-9111-1GALON': 20,
    'MO-BEL-9341-4M-X25CM': 90,
    'MO-BEL-9411-100G': 12,
  },
  'warehouse-3': { // Delicias (11/12/2026)
    'MO-BEL-1111-1KG': 6,
    'MO-BEL-1111-2KG': 8,
    'MO-BEL-1121-1KG': 2,
    'MO-BEL-1121-3KG': 14,
    'MO-BEL-1161-5KG': 4,
    'MO-BEL-1212-450G': 137,
    'MO-BEL-1221-125G': 7,
    'MO-BEL-1251-1KG': 5,
    'MO-BEL-1511-1KG': 9,
    'MO-BEL-1511-2KG': 13,
    'MO-BEL-1311-2KG': 44,
    'MO-BEL-1321-1KG': 9,
    'MO-BEL-1381-2-5L-BLANCO': 1,
    'MO-BEL-1984-2-5L': 76,
    'MO-BEL-1983-3L': 4,
    'MO-BEL-2111-500G': 2,
    'MO-BEL-2311-75G': 95,
    'MO-BEL-2921-2911-125G': 2,
    'MO-BEL-3211-22KG': 2,
    'MO-BEL-3412-515G': 4,
    'MO-BEL-4181-25L': 27,
    'MO-BEL-4341-1-5KG': 3,
    'MO-BEL-4521-4KG': 18,
    'MO-BEL-4911-3KG': 12,
    'MO-BEL-5122-1L': 7,
    'MO-BEL-5233-3-2L-TRANS': 1,
    'MO-BEL-5831-4L-GRIS': 3,
    'MO-BEL-5812DW-13-5L-AZUL': 1,
    'MO-BEL-5851-8KG': 4,
    'MO-BEL-5892-15L-GRIS': 3,
    'MO-BEL-7311-0-8L': 8,
    'MO-BEL-8211-500G': 200,
    'MO-BEL-8411-500L': 8,
    'MO-BEL-9111-1PINTA': 116,
    'MO-BEL-9111-1GALON': 16,
    'MO-BEL-9341-10M-X22-5CM': 10,
    'MO-BEL-9371-64M-X25-4CM': 1,
    'MO-BEL-9381-64M-X25-4CM': 6,
    'MO-BEL-9382-100M-X10CM': 20,
    'MO-BEL-9411-100G': 7,
    'MO-BEL-9611-BARRA-54CM3': 40,
    'MO-BEL-TOURNIQUETE': 13,
    'MO-BEL-9621-KIT-3D': 14,
  },
  'warehouse-4': { // A2 (03/12/26)
    'MO-BEL-1111-1KG': 179,
    'MO-BEL-1111-2KG': 42,
    'MO-BEL-1121-3KG': 18,
    'MO-BEL-1161-5KG': 34,
    'MO-BEL-1251-1KG': 23,
    'MO-BEL-1983-3L': 5,
    'MO-BEL-2921-2911-125G': 4,
    'MO-BEL-3911-5L': 8,
    'MO-BEL-4154-3-25L': 2,
    'MO-BEL-5111-3-5L-BLANCO': 1,
    'MO-BEL-5115-0-75L': 5,
    'MO-BEL-5811-4L-GRIS': 7,
    'MO-BEL-5811-15L': 13,
    'MO-BEL-5831-4L-GRIS': 12,
    'MO-BEL-5815-4L': 2,
    'MO-BEL-5815-15L': 3,
    'MO-BEL-5831-16L': 2,
    'MO-BEL-5831-2L-GRIS': 2,
    'MO-BEL-5821-4L-GRIS': 6,
    'MO-BEL-5892-15L-GRIS': 6,
    'MO-BEL-9341-4M-X25CM': 75,
    'MO-BEL-9371-64M-X25-4CM': 2,
    'MO-BEL-9381-64M-X25-4CM': 12,
    'MO-BEL-9381-64M-X8-4CM': 9,
    'MO-BEL-9382-100M-X10CM': 10,
  },
};
const scrypt = promisify(crypto.scrypt);
const hits = new Map();

function productStockByWarehouse(product) {
  return Object.fromEntries(WAREHOUSES.map(({ id }) => [
    id,
    Number.isSafeInteger(product.stockByWarehouse && product.stockByWarehouse[id])
      ? product.stockByWarehouse[id]
      : 0,
  ]));
}

function syncProductStock(product) {
  product.stockByWarehouse = productStockByWarehouse(product);
  product.stock = Object.values(product.stockByWarehouse).reduce((total, quantity) => total + quantity, 0);
}

function warehouseById(id) {
  return WAREHOUSES.find(warehouse => warehouse.id === id);
}

function defaultPricingTiers() {
  return [
    { id: 'level1', name: 'Nivel 1', discountPercent: 0 },
    { id: 'level2', name: 'Nivel 2', discountPercent: 10 },
    { id: 'level3', name: 'Nivel 3', discountPercent: 20 },
  ];
}

function rateLimit(limit, windowMs) {
  return (req, res, next) => {
    const key = `${req.path}:${req.ip}`;
    const now = Date.now();
    const recent = (hits.get(key) || []).filter(time => now - time < windowMs);
    if (recent.length >= limit) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ error: 'Demasiados intentos. Espera antes de volver a intentarlo.' });
    }
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}

function initializeCatalog(db) {
  let changed = false;
  if (!Array.isArray(db.meta.pricingTiers) || db.meta.pricingTiers.length !== TIER_IDS.length ||
      db.meta.pricingTiers.some((tier, index) =>
        !tier || tier.id !== TIER_IDS[index] || typeof tier.name !== 'string' ||
        !Number.isFinite(tier.discountPercent) || tier.discountPercent < 0 || tier.discountPercent > 100
      )) {
    db.meta.pricingTiers = defaultPricingTiers();
    changed = true;
  }
  for (const consultant of db.consultants) {
    if (!db.meta.pricingTiers.some(tier => tier.id === consultant.tierId)) {
      consultant.tierId = TIER_IDS[0];
      changed = true;
    }
  }
  for (const order of db.orders) {
    if (!order.consultantId) continue;
    const consultant = db.consultants.find(user => user.id === order.consultantId);
    const tier = db.meta.pricingTiers.find(item => item.id === order.tierId) ||
      db.meta.pricingTiers.find(item => item.id === (consultant ? consultant.tierId : TIER_IDS[0]));
    if (order.tierId !== tier.id || order.tierName !== tier.name || !Number.isFinite(order.tierDiscountPercent)) {
      order.tierId = tier.id;
      if (!order.tierName) order.tierName = tier.name;
      if (!Number.isFinite(order.tierDiscountPercent)) order.tierDiscountPercent = tier.discountPercent;
      changed = true;
    }
  }
  if (db.meta.catalogVersion === CATALOG_VERSION) {
    if (changed) store.saveNow();
    return;
  }

  const previousCatalogVersion = db.meta.catalogVersion || 0;
  if (previousCatalogVersion < 2) {
    const knownSkus = new Set(db.products.map(product => product.sku).filter(Boolean));
    for (const product of db.products) product.active = false;
    for (const product of defaultProducts()) {
      if (!knownSkus.has(product.sku)) db.products.push(product);
    }
    for (const order of db.orders) {
      if (!order.consultantId) order.legacy = true;
    }
  }
  if (previousCatalogVersion <= 2) {
    for (const product of db.products) {
      if (product.active === false) continue;
      product.stock = 10;
      product.price = Math.floor(Math.random() * 51) + 10;
    }
  }
  if (previousCatalogVersion < 4) {
    for (const product of db.products) {
      const currentStock = Number.isSafeInteger(product.stock) && product.stock > 0 ? product.stock : 0;
      product.stockByWarehouse = Object.fromEntries(WAREHOUSES.map(({ id }) => [id, 0]));
      product.stockByWarehouse[WAREHOUSES[0].id] = currentStock;
    }
    for (const order of db.orders) {
      if (!['new', 'accepted', 'quoted', 'payment_reported'].includes(order.status)) continue;
      for (const item of order.items || []) {
        const product = db.products.find(candidate => candidate.id === item.id);
        if (product && product.active !== false && Number.isSafeInteger(item.qty) && item.qty > 0) {
          product.stockByWarehouse[WAREHOUSES[0].id] += item.qty;
        }
      }
    }
    for (const product of db.products) syncProductStock(product);
  }
  if (previousCatalogVersion < 5) {
    for (const product of db.products) {
      product.stockByWarehouse = Object.fromEntries(WAREHOUSES.map(({ id }) => [id, 0]));
    }
    for (const [warehouseId, skuCounts] of Object.entries(ACTUAL_INVENTORY_BY_SKU)) {
      for (const [sku, quantity] of Object.entries(skuCounts)) {
        const product = db.products.find(candidate => candidate.active !== false && String(candidate.sku || '').toUpperCase() === sku);
        if (product) product.stockByWarehouse[warehouseId] = quantity;
      }
    }
    for (const product of db.products) syncProductStock(product);
  }
  db.meta.catalogVersion = CATALOG_VERSION;
  store.saveNow();
}

function safeConsultant(consultant, tiers) {
  const tier = tiers.find(item => item.id === consultant.tierId);
  return {
    id: consultant.id,
    name: consultant.name,
    company: consultant.company,
    email: consultant.email,
    status: consultant.status,
    createdAt: consultant.createdAt,
    tierId: tier.id,
    tierName: tier.name,
    tierDiscountPercent: tier.discountPercent,
  };
}

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function parsePercent(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const percent = Number(value);
  return Number.isFinite(percent) ? percent : null;
}

function publicOrder(order) {
  const result = {
    id: order.id,
    number: order.number,
    status: order.status,
    createdAt: order.createdAt,
    items: order.items.map(({ id, sku, name, qty }) => ({ id, sku, name, qty })),
  };
  if (order.quoteNumber) {
    result.quoteNumber = order.quoteNumber;
    result.quoteCreatedAt = order.quoteCreatedAt;
    result.subtotal = order.subtotal;
    result.discountPercent = order.discountPercent;
    result.discountAmount = order.discountAmount;
    result.total = order.total;
    result.items = order.items.map(({ id, sku, name, qty, price, lineTotal }) => ({
      id, sku, name, qty, price, lineTotal,
    }));
  }
  return result;
}

function createApp() {
  const db = store.load();
  initializeCatalog(db);

  const app = express();
  app.use(express.json({ limit: '2mb' }));
  const bad = (res, message, status = 400) => res.status(status).json({ error: message });

  function readSession(req, cookieName) {
    const raw = (req.get('cookie') || '').split(/;\s*/).find(cookie => cookie.startsWith(`${cookieName}=`));
    if (!raw) return null;
    let token;
    try {
      token = decodeURIComponent(raw.slice(cookieName.length + 1));
    } catch {
      return null;
    }
    const payload = U.unsign(token, db.meta.secret);
    if (!payload || !Number.isFinite(payload.exp) || payload.exp < Date.now()) return null;
    return payload;
  }

  function setSessionCookie(res, cookieName, payload) {
    const token = U.sign({ ...payload, exp: Date.now() + SESSION_AGE * 1000 }, db.meta.secret);
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${cookieName}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_AGE}${secure}`);
  }

  function clearSessionCookie(res, cookieName) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
  }

  function adminAuth(req, res, next) {
    const session = readSession(req, ADMIN_COOKIE);
    if (!session || session.role !== 'admin') return bad(res, 'Inicia sesión como administrador.', 401);
    req.admin = true;
    next();
  }

  function consultantAuth(req, res, next) {
    const session = readSession(req, CONSULTANT_COOKIE);
    const consultant = session && session.role === 'consultant'
      ? db.consultants.find(user => user.id === session.consultantId)
      : null;
    if (!consultant || consultant.status !== 'approved') {
      clearSessionCookie(res, CONSULTANT_COOKIE);
      return bad(res, 'Inicia sesión con una cuenta de consultor aprobada.', 401);
    }
    req.consultant = consultant;
    next();
  }

  async function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derivedKey = await scrypt(password, salt, 64);
    return `${salt}:${derivedKey.toString('hex')}`;
  }

  async function verifyPassword(password, storedHash) {
    const [salt, encodedKey] = String(storedHash || '').split(':');
    const expected = Buffer.from(encodedKey || '', 'hex');
    if (!salt || expected.length !== 64) return false;
    const actual = await scrypt(password, salt, expected.length);
    return crypto.timingSafeEqual(Buffer.from(actual), expected);
  }

  function activeProduct(id) {
    return db.products.find(product => product.id === id && product.active !== false);
  }

  function createQuote(order, body, res) {
    if (order.legacy || !order.consultantId) return bad(res, 'Este pedido pertenece al historial anterior y no se puede cotizar.', 409);
    if (order.status !== 'accepted') return bad(res, 'Primero debes aceptar el pedido antes de enviar una cotización.', 409);

    const hasDiscount = Object.hasOwn(body, 'discountPercent');
    const discountPercent = hasDiscount
      ? parsePercent(body.discountPercent)
      : order.tierDiscountPercent;
    if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) {
      return bad(res, 'El descuento debe ser un porcentaje entre 0 y 100.');
    }

    const missingPrices = [];
    for (const item of order.items) {
      const product = db.products.find(candidate => candidate.id === item.id);
      if (!product || !Number.isFinite(product.price) || product.price <= 0) missingPrices.push(item.name);
    }
    if (missingPrices.length) {
      return bad(res, `Configura un precio mayor que cero para: ${missingPrices.join(', ')}.`, 409);
    }

    order.items = order.items.map(item => {
      const product = db.products.find(candidate => candidate.id === item.id);
      const price = roundMoney(product.price);
      return { ...item, price, lineTotal: roundMoney(price * item.qty) };
    });
    order.subtotal = roundMoney(order.items.reduce((sum, item) => sum + item.lineTotal, 0));
    order.discountPercent = discountPercent;
    order.discountAmount = roundMoney(order.subtotal * discountPercent / 100);
    order.total = roundMoney(order.subtotal - order.discountAmount);
    order.quoteNumber = `COT-${new Date().getFullYear()}-${String(order.number).padStart(5, '0')}`;
    order.quoteCreatedAt = new Date().toISOString();
    order.status = 'quoted';
    store.save();
    res.json({ order: publicOrder(order) });
  }

  function sendQuotePdf(order, res) {
    if (!order.quoteNumber || !Number.isFinite(order.total)) return bad(res, 'Todavía no hay una cotización para este pedido.', 404);
    const document = new PDFDocument({ size: 'A4', margin: 48 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${order.quoteNumber}.pdf"`);
    document.on('error', error => res.destroy(error));
    document.pipe(res);

    document.image(path.join(__dirname, '..', 'public', 'images', 'molecular.png'), 48, 32, { fit: [210, 94] });
    document.fillColor('#c2410c').font('Helvetica-Bold').fontSize(10)
      .text('COTIZACIÓN COMERCIAL · NO ES FACTURA', 300, 42, { width: 247, align: 'right' });
    document.fillColor('#091b4a').font('Helvetica-Bold').fontSize(16)
      .text(order.quoteNumber, 300, 61, { width: 247, align: 'right' });
    document.fillColor('#5d7185').font('Helvetica').fontSize(10)
      .text(`Fecha: ${new Date(order.quoteCreatedAt).toLocaleDateString('es-US')}`, 300, 84, { width: 247, align: 'right' });
    document.fillColor('#102a43').font('Helvetica').fontSize(10)
      .text(`Consultor: ${order.consultantName}`, 48, 137, { width: 499 });
    document.text(`Empresa: ${order.companyName}`, 48, 152, { width: 499 });

    let y = 184;
    const drawTableHeader = () => {
      document.fillColor('#1716df').font('Helvetica-Bold').fontSize(9);
      document.text('SKU', 48, y, { width: 82 });
      document.text('Producto', 134, y, { width: 194 });
      document.text('Cant.', 332, y, { width: 36, align: 'right' });
      document.text('Unitario', 372, y, { width: 74, align: 'right' });
      document.text('Importe', 450, y, { width: 96, align: 'right' });
      y += 20;
      document.moveTo(48, y).lineTo(547, y).strokeColor('#d3e0ed').stroke();
      y += 10;
    };
    drawTableHeader();
    for (const item of order.items) {
      if (y > 735) {
        document.addPage();
        y = 55;
        drawTableHeader();
      }
      document.fillColor('#102a43').font('Helvetica').fontSize(9);
      document.text(item.sku, 48, y, { width: 82 });
      document.text(item.name, 134, y, { width: 194 });
      document.text(String(item.qty), 332, y, { width: 36, align: 'right' });
      document.text(`USD ${item.price.toFixed(2)}`, 372, y, { width: 74, align: 'right' });
      document.text(`USD ${item.lineTotal.toFixed(2)}`, 450, y, { width: 96, align: 'right' });
      y += 23;
    }
    if (y > 690) {
      document.addPage();
      y = 60;
    }
    document.moveTo(340, y).lineTo(547, y).strokeColor('#d3e0ed').stroke();
    y += 16;
    const subtotal = Number.isFinite(order.subtotal) ? order.subtotal : order.total;
    const discountAmount = Number.isFinite(order.discountAmount) ? order.discountAmount : 0;
    document.fillColor('#102a43').font('Helvetica').fontSize(10);
    document.text('Subtotal', 372, y, { width: 74, align: 'right' });
    document.text(`USD ${subtotal.toFixed(2)}`, 450, y, { width: 96, align: 'right' });
    y += 17;
    document.fillColor('#c2410c').font('Helvetica').fontSize(10);
    document.text(`Descuento (${order.discountPercent || 0}%)`, 372, y, { width: 74, align: 'right' });
    document.text(`- USD ${discountAmount.toFixed(2)}`, 450, y, { width: 96, align: 'right' });
    y += 19;
    document.fillColor('#102a43').font('Helvetica-Bold').fontSize(12);
    document.text('Total', 372, y, { width: 74, align: 'right' });
    document.text(`USD ${order.total.toFixed(2)}`, 450, y, { width: 96, align: 'right' });
    document.moveDown(3);
    document.fillColor('#5d7185').font('Helvetica').fontSize(9)
      .text('Documento comercial para control y cotización. La factura la emite la empresa fuera de esta plataforma.', 48, Math.min(y + 32, 770), { width: 499 });
    document.end();
  }

  app.get('/health', (req, res) => res.status(200).send('ok'));
  app.get('/manifest.webmanifest', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'manifest.webmanifest')));
  app.get('/admin-manifest.webmanifest', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'admin-manifest.webmanifest')));
  app.get('/service-worker.js', (req, res) => {
    res.setHeader('Service-Worker-Allowed', '/');
    res.sendFile(path.join(__dirname, '..', 'public', 'service-worker.js'));
  });
  app.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'guest.html')));
  app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'admin.html')));

  app.post('/api/consultants/register', rateLimit(5, 60 * 60 * 1000), async (req, res, next) => {
    try {
      const body = req.body || {};
      const name = String(body.name || '').trim();
      const company = String(body.company || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (name.length < 2 || name.length > 80) return bad(res, 'Escribe tu nombre (2 a 80 caracteres).');
      if (company.length < 2 || company.length > 120) return bad(res, 'Escribe el nombre de tu empresa.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return bad(res, 'Escribe un correo válido.');
      if (password.length < 10 || password.length > 128) return bad(res, 'La contraseña debe tener entre 10 y 128 caracteres.');
      if (db.consultants.some(user => user.email === email)) return bad(res, 'Ya existe una cuenta con ese correo.', 409);

      const consultant = {
        id: U.newId('con'),
        name,
        company,
        email,
        passwordHash: await hashPassword(password),
        status: 'pending',
        tierId: TIER_IDS[0],
        createdAt: new Date().toISOString(),
      };
      db.consultants.push(consultant);
      store.save();
      res.status(201).json({ message: 'Registro recibido. El administrador debe aprobar tu cuenta antes de que puedas ingresar.' });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/consultants/login', rateLimit(10, 15 * 60 * 1000), async (req, res, next) => {
    try {
      const email = String((req.body || {}).email || '').trim().toLowerCase();
      const password = String((req.body || {}).password || '');
      const consultant = db.consultants.find(user => user.email === email);
      if (!consultant || !(await verifyPassword(password, consultant.passwordHash))) {
        return bad(res, 'Correo o contraseña incorrectos.', 401);
      }
      if (consultant.status !== 'approved') {
        const message = consultant.status === 'pending'
          ? 'Tu cuenta está pendiente de aprobación.'
          : 'Tu cuenta no está habilitada. Contacta al administrador.';
        return bad(res, message, 403);
      }
      setSessionCookie(res, CONSULTANT_COOKIE, { role: 'consultant', consultantId: consultant.id });
      res.json({ consultant: safeConsultant(consultant, db.meta.pricingTiers) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/consultants/logout', (req, res) => {
    clearSessionCookie(res, CONSULTANT_COOKIE);
    res.json({ ok: true });
  });

  app.get('/api/consultants/session', consultantAuth, (req, res) => {
    res.json({ consultant: safeConsultant(req.consultant, db.meta.pricingTiers) });
  });

  app.get('/api/consultants/products', consultantAuth, (req, res) => {
    const products = db.products
      .filter(product => product.active !== false && product.stock > 0)
      .sort((a, b) => a.line - b.line || a.sku.localeCompare(b.sku))
      .map(product => ({
        id: product.id,
        sku: product.sku,
        code: product.code,
        name: product.name,
        description: product.description,
        line: product.line,
        lineName: product.lineName,
        image: product.image,
        available: true,
        stockByWarehouse: productStockByWarehouse(product),
      }));
    res.json({
      products,
      series: LINE_CATALOG.map(({ number, name }) => ({ number, name })),
      warehouses: WAREHOUSES,
    });
  });

  app.get('/api/consultants/orders', consultantAuth, (req, res) => {
    const orders = db.orders
      .filter(order => order.consultantId === req.consultant.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(publicOrder);
    res.json({ orders });
  });

  app.post('/api/consultants/orders', consultantAuth, (req, res) => {
    const items = Array.isArray((req.body || {}).items) ? req.body.items : [];
    if (!items.length || items.length > 36) return bad(res, 'Agrega entre 1 y 36 productos al pedido.');
    const quantities = new Map();
    for (const item of items) {
      if (!item || typeof item.id !== 'string') return bad(res, 'Cada producto debe tener un identificador válido.');
      const product = activeProduct(item.id);
      if (!product) return bad(res, 'Uno de los productos ya no está disponible.');
      const quantity = Number(item.qty);
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999) return bad(res, 'La cantidad debe ser un entero entre 1 y 999.');
      quantities.set(product.id, (quantities.get(product.id) || 0) + quantity);
    }
    const orderItems = [...quantities.entries()].map(([id, qty]) => {
      const product = activeProduct(id);
      return { id, sku: product.sku, code: product.code, name: product.name, qty };
    });
    for (const item of orderItems) {
      const product = activeProduct(item.id);
      if (!product || product.stock < item.qty) {
        return bad(res, `No hay existencias suficientes de ${item.name}. Actualiza el pedido e inténtalo de nuevo.`, 409);
      }
    }
    const number = Math.max(0, ...db.orders.map(order => Number(order.number) || 0)) + 1;
    const assignedTier = db.meta.pricingTiers.find(tier => tier.id === req.consultant.tierId);
    if (!assignedTier) return bad(res, 'La cuenta no tiene un nivel de precio válido. Contacta al administrador.', 409);
    const order = {
      id: U.newId('ord'),
      number,
      consultantId: req.consultant.id,
      consultantName: req.consultant.name,
      companyName: req.consultant.company,
      tierId: req.consultant.tierId,
      tierName: assignedTier.name,
      tierDiscountPercent: assignedTier.discountPercent,
      items: orderItems,
      status: 'new',
      createdAt: new Date().toISOString(),
    };
    db.orders.push(order);
    store.save();
    res.status(201).json({ order: publicOrder(order) });
  });

  app.get('/api/consultants/orders/:id/quote.pdf', consultantAuth, (req, res) => {
    const order = db.orders.find(item => item.id === req.params.id && item.consultantId === req.consultant.id);
    if (!order) return bad(res, 'Pedido no encontrado.', 404);
    if (!['quoted', 'payment_reported', 'invoiced'].includes(order.status)) {
      return bad(res, 'La cotización todavía no está disponible.', 404);
    }
    sendQuotePdf(order, res);
  });

  app.post('/api/admin/login', rateLimit(10, 15 * 60 * 1000), (req, res) => {
    if (process.env.NODE_ENV === 'production' && !process.env.ADMIN_PASSWORD) {
      return bad(res, 'Configura ADMIN_PASSWORD antes de habilitar el acceso de gestión.', 503);
    }
    if (String((req.body || {}).password || '') !== (process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === 'production' ? '' : 'admin'))) {
      return bad(res, 'Contraseña incorrecta.', 401);
    }
    setSessionCookie(res, ADMIN_COOKIE, { role: 'admin' });
    res.json({ ok: true });
  });

  app.post('/api/admin/logout', (req, res) => {
    clearSessionCookie(res, ADMIN_COOKIE);
    res.json({ ok: true });
  });

  app.get('/api/admin/session', adminAuth, (req, res) => res.json({ role: 'admin' }));

  app.get('/api/admin/pricing-tiers', adminAuth, (req, res) => {
    res.json({ tiers: db.meta.pricingTiers });
  });

  app.put('/api/admin/pricing-tiers', adminAuth, (req, res) => {
    const tiers = (req.body || {}).tiers;
    if (!Array.isArray(tiers) || tiers.length !== TIER_IDS.length) {
      return bad(res, 'Configura exactamente tres niveles de precio.');
    }
    const normalized = [];
    for (let index = 0; index < TIER_IDS.length; index += 1) {
      const tier = tiers[index];
      const name = String((tier || {}).name || '').trim();
      const discountPercent = parsePercent((tier || {}).discountPercent);
      if ((tier || {}).id !== TIER_IDS[index] || name.length < 2 || name.length > 40) {
        return bad(res, 'Cada nivel necesita su identificador y un nombre de 2 a 40 caracteres.');
      }
      if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) {
        return bad(res, 'Cada descuento debe ser un porcentaje entre 0 y 100.');
      }
      normalized.push({ id: TIER_IDS[index], name, discountPercent });
    }
    if (new Set(normalized.map(tier => tier.discountPercent)).size !== TIER_IDS.length) {
      return bad(res, 'Cada nivel debe tener un porcentaje de descuento distinto.');
    }
    db.meta.pricingTiers = normalized;
    store.save();
    res.json({ tiers: normalized });
  });

  app.get('/api/admin/consultants', adminAuth, (req, res) => {
    res.json({
      consultants: db.consultants
        .map(consultant => safeConsultant(consultant, db.meta.pricingTiers))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  });

  app.patch('/api/admin/consultants/:id', adminAuth, (req, res) => {
    const consultant = db.consultants.find(user => user.id === req.params.id);
    if (!consultant) return bad(res, 'Consultor no encontrado.', 404);
    const body = req.body || {};
    const hasStatus = Object.hasOwn(body, 'status');
    const hasTierId = Object.hasOwn(body, 'tierId');
    if (!hasStatus && !hasTierId) return bad(res, 'No se indicó ningún cambio.');
    const status = String(body.status || '');
    if (hasStatus && !['approved', 'rejected'].includes(status)) return bad(res, 'Estado de aprobación no válido.');
    if (hasTierId && !db.meta.pricingTiers.some(tier => tier.id === body.tierId)) {
      return bad(res, 'Selecciona un nivel de precio válido.');
    }
    if (hasStatus) consultant.status = status;
    if (hasTierId) consultant.tierId = body.tierId;
    consultant.updatedAt = new Date().toISOString();
    store.save();
    res.json({ consultant: safeConsultant(consultant, db.meta.pricingTiers) });
  });

  app.get('/api/admin/products', adminAuth, (req, res) => {
    const products = db.products
      .filter(product => product.active !== false || (product.sku && product.line))
      .sort((a, b) => (Number(a.line) || 0) - (Number(b.line) || 0) ||
        String(a.sku || '').localeCompare(String(b.sku || '')));
    res.json({ products, warehouses: WAREHOUSES });
  });

  app.post('/api/admin/products', adminAuth, (req, res) => {
    const body = req.body || {};
    const sku = String(body.sku || '').trim().toUpperCase();
    const name = String(body.name || '').trim();
    const line = LINE_CATALOG.find(item => item.number === Number(body.line));
    const description = String(body.description || '').trim();
    const code = String(body.code || sku).trim();
    const priceValue = body.price;
    let price = null;

    if (!/^[A-Z0-9][A-Z0-9._-]{1,39}$/.test(sku)) return bad(res, 'El SKU debe tener entre 2 y 40 caracteres: letras, números, punto, guion o guion bajo.');
    if (db.products.some(product => String(product.sku || '').toUpperCase() === sku)) return bad(res, 'Ya existe un producto con ese SKU.', 409);
    if (name.length < 2 || name.length > 120) return bad(res, 'El nombre debe tener entre 2 y 120 caracteres.');
    if (!line) return bad(res, 'Selecciona una línea válida del catálogo.');
    if (description.length > 200 || code.length > 80) return bad(res, 'La descripción o el código supera el límite permitido.');
    if (priceValue !== undefined && priceValue !== null && priceValue !== '') {
      price = Number(priceValue);
      if (!Number.isFinite(price) || price <= 0) return bad(res, 'El precio debe ser mayor que cero o quedar sin configurar.');
      price = roundMoney(price);
    }

    const product = {
      id: U.newId('prd'),
      sku,
      code,
      name,
      description: description || line.name,
      line: line.number,
      lineName: line.name,
      image: line.image || `/static/images/lines/${line.number}.svg`,
      price,
      stock: 0,
      stockByWarehouse: Object.fromEntries(WAREHOUSES.map(({ id }) => [id, 0])),
      active: true,
    };
    db.products.push(product);
    store.save();
    res.status(201).json({ product });
  });

  app.patch('/api/admin/products/:id', adminAuth, (req, res) => {
    const product = db.products.find(item => item.id === req.params.id);
    if (!product) return bad(res, 'Producto no encontrado.', 404);
    const body = req.body || {};
    if (Object.hasOwn(body, 'price')) {
      if (body.price === null || body.price === '') {
        product.price = null;
      } else {
        const price = Number(body.price);
        if (!Number.isFinite(price) || price <= 0) return bad(res, 'El precio debe ser mayor que cero o quedar sin configurar.');
        product.price = roundMoney(price);
      }
    }
    if (Object.hasOwn(body, 'active')) {
      if (typeof body.active !== 'boolean') return bad(res, 'El estado activo debe ser verdadero o falso.');
      if (!body.active) {
        const openOrder = db.orders.some(order =>
          ['new', 'accepted', 'quoted', 'payment_reported'].includes(order.status) &&
          order.items.some(item => item.id === product.id)
        );
        if (openOrder) return bad(res, 'Cancela o completa los pedidos abiertos de este producto antes de archivarlo.', 409);
      }
      product.active = body.active;
    }
    if (Object.hasOwn(body, 'image')) {
      if (body.image === null || body.image === '') {
        const line = LINE_CATALOG.find(item => item.number === Number(product.line));
        product.image = (line && line.image) || `/static/images/lines/${product.line}.svg`;
      } else {
        const image = String(body.image || '').trim();
        const isDataImage = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(image);
        const isStaticPath = image.startsWith('/static/') && !image.includes('..');
        const isHttpUrl = /^https?:\/\/.+/i.test(image);
        if ((!isDataImage && !isStaticPath && !isHttpUrl) || image.length > 1500000) {
          return bad(res, 'Imagen no válida. Usa PNG, JPG, WebP o GIF (máximo 1.5 MB).');
        }
        product.image = image;
      }
    }
    if (Object.hasOwn(body, 'name')) {
      const name = String(body.name || '').trim();
      if (name.length < 2 || name.length > 120) return bad(res, 'El nombre debe tener entre 2 y 120 caracteres.');
      product.name = name;
    }
    if (!Object.hasOwn(body, 'price') && !Object.hasOwn(body, 'active') && !Object.hasOwn(body, 'image') && !Object.hasOwn(body, 'name')) return bad(res, 'No se indicó ningún cambio.');
    store.save();
    res.json({ product });
  });

  function applyStockMovement(body, direction, res, legacyReceipt = false) {
    const items = Array.isArray(body.items) ? body.items : [];
    const reference = String(body.reference || '').trim().slice(0, 100);
    const warehouse = warehouseById(body.warehouseId || WAREHOUSES[0].id);
    if (!items.length || items.length > 500) return bad(res, 'El movimiento debe incluir entre 1 y 500 productos.');
    if (!warehouse) return bad(res, 'Selecciona uno de los cuatro almacenes.');
    if (!reference && !legacyReceipt) return bad(res, 'Escribe una referencia para registrar el movimiento.');

    const quantities = new Map();
    for (const item of items) {
      if (!item || typeof item.id !== 'string') return bad(res, 'Cada producto debe tener un identificador válido.');
      const product = activeProduct(item.id);
      const quantity = Number(item.qty);
      if (!product) return bad(res, 'Uno de los productos no está en el catálogo activo.');
      if (!Number.isSafeInteger(quantity) || quantity < 1) return bad(res, 'Cada cantidad debe ser un entero positivo.');
      const total = (quantities.get(product.id) || 0) + quantity;
      if (!Number.isSafeInteger(total)) return bad(res, 'La cantidad total supera el límite permitido.');
      quantities.set(product.id, total);
    }

    const movementItems = [...quantities.entries()].map(([id, qty]) => {
      const product = activeProduct(id);
      const stock = productStockByWarehouse(product)[warehouse.id];
      if (direction === 'in' && !Number.isSafeInteger(stock + qty)) return null;
      if (direction === 'out' && stock < qty) return null;
      return { id, sku: product.sku, name: product.name, qty, warehouseId: warehouse.id, warehouseName: warehouse.name };
    });
    if (movementItems.some(item => !item)) {
      return bad(res, direction === 'out'
        ? 'No hay stock disponible suficiente para completar la salida.'
        : 'La cantidad supera el límite permitido.', 409);
    }

    for (const item of movementItems) {
      const product = activeProduct(item.id);
      product.stockByWarehouse = productStockByWarehouse(product);
      product.stockByWarehouse[warehouse.id] += direction === 'in' ? item.qty : -item.qty;
      syncProductStock(product);
    }
    const timestamp = new Date().toISOString();
    if (legacyReceipt) {
      const receipt = { id: U.newId('rec'), reference, items: movementItems, receivedAt: timestamp };
      db.receipts.push(receipt);
      store.save();
      return res.status(201).json({ receipt });
    }

    const movement = { id: U.newId('mov'), direction, reference, items: movementItems, createdAt: timestamp };
    db.stockMovements.push(movement);
    store.save();
    return res.status(201).json({ movement });
  }

  app.post('/api/admin/stock-movements', adminAuth, (req, res) => {
    const direction = String((req.body || {}).direction || '');
    if (!['in', 'out'].includes(direction)) return bad(res, 'Selecciona entrada o salida de stock.');
    applyStockMovement(req.body || {}, direction, res);
  });

  app.get('/api/admin/stock-movements', adminAuth, (req, res) => {
    const oldReceipts = db.receipts.map(receipt => ({
      id: receipt.id,
      direction: 'in',
      reference: receipt.reference,
      items: receipt.items.map(item => ({
        ...item,
        warehouseId: item.warehouseId || WAREHOUSES[0].id,
        warehouseName: item.warehouseName || WAREHOUSES[0].name,
      })),
      createdAt: receipt.receivedAt,
    }));
    const movements = [...oldReceipts, ...db.stockMovements]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 100);
    res.json({ movements, warehouses: WAREHOUSES });
  });

  app.post('/api/admin/receipts', adminAuth, (req, res) => {
    applyStockMovement(req.body || {}, 'in', res, true);
  });

  app.get('/api/admin/receipts', adminAuth, (req, res) => {
    res.json({ receipts: db.receipts.slice().sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)).slice(0, 100) });
  });

  app.get('/api/admin/orders', adminAuth, (req, res) => {
    res.json({ orders: db.orders.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
  });

  app.get('/api/admin/orders/:id/quote.pdf', adminAuth, (req, res) => {
    const order = db.orders.find(item => item.id === req.params.id);
    if (!order) return bad(res, 'Pedido no encontrado.', 404);
    sendQuotePdf(order, res);
  });

  app.patch('/api/admin/orders/:id', adminAuth, (req, res) => {
    const order = db.orders.find(item => item.id === req.params.id);
    if (!order) return bad(res, 'Pedido no encontrado.', 404);
    const action = String((req.body || {}).action || '');
    if (action === 'accept') {
      if (order.status !== 'new' || order.legacy || !order.consultantId) {
        return bad(res, 'Solo se pueden aceptar pedidos nuevos de consultores.', 409);
      }
      order.status = 'accepted';
      order.acceptedAt = new Date().toISOString();
      store.save();
      return res.json({ order });
    }
    if (action === 'issue_quote') return createQuote(order, req.body || {}, res);
    if (action === 'cancel') {
      if (!['new', 'accepted', 'quoted', 'payment_reported'].includes(order.status) || order.legacy) {
        return bad(res, 'Este pedido ya no se puede cancelar desde la plataforma.', 409);
      }
      order.status = 'cancelled';
      order.cancelledAt = new Date().toISOString();
      store.save();
      return res.json({ order });
    }
    if (action === 'confirm_payment') {
      if (!['quoted', 'payment_reported'].includes(order.status)) {
        return bad(res, 'Solo puedes marcar como pagada una cotización enviada.', 409);
      }
      const invoiceReference = String((req.body || {}).invoiceReference || '').trim().slice(0, 100);
      if (!invoiceReference) return bad(res, 'Escribe el número o referencia de la factura emitida externamente.');
      const assignments = Array.isArray((req.body || {}).warehouseAssignments)
        ? req.body.warehouseAssignments
        : [];
      const warehouseByProduct = new Map();
      for (const assignment of assignments) {
        if (!assignment || typeof assignment.productId !== 'string' || typeof assignment.warehouseId !== 'string' ||
            !warehouseById(assignment.warehouseId) || warehouseByProduct.has(assignment.productId)) {
          return bad(res, 'Selecciona un almacén válido para cada producto del pedido.');
        }
        warehouseByProduct.set(assignment.productId, assignment.warehouseId);
      }
      const orderProductIds = new Set(order.items.map(item => item.id));
      if (warehouseByProduct.size !== orderProductIds.size ||
          [...orderProductIds].some(productId => !warehouseByProduct.has(productId))) {
        return bad(res, 'Selecciona un almacén para cada producto del pedido.');
      }
      const stockPlan = [];
      const remainingByProduct = new Map();
      for (const item of order.items) {
        const product = activeProduct(item.id);
        if (!product) return bad(res, `El producto ${item.name} ya no está activo.`, 409);
        const remaining = remainingByProduct.get(product.id) || productStockByWarehouse(product);
        const warehouse = warehouseById(warehouseByProduct.get(product.id));
        if (remaining[warehouse.id] < item.qty) {
          return bad(res, `El almacén seleccionado no tiene existencias suficientes de ${item.name}.`, 409);
        }
        remaining[warehouse.id] -= item.qty;
        remainingByProduct.set(product.id, remaining);
        stockPlan.push({
          product,
          item,
          warehouse,
          allocation: [{ warehouseId: warehouse.id, warehouseName: warehouse.name, qty: item.qty }],
        });
      }
      for (const { product, warehouse, allocation } of stockPlan) {
        product.stockByWarehouse = productStockByWarehouse(product);
        product.stockByWarehouse[warehouse.id] -= allocation[0].qty;
        syncProductStock(product);
      }
      for (const { item, allocation } of stockPlan) {
        item.warehouseAllocation = allocation;
      }
      order.status = 'invoiced';
      order.paymentConfirmedAt = new Date().toISOString();
      order.paidAt = order.paymentConfirmedAt;
      order.invoiceReference = invoiceReference;
      order.invoiceRecordedAt = new Date().toISOString();
      store.save();
      return res.json({ order });
    }
    return bad(res, 'Acción de pedido no válida.');
  });

  app.use('/static', express.static(path.join(__dirname, '..', 'public')));
  app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    res.status(500).json({ error: 'Algo salió mal.' });
  });
  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`Belzona Inventory running on http://localhost:${port}`));
}

module.exports = { createApp };
