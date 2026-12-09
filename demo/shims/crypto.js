// Demo-only stand-ins (not secure): the real server uses Node's crypto.
const { Buffer } = require('buffer');
function hash(str) {
  const out = new Uint8Array(32);
  for (let r = 0; r < 8; r++) {
    let h = (0x811c9dc5 ^ (r * 0x9e3779b1)) >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    out[r * 4] = h >>> 24; out[r * 4 + 1] = (h >>> 16) & 255; out[r * 4 + 2] = (h >>> 8) & 255; out[r * 4 + 3] = h & 255;
  }
  return Buffer.from(out);
}
module.exports = {
  randomBytes(n) { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return Buffer.from(a); },
  scryptSync: (pw, salt, len) => hash(`${pw}:${salt}`).subarray(0, len),
  createHmac: (alg, key) => ({ data: '', update(d) { this.data += d; return this; }, digest(enc) { return hash(`${key}|${this.data}`).toString(enc); } }),
  timingSafeEqual: (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0,
};
