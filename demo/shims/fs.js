// Keeps the JSON "database file" in this browser's localStorage (memory if storage is blocked).
const PREFIX = 'rmb-demo-v3c-file:';
const mem = {};
const read = p => { try { const v = localStorage.getItem(PREFIX + p); if (v != null) return v; } catch { /* blocked */ } return mem[p]; };
const write = (p, d) => { mem[p] = d; try { localStorage.setItem(PREFIX + p, d); } catch { /* blocked */ } };
const remove = p => { delete mem[p]; try { localStorage.removeItem(PREFIX + p); } catch { /* blocked */ } };
module.exports = {
  existsSync: p => read(p) != null,
  readFileSync: p => read(p),
  writeFileSync: write,
  renameSync: (a, b) => { write(b, read(a)); remove(a); },
  mkdirSync() {},
  _reset() { for (const k of Object.keys(mem)) delete mem[k]; try { for (const k of Object.keys(localStorage)) if (k.startsWith('rmb')) localStorage.removeItem(k); } catch { /* blocked */ } },
};
