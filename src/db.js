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
});

let db;
function load() {
  if (fs.existsSync(DATA_FILE)) {
    db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const base = EMPTY();
    for (const k of Object.keys(base)) if (db[k] === undefined) db[k] = base[k];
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
