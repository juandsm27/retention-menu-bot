// Tiny JSON-file database used by both the public inventory and the admin panel.
// Every read/write goes through the `db` object so it can be swapped for SQLite
// / Postgres later without touching the rest of the app.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'db.json');

const EMPTY = () => ({
  products: [],
  orders: [],
  consultants: [],
  receipts: [],
  stockMovements: [],
  meta: {
    secret: crypto.randomBytes(32).toString('hex'),
    catalogVersion: 0,
  },
});

let db;
function load() {
  let changed = false;
  if (fs.existsSync(DATA_FILE)) {
    db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const base = EMPTY();
    for (const k of Object.keys(base)) {
      if (db[k] === undefined) {
        db[k] = base[k];
        changed = true;
      }
    }
    if (!db.meta || typeof db.meta.secret !== 'string' || !db.meta.secret) {
      db.meta = base.meta;
      changed = true;
    } else if (db.meta.catalogVersion === undefined) {
      db.meta.catalogVersion = 0;
      changed = true;
    }
    for (const order of db.orders) {
      if (order.status === 'completed') {
        order.status = 'paid';
        changed = true;
      }
    }
    if (changed) saveNow();
  } else {
    db = EMPTY();
    saveNow();
  }
  return db;
}

function saveNow() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

let timer = null;
function save() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; saveNow(); }, 150);
}

function get() { return db || load(); }

module.exports = { load, get, save, saveNow, DATA_FILE };
