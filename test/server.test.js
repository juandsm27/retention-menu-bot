const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { test } = require('node:test');

const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-bot-'));
process.env.DATA_FILE = path.join(dataDirectory, 'db.json');
process.env.ADMIN_PASSWORD = 'test-password';

const { createApp } = require('../src/server');
const store = require('../src/db');

test('buyer requests reserve stock until management cancels them', async t => {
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

  const adminPage = await fetch(`${baseUrl}/admin`);
  assert.equal(adminPage.status, 200);
  assert.match(await adminPage.text(), /Gestión de solicitudes/);

  const productImage = await fetch(`${baseUrl}/static/images/products/cafe.jpg`);
  assert.equal(productImage.status, 200);
  assert.match(productImage.headers.get('content-type'), /image\/jpeg/);

  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-password' }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const adminInventory = await (await fetch(`${baseUrl}/api/admin/products`, {
    headers: { Cookie: cookie },
  })).json();
  assert.equal(adminInventory.products[0].price, 18);

  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const productionLogin = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'test-password' }),
    });
    assert.match(productionLogin.headers.get('set-cookie'), /; Secure(?:;|$)/);

    const previousPassword = process.env.ADMIN_PASSWORD;
    delete process.env.ADMIN_PASSWORD;
    try {
      const missingPassword = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'admin' }),
      });
      assert.equal(missingPassword.status, 503);
    } finally {
      if (previousPassword === undefined) delete process.env.ADMIN_PASSWORD;
      else process.env.ADMIN_PASSWORD = previousPassword;
    }
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }

  const initialInventory = await (await fetch(`${baseUrl}/api/products`)).json();
  const product = initialInventory.products[0];
  assert.equal('price' in product, false);
  const request = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Restaurant buyer', items: [{ id: product.id, qty: 2 }] }),
  });
  assert.equal(request.status, 200);
  const { order } = await request.json();
  assert.equal(order.status, 'new');
  assert.equal('total' in order, false);
  assert.equal('price' in order.items[0], false);

  const reservedInventory = await (await fetch(`${baseUrl}/api/products`)).json();
  assert.equal(reservedInventory.products[0].stock, product.stock - 2);

  async function updateStatus(status) {
    return fetch(`${baseUrl}/api/admin/orders/${order.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ status }),
    });
  }

  assert.equal((await updateStatus('paid')).status, 400);
  assert.equal((await updateStatus('processing')).status, 200);
  assert.equal((await updateStatus('paid')).status, 200);
  assert.equal((await updateStatus('cancelled')).status, 200);
  assert.equal((await updateStatus('cancelled')).status, 400);

  const releasedInventory = await (await fetch(`${baseUrl}/api/products`)).json();
  assert.equal(releasedInventory.products[0].stock, product.stock);
});
