const crypto = require('crypto');

function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

// Codes like "MJ-7K2Q": guest initials + 4 characters with no look-alikes (0/O, 1/I).
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomChars(n) {
  let s = '';
  const bytes = crypto.randomBytes(n);
  for (let i = 0; i < n; i++) s += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return s;
}
function rewardCode(name, existing) {
  const initials = (name || 'GUEST')
    .split(/\s+/).filter(Boolean).map(w => w[0]).join('')
    .toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) || 'GX';
  for (;;) {
    const code = `${initials.padEnd(2, 'X')}-${randomChars(4)}`;
    if (!existing.has(code)) return code;
  }
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(pw, stored) {
  if (!stored) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(pw, salt, 32);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}

function sign(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${mac}`;
}
function unsign(token, secret) {
  if (!token || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expect = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (mac.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (p.exp && Date.now() > p.exp) return null;
    return p;
  } catch { return null; }
}

function render(template, vars) {
  return String(template || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k] ?? '').toString());
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_NAMES = { mon: 'Lunes', tue: 'Martes', wed: 'Miércoles', thu: 'Jueves', fri: 'Viernes', sat: 'Sábado', sun: 'Domingo' };

// Local wall-clock time in the restaurant's timezone.
function localNow(tz, date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz || 'UTC', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map(p => [p.type, p.value]));
  const day = parts.weekday.toLowerCase().slice(0, 3);
  return {
    day,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    date: `${parts.year}-${parts.month}-${parts.day}`,
    year: Number(parts.year), month: Number(parts.month), dom: Number(parts.day),
  };
}

function toMin(hhmm) {
  const [h, m] = String(hhmm || '0:0').split(':').map(Number);
  return h * 60 + (m || 0);
}

function isOpen(hours, tz, date = new Date()) {
  if (!hours) return true;
  const now = localNow(tz, date);
  const today = hours[now.day];
  const yIdx = (DAYS.indexOf(now.day) + 6) % 7;
  const yesterday = hours[DAYS[yIdx]];
  // Late-night spill-over from yesterday (e.g. open 18:00, close 02:00).
  if (yesterday && !yesterday.closed && toMin(yesterday.close) <= toMin(yesterday.open) && now.minutes < toMin(yesterday.close)) return true;
  if (!today || today.closed) return false;
  const o = toMin(today.open), c = toMin(today.close);
  if (c <= o) return now.minutes >= o; // closes after midnight
  return now.minutes >= o && now.minutes < c;
}

function fmt12(hhmm) {
  const m = toMin(hhmm);
  const h = Math.floor(m / 60), mm = m % 60;
  const ampm = h >= 12 && h < 24 ? ' p. m.' : ' a. m.';
  const h12 = ((h + 11) % 12) + 1;
  return mm ? `${h12}:${String(mm).padStart(2, '0')}${ampm}` : `${h12}${ampm}`;
}

function hoursText(hours) {
  if (!hours) return '';
  return Object.keys(DAY_NAMES).map(d => {
    const h = hours[d];
    return `${DAY_NAMES[d]}: ${!h || h.closed ? 'cerrado' : `${fmt12(h.open)} a ${fmt12(h.close)}`}`;
  }).join('\n');
}

function normalizePhone(p) {
  const s = String(p || '').trim();
  const digits = s.replace(/[^\d]/g, '');
  if (!digits) return '';
  return (s.startsWith('+') ? '+' : '') + digits;
}

function money(amount, currency = 'USD', locale = 'en-US') {
  try { return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount); }
  catch { return `${currency} ${Number(amount).toFixed(2)}`; }
}

function addDays(date, n) { return new Date(new Date(date).getTime() + n * 86400000); }
function daysBetween(a, b) { return Math.ceil((new Date(b) - new Date(a)) / 86400000); }

module.exports = {
  newId, rewardCode, hashPassword, verifyPassword, sign, unsign, render,
  localNow, isOpen, hoursText, normalizePhone, money, addDays, daysBetween, DAYS, toMin,
};
