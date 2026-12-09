// Tiny JSON-file database. Good for one server running a handful of restaurants.
// Swap for SQLite/Postgres later without changing the rest of the app much:
// every read and write goes through the `db` object below.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'db.json');

const EMPTY = () => ({
  meta: { secret: crypto.randomBytes(32).toString('hex'), createdAt: new Date().toISOString() },
  restaurants: [],
  customers: [],
  rewards: [],
  orders: [],
  feedback: [],
  messages: [],
  automationLog: [], // dedupe keys so a reminder is never sent twice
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
