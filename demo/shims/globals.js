import { Buffer } from 'buffer';
// The browser "buffer" package has no base64url; add it.
const toStr = Buffer.prototype.toString;
Buffer.prototype.toString = function (enc, ...rest) {
  if (enc === 'base64url') return toStr.call(this, 'base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return toStr.call(this, enc, ...rest);
};
const from = Buffer.from;
Buffer.from = function (v, enc, ...rest) {
  if (enc === 'base64url') { v = String(v).replace(/-/g, '+').replace(/_/g, '/'); enc = 'base64'; }
  return from.call(Buffer, v, enc, ...rest);
};
export { Buffer };
export const process = { env: { MESSAGING_PROVIDER: 'manual' } };
