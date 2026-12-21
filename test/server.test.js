const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { test } = require('node:test');

const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'belzona-portal-'));
const dataFile = path.join(dataDirectory, 'db.json');
process.env.DATA_FILE = dataFile;
process.env.ADMIN_PASSWORD = 'test-password';
fs.writeFileSync(dataFile, JSON.stringify({
  products: [{ id: 'legacy-food', name: 'Café en grano', price: 18, stock: 7 }],
  orders: [{
    id: 'legacy-order',
    number: 1,
    items: [{ id: 'legacy-food', name: 'Café en grano', price: 18, qty: 1 }],
    total: 18,
    status: 'paid',
    createdAt: '2026-01-01T00:00:00.000Z',
  }],
  meta: { secret: 'test-secret' },
}));

const { createApp } = require('../src/server');
const store = require('../src/db');

test('consultant approval, inventory, quotes and external invoice tracking', async t => {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => setTimeout(resolve, 200));
    store.saveNow();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.equal(await health.text(), 'ok');

  const unauthenticatedCatalog = await fetch(`${baseUrl}/api/consultants/products`);
  assert.equal(unauthenticatedCatalog.status, 401);
  const unauthenticatedAdmin = await fetch(`${baseUrl}/api/admin/products`);
  assert.equal(unauthenticatedAdmin.status, 401);

  const legacyProductImage = await fetch(`${baseUrl}/static/images/lines/1000.svg`);
  assert.equal(legacyProductImage.status, 200);
  assert.match(legacyProductImage.headers.get('content-type'), /image\/svg\+xml/);

  const adminLogin = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-password' }),
  });
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0];

  async function adminFetch(route, options = {}) {
    return fetch(`${baseUrl}${route}`, {
      ...options,
      headers: { ...(options.headers || {}), Cookie: adminCookie },
    });
  }

  const migratedProducts = await (await adminFetch('/api/admin/products')).json();
  assert.equal(migratedProducts.products.length, 36);
  assert.equal(new Set(migratedProducts.products.map(product => product.line)).size, 9);
  assert.ok(migratedProducts.products.every(product => product.stock === 0 && product.price === null));
  assert.ok(migratedProducts.products.some(product => product.sku === 'BEL-1111-1KG'));
  assert.ok(migratedProducts.products.some(product => product.sku === 'BEL-9121-3KG'));

  const migratedDb = store.get();
  assert.equal(migratedDb.products.find(product => product.id === 'legacy-food').active, false);
  assert.equal(migratedDb.orders.find(order => order.id === 'legacy-order').legacy, true);

  const registration = await fetch(`${baseUrl}/api/consultants/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'María Consultora',
      company: 'Empresa Central',
      email: 'maria@example.com',
      password: 'secure-password-123',
    }),
  });
  assert.equal(registration.status, 201);

  const pendingLogin = await fetch(`${baseUrl}/api/consultants/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'maria@example.com', password: 'secure-password-123' }),
  });
  assert.equal(pendingLogin.status, 403);

  const pendingConsultants = await (await adminFetch('/api/admin/consultants')).json();
  assert.equal(pendingConsultants.consultants.length, 1);
  assert.equal(pendingConsultants.consultants[0].status, 'pending');
  assert.equal('passwordHash' in pendingConsultants.consultants[0], false);
  const consultantId = pendingConsultants.consultants[0].id;

  const approval = await adminFetch(`/api/admin/consultants/${consultantId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'approved' }),
  });
  assert.equal(approval.status, 200);

  const consultantLogin = await fetch(`${baseUrl}/api/consultants/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'maria@example.com', password: 'secure-password-123' }),
  });
  assert.equal(consultantLogin.status, 200);
  const consultantCookie = consultantLogin.headers.get('set-cookie').split(';')[0];

  async function consultantFetch(route, options = {}) {
    return fetch(`${baseUrl}${route}`, {
      ...options,
      headers: { ...(options.headers || {}), Cookie: consultantCookie },
    });
  }

  const emptyCatalog = await (await consultantFetch('/api/consultants/products')).json();
  assert.deepEqual(emptyCatalog.products, []);

  const targetProduct = migratedProducts.products.find(product => product.sku === 'BEL-1111-1KG');
  const receiptResponse = await adminFetch('/api/admin/receipts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      reference: 'REC-100',
      items: [{ id: targetProduct.id, qty: 12 }],
    }),
  });
  assert.equal(receiptResponse.status, 201);
  const receipt = (await receiptResponse.json()).receipt;
  assert.equal(receipt.items[0].qty, 12);

  const catalogResponse = await consultantFetch('/api/consultants/products');
  const catalog = await catalogResponse.json();
  assert.equal(catalog.products.length, 1);
  assert.equal('price' in catalog.products[0], false);
  assert.equal('stock' in catalog.products[0], false);
  assert.equal(catalog.products[0].available, true);

  const orderResponse = await consultantFetch('/api/consultants/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ id: targetProduct.id, qty: 3 }] }),
  });
  assert.equal(orderResponse.status, 201);
  const createdOrder = (await orderResponse.json()).order;
  assert.equal(createdOrder.status, 'new');
  assert.equal('total' in createdOrder, false);
  assert.equal('price' in createdOrder.items[0], false);

  const orderList = await (await adminFetch('/api/admin/orders')).json();
  const order = orderList.orders.find(item => item.id === createdOrder.id);
  assert.equal(order.consultantId, consultantId);
  assert.equal(order.status, 'new');

  const quoteBeforePrice = await adminFetch(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'issue_quote' }),
  });
  assert.equal(quoteBeforePrice.status, 409);

  const priceUpdate = await adminFetch(`/api/admin/products/${targetProduct.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ price: 125.5 }),
  });
  assert.equal(priceUpdate.status, 200);

  const issueQuote = await adminFetch(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'issue_quote' }),
  });
  assert.equal(issueQuote.status, 200);
  const quotedOrder = (await issueQuote.json()).order;
  assert.equal(quotedOrder.status, 'quoted');
  assert.equal(quotedOrder.total, 376.5);

  const quotePdf = await consultantFetch(`/api/consultants/orders/${order.id}/quote.pdf`);
  assert.equal(quotePdf.status, 200);
  assert.match(quotePdf.headers.get('content-type'), /application\/pdf/);
  assert.equal(Buffer.from(await quotePdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');

  const paymentReport = await consultantFetch(`/api/consultants/orders/${order.id}/payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference: 'TRANSFER-123' }),
  });
  assert.equal(paymentReport.status, 200);
  assert.equal((await paymentReport.json()).order.status, 'payment_reported');

  const invoiceRecorded = await adminFetch(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'confirm_payment', invoiceReference: 'FAC-EXT-1001' }),
  });
  assert.equal(invoiceRecorded.status, 200);
  assert.equal((await invoiceRecorded.json()).order.status, 'invoiced');

  const consultantOrders = await (await consultantFetch('/api/consultants/orders')).json();
  assert.equal(consultantOrders.orders[0].invoiceReference, 'FAC-EXT-1001');

  const secondOrderResponse = await consultantFetch('/api/consultants/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ id: targetProduct.id, qty: 2 }] }),
  });
  const secondOrder = (await secondOrderResponse.json()).order;
  const cancelResponse = await adminFetch(`/api/admin/orders/${secondOrder.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'cancel' }),
  });
  assert.equal(cancelResponse.status, 200);
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stock, 9);
});
