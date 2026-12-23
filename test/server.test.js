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
  products: [
    { id: 'legacy-food', name: 'Café en grano', price: 18, stock: 7 },
    {
      id: 'old-demo-product',
      sku: 'BEL-1111-1KG',
      code: 'Belzona 1111',
      name: 'Belzona 1111 · Kit de 1 kg',
      line: 1000,
      lineName: 'Masillas y revestimientos epoxi',
      price: null,
      stock: 7,
      active: true,
    },
  ],
  orders: [{
    id: 'legacy-order',
    number: 1,
    items: [{ id: 'legacy-food', name: 'Café en grano', price: 18, qty: 1 }],
    total: 18,
    status: 'paid',
    createdAt: '2026-01-01T00:00:00.000Z',
  }],
  meta: { secret: 'test-secret', catalogVersion: 1 },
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
  const manifestResponse = await fetch(`${baseUrl}/manifest.webmanifest`);
  assert.equal(manifestResponse.status, 200);
  assert.equal((await manifestResponse.json()).display, 'standalone');
  const serviceWorkerResponse = await fetch(`${baseUrl}/service-worker.js`);
  assert.equal(serviceWorkerResponse.status, 200);
  assert.equal(serviceWorkerResponse.headers.get('service-worker-allowed'), '/');
  for (const iconSize of [192, 512]) {
    const iconResponse = await fetch(`${baseUrl}/static/images/app-icon-${iconSize}.png`);
    assert.equal(iconResponse.status, 200);
    assert.match(iconResponse.headers.get('content-type'), /image\/png/);
  }

  const unauthenticatedCatalog = await fetch(`${baseUrl}/api/consultants/products`);
  assert.equal(unauthenticatedCatalog.status, 401);
  const unauthenticatedAdmin = await fetch(`${baseUrl}/api/admin/products`);
  assert.equal(unauthenticatedAdmin.status, 401);
  const unauthenticatedTiers = await fetch(`${baseUrl}/api/admin/pricing-tiers`);
  assert.equal(unauthenticatedTiers.status, 401);

  const legacyProductImage = await fetch(`${baseUrl}/static/images/lines/1000.svg`);
  assert.equal(legacyProductImage.status, 200);
  assert.match(legacyProductImage.headers.get('content-type'), /image\/svg\+xml/);
  const companyLogo = await fetch(`${baseUrl}/static/images/molecular.png`);
  assert.equal(companyLogo.status, 200);
  assert.match(companyLogo.headers.get('content-type'), /image\/png/);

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

  const pricingTiersResponse = await adminFetch('/api/admin/pricing-tiers');
  const pricingTiers = (await pricingTiersResponse.json()).tiers;
  assert.deepEqual(pricingTiers.map(tier => tier.discountPercent), [0, 10, 20]);
  assert.deepEqual(pricingTiers.map(tier => tier.id), ['level1', 'level2', 'level3']);
  const invalidPricingTiers = await adminFetch('/api/admin/pricing-tiers', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tiers: pricingTiers.map((tier, index) => ({
        ...tier,
        discountPercent: index === 2 ? 100.1 : tier.discountPercent,
      })),
    }),
  });
  assert.equal(invalidPricingTiers.status, 400);
  const duplicatePricingTiers = await adminFetch('/api/admin/pricing-tiers', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tiers: pricingTiers.map((tier, index) => ({
        ...tier,
        discountPercent: index === 1 ? 0 : tier.discountPercent,
      })),
    }),
  });
  assert.equal(duplicatePricingTiers.status, 400);
  const updatedPricingTiers = await adminFetch('/api/admin/pricing-tiers', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tiers: pricingTiers.map(tier => tier.id === 'level2'
        ? { ...tier, name: 'Nivel 2 personalizado', discountPercent: 12 }
        : tier),
    }),
  });
  assert.equal(updatedPricingTiers.status, 200);
  assert.equal((await updatedPricingTiers.json()).tiers[1].discountPercent, 12);

  const migratedProducts = await (await adminFetch('/api/admin/products')).json();
  const activeProducts = migratedProducts.products.filter(product => product.active !== false);
  assert.equal(activeProducts.length, 64);
  assert.equal(new Set(activeProducts.map(product => product.line)).size, 9);
  assert.ok(activeProducts.every(product =>
    product.stock === 10 && Number.isInteger(product.price) && product.price >= 10 && product.price <= 60
  ));
  assert.equal(store.get().meta.catalogVersion, 4);
  assert.ok(migratedProducts.products.some(product => product.sku === 'MO-BEL-1111-1KG'));
  assert.ok(migratedProducts.products.some(product => product.sku === 'MO-BEL-9621-KIT-3D'));
  assert.ok(migratedProducts.products.some(product => product.sku === 'MO-CEMENT-RAPID-FINO-22KG'));

  const migratedDb = store.get();
  assert.equal(migratedDb.products.find(product => product.id === 'legacy-food').active, false);
  const archivedSample = migratedDb.products.find(product => product.id === 'old-demo-product');
  assert.equal(archivedSample.active, false);
  assert.equal(archivedSample.price, null);
  assert.equal(archivedSample.stock, 7);
  assert.equal(migratedDb.orders.find(order => order.id === 'legacy-order').legacy, true);

  for (const product of migratedDb.products) {
    if (product.active === false) continue;
    product.stock = 0;
    product.price = null;
    product.stockByWarehouse = Object.fromEntries(
      ['warehouse-1', 'warehouse-2', 'warehouse-3', 'warehouse-4'].map(id => [id, 0])
    );
  }
  store.saveNow();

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
  assert.equal(pendingConsultants.consultants[0].tierId, 'level1');
  assert.equal(pendingConsultants.consultants[0].tierDiscountPercent, 0);
  assert.equal('passwordHash' in pendingConsultants.consultants[0], false);
  const consultantId = pendingConsultants.consultants[0].id;

  const approval = await adminFetch(`/api/admin/consultants/${consultantId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'approved', tierId: 'level2' }),
  });
  assert.equal(approval.status, 200);
  assert.equal((await approval.json()).consultant.tierDiscountPercent, 12);

  const consultantLogin = await fetch(`${baseUrl}/api/consultants/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'maria@example.com', password: 'secure-password-123' }),
  });
  assert.equal(consultantLogin.status, 200);
  assert.equal((await consultantLogin.clone().json()).consultant.tierId, 'level2');
  const consultantCookie = consultantLogin.headers.get('set-cookie').split(';')[0];

  async function consultantFetch(route, options = {}) {
    return fetch(`${baseUrl}${route}`, {
      ...options,
      headers: { ...(options.headers || {}), Cookie: consultantCookie },
    });
  }

  const consultantTierChange = await consultantFetch(`/api/admin/consultants/${consultantId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tierId: 'level3' }),
  });
  assert.equal(consultantTierChange.status, 401);

  const emptyCatalog = await (await consultantFetch('/api/consultants/products')).json();
  assert.deepEqual(emptyCatalog.products, []);
  assert.equal(emptyCatalog.series.length, 10);
  assert.ok(emptyCatalog.series.some(series => series.name === 'Serie Belzona 6000'));
  assert.equal(emptyCatalog.warehouses.length, 4);

  const targetProduct = activeProducts.find(product => product.sku === 'MO-BEL-1111-1KG');
  const secondProduct = activeProducts.find(product => product.sku === 'MO-BEL-1111-2KG');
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

  const bulkReceipt = await adminFetch('/api/admin/stock-movements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      direction: 'in',
      warehouseId: 'warehouse-2',
      reference: 'BULK-IN-1',
      items: [{ id: targetProduct.id, qty: 5 }, { id: secondProduct.id, qty: 10 }],
    }),
  });
  assert.equal(bulkReceipt.status, 201);

  const rejectedBulkRemoval = await adminFetch('/api/admin/stock-movements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      direction: 'out',
      warehouseId: 'warehouse-1',
      reference: 'BULK-OUT-FAIL',
      items: [{ id: targetProduct.id, qty: 13 }, { id: secondProduct.id, qty: 5 }],
    }),
  });
  assert.equal(rejectedBulkRemoval.status, 409);
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stock, 17);
  assert.equal(store.get().products.find(product => product.id === secondProduct.id).stock, 10);

  const bulkRemoval = await adminFetch('/api/admin/stock-movements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      direction: 'out',
      warehouseId: 'warehouse-2',
      reference: 'BULK-OUT-1',
      items: [{ id: targetProduct.id, qty: 2 }, { id: secondProduct.id, qty: 3 }],
    }),
  });
  assert.equal(bulkRemoval.status, 201);
  const movementHistory = await (await adminFetch('/api/admin/stock-movements')).json();
  assert.equal(movementHistory.movements[0].direction, 'out');
  assert.equal(movementHistory.movements[0].reference, 'BULK-OUT-1');
  assert.equal(movementHistory.movements.find(movement => movement.reference === 'REC-100').direction, 'in');

  const catalogResponse = await consultantFetch('/api/consultants/products');
  const catalog = await catalogResponse.json();
  assert.equal(catalog.products.length, 2);
  assert.ok(catalog.products.every(product =>
    !('price' in product) && !('stock' in product) && product.available &&
    Object.keys(product.stockByWarehouse).length === 4
  ));
  assert.deepEqual(catalog.products.find(product => product.id === targetProduct.id).stockByWarehouse, {
    'warehouse-1': 12,
    'warehouse-2': 3,
    'warehouse-3': 0,
    'warehouse-4': 0,
  });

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
  assert.equal(order.tierId, 'level2');
  assert.equal(order.tierDiscountPercent, 12);
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stock, 15);

  const archiveOpenProduct = await adminFetch(`/api/admin/products/${targetProduct.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active: false }),
  });
  assert.equal(archiveOpenProduct.status, 409);

  const quoteBeforeAcceptance = await adminFetch(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'issue_quote' }),
  });
  assert.equal(quoteBeforeAcceptance.status, 409);

  const acceptOrder = await adminFetch(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'accept' }),
  });
  assert.equal(acceptOrder.status, 200);
  assert.equal((await acceptOrder.json()).order.status, 'accepted');

  const acceptAgain = await adminFetch(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'accept' }),
  });
  assert.equal(acceptAgain.status, 409);

  const quoteBeforePrice = await adminFetch(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'issue_quote' }),
  });
  assert.equal(quoteBeforePrice.status, 409);

  const quoteWithoutInvoiceReference = await adminFetch(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'confirm_payment' }),
  });
  assert.equal(quoteWithoutInvoiceReference.status, 409);

  const priceUpdate = await adminFetch(`/api/admin/products/${targetProduct.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ price: 125.5 }),
  });
  assert.equal(priceUpdate.status, 200);

  const invalidQuoteDiscount = await adminFetch(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'issue_quote', discountPercent: 101 }),
  });
  assert.equal(invalidQuoteDiscount.status, 400);

  const issueQuote = await adminFetch(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'issue_quote', discountPercent: 15 }),
  });
  assert.equal(issueQuote.status, 200);
  const firstQuote = (await issueQuote.json()).order;
  assert.equal(firstQuote.status, 'quoted');
  assert.equal(firstQuote.discountPercent, 15);
  assert.equal(firstQuote.subtotal, 376.5);
  assert.equal(firstQuote.discountAmount, 56.48);
  assert.equal(firstQuote.total, 320.02);

  assert.equal((await (await adminFetch('/api/admin/orders')).json()).orders
    .find(item => item.id === order.id).total, 320.02);

  const quotePdf = await consultantFetch(`/api/consultants/orders/${order.id}/quote.pdf`);
  assert.equal(quotePdf.status, 200);
  assert.match(quotePdf.headers.get('content-type'), /application\/pdf/);
  assert.equal(Buffer.from(await quotePdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');

  const competingOrderResponse = await consultantFetch('/api/consultants/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ id: targetProduct.id, qty: 13 }] }),
  });
  assert.equal(competingOrderResponse.status, 201);
  const competingOrder = (await competingOrderResponse.json()).order;
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stock, 15);
  const acceptCompetingOrder = await adminFetch(`/api/admin/orders/${competingOrder.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'accept' }),
  });
  assert.equal(acceptCompetingOrder.status, 200);
  const quoteCompetingOrder = await adminFetch(`/api/admin/orders/${competingOrder.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'issue_quote' }),
  });
  assert.equal(quoteCompetingOrder.status, 200);
  const competingWarehouseInsufficient = await adminFetch(`/api/admin/orders/${competingOrder.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'confirm_payment',
      invoiceReference: 'FAC-WAREHOUSE-INSUFFICIENT',
      warehouseAssignments: [{ productId: targetProduct.id, warehouseId: 'warehouse-1' }],
    }),
  });
  assert.equal(competingWarehouseInsufficient.status, 409);
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stock, 15);

  const removedPaymentReport = await consultantFetch(`/api/consultants/orders/${order.id}/payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference: 'TRANSFER-123' }),
  });
  assert.equal(removedPaymentReport.status, 404);

  const missingWarehouseChoice = await adminFetch(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'confirm_payment',
      invoiceReference: 'FAC-NO-WAREHOUSE',
      warehouseAssignments: [],
    }),
  });
  assert.equal(missingWarehouseChoice.status, 400);
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stock, 15);

  const invoiceRecorded = await adminFetch(`/api/admin/orders/${order.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'confirm_payment',
      invoiceReference: 'FAC-EXT-1001',
      warehouseAssignments: [{ productId: targetProduct.id, warehouseId: 'warehouse-2' }],
    }),
  });
  assert.equal(invoiceRecorded.status, 200);
  assert.equal((await invoiceRecorded.json()).order.status, 'invoiced');
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stock, 12);
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stockByWarehouse['warehouse-1'], 12);
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stockByWarehouse['warehouse-2'], 0);
  const rejectedInsufficientPaidOrder = await adminFetch(`/api/admin/orders/${competingOrder.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'confirm_payment',
      invoiceReference: 'FAC-OVERSTOCK',
      warehouseAssignments: [{ productId: targetProduct.id, warehouseId: 'warehouse-1' }],
    }),
  });
  assert.equal(rejectedInsufficientPaidOrder.status, 409);
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stock, 12);
  const cancelCompetingOrder = await adminFetch(`/api/admin/orders/${competingOrder.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'cancel' }),
  });
  assert.equal(cancelCompetingOrder.status, 200);
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stock, 12);

  const consultantOrders = await (await consultantFetch('/api/consultants/orders')).json();
  const publicPaidOrder = consultantOrders.orders.find(item => item.id === order.id);
  assert.equal(publicPaidOrder.status, 'invoiced');
  assert.equal('invoiceReference' in publicPaidOrder, false);
  assert.equal('paymentReportedAt' in publicPaidOrder, false);
  assert.equal(publicPaidOrder.discountPercent, 15);
  assert.equal(publicPaidOrder.discountAmount, 56.48);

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
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stock, 12);

  const thirdOrderResponse = await consultantFetch('/api/consultants/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ id: secondProduct.id, qty: 1 }] }),
  });
  const thirdOrder = (await thirdOrderResponse.json()).order;
  const acceptThirdOrder = await adminFetch(`/api/admin/orders/${thirdOrder.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'accept' }),
  });
  assert.equal(acceptThirdOrder.status, 200);

  const secondPriceUpdate = await adminFetch(`/api/admin/products/${secondProduct.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ price: 45.25 }),
  });
  assert.equal(secondPriceUpdate.status, 200);
  const thirdQuote = await adminFetch(`/api/admin/orders/${thirdOrder.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'issue_quote' }),
  });
  assert.equal(thirdQuote.status, 200);
  const defaultTierQuote = (await thirdQuote.json()).order;
  assert.equal(defaultTierQuote.discountPercent, 12);
  assert.equal(defaultTierQuote.subtotal, 45.25);
  assert.equal(defaultTierQuote.discountAmount, 5.43);
  assert.equal(defaultTierQuote.total, 39.82);

  const directPaymentWithoutReference = await adminFetch(`/api/admin/orders/${thirdOrder.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'confirm_payment' }),
  });
  assert.equal(directPaymentWithoutReference.status, 400);
  const directPayment = await adminFetch(`/api/admin/orders/${thirdOrder.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'confirm_payment',
      invoiceReference: 'FAC-EXT-1002',
      warehouseAssignments: [{ productId: secondProduct.id, warehouseId: 'warehouse-2' }],
    }),
  });
  assert.equal(directPayment.status, 200);
  assert.equal((await directPayment.json()).order.status, 'invoiced');

  const archiveProduct = await adminFetch(`/api/admin/products/${targetProduct.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active: false }),
  });
  assert.equal(archiveProduct.status, 200);
  const archivedAdminProduct = (await (await adminFetch('/api/admin/products')).json())
    .products.find(product => product.id === targetProduct.id);
  assert.equal(archivedAdminProduct.active, false);
  const catalogWithoutArchived = await (await consultantFetch('/api/consultants/products')).json();
  assert.ok(catalogWithoutArchived.products.every(product => product.id !== targetProduct.id));

  const restoreProduct = await adminFetch(`/api/admin/products/${targetProduct.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active: true }),
  });
  assert.equal(restoreProduct.status, 200);

  const createProduct = await adminFetch('/api/admin/products', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sku: 'BEL-DEMO-1KG',
      name: 'Producto de prueba',
      line: 2000,
      description: 'Prueba de alta',
    }),
  });
  assert.equal(createProduct.status, 201);
  const createdProduct = (await createProduct.json()).product;
  assert.equal(createdProduct.stock, 0);
  assert.equal(createdProduct.price, null);
  const duplicateProduct = await adminFetch('/api/admin/products', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sku: 'bel-demo-1kg', name: 'Duplicado', line: 2000 }),
  });
  assert.equal(duplicateProduct.status, 409);
  const archiveNewProduct = await adminFetch(`/api/admin/products/${createdProduct.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active: false }),
  });
  assert.equal(archiveNewProduct.status, 200);
  const restoreNewProduct = await adminFetch(`/api/admin/products/${createdProduct.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active: true }),
  });
  assert.equal(restoreNewProduct.status, 200);

  const archivedProductPrice = await adminFetch('/api/admin/products/old-demo-product', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ price: 45 }),
  });
  assert.equal(archivedProductPrice.status, 200);
  store.get().orders.push({
    id: 'archived-product-order',
    number: 100,
    consultantId,
    consultantName: 'María Consultora',
    companyName: 'Empresa Central',
    tierId: 'level2',
    tierName: 'Nivel 2 personalizado',
    tierDiscountPercent: 12,
    items: [{ id: 'old-demo-product', sku: 'BEL-1111-1KG', code: 'Belzona 1111', name: 'Belzona 1111 · Kit de 1 kg', qty: 1 }],
    status: 'accepted',
    createdAt: '2026-12-01T00:00:00.000Z',
  });
  const archivedProductQuote = await adminFetch('/api/admin/orders/archived-product-order', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'issue_quote' }),
  });
  assert.equal(archivedProductQuote.status, 200);
  assert.equal((await archivedProductQuote.json()).order.total, 39.6);

  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stock, 12);

  const activeProductsBeforeV4Migration = store.get().products.filter(product => product.active !== false);
  const activeProductIds = activeProductsBeforeV4Migration.map(product => product.id);
  store.get().meta.catalogVersion = 3;
  const productBeforeWarehouseMigration = store.get().products.find(product => product.id === targetProduct.id);
  productBeforeWarehouseMigration.stock = 8;
  for (const product of activeProductsBeforeV4Migration) delete product.stockByWarehouse;
  store.get().orders.push({
    id: 'legacy-open-order-for-migration',
    number: 101,
    consultantId,
    items: [{ id: targetProduct.id, qty: 4 }],
    status: 'accepted',
    createdAt: '2026-12-02T00:00:00.000Z',
  });
  store.saveNow();
  createApp();

  const version4Products = store.get().products.filter(product => product.active !== false);
  assert.equal(store.get().meta.catalogVersion, 4);
  assert.deepEqual(version4Products.map(product => product.id), activeProductIds);
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stock, 12);
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stockByWarehouse['warehouse-1'], 12);
  assert.equal(store.get().products.find(product => product.id === targetProduct.id).stockByWarehouse['warehouse-4'], 0);
  const migratedPrices = version4Products.map(product => product.price);
  createApp();
  assert.deepEqual(
    store.get().products.filter(product => product.active !== false).map(product => product.price),
    migratedPrices
  );
});
