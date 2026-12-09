// Minimal in-browser stand-in for Express so src/server.js runs unchanged inside the demo page.
function compile(p) {
  return new RegExp('^' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\?:(\w+)/g, '(?<$1>[^/]+)') + '/?$');
}
function express() {
  const routes = [];
  let errorHandler = null;
  const app = {
    set() {},
    listen() {},
    use(...args) { for (const f of args) if (typeof f === 'function' && f.length === 4) errorHandler = f; },
  };
  for (const m of ['get', 'post', 'put', 'patch', 'delete']) {
    app[m] = (paths, ...handlers) => { for (const p of [].concat(paths)) routes.push({ m: m.toUpperCase(), re: compile(p), handlers }); };
  }
  app.handle = (method, url, { headers = {}, body } = {}) => new Promise(resolve => {
    const u = new URL(url, 'https://menu.bellacasa.example');
    const route = routes.find(r => r.m === method && r.re.test(u.pathname));
    const res = {
      statusCode: 200, headers: {},
      status(c) { this.statusCode = c; return this; },
      json(o) { resolve({ status: this.statusCode, body: o, headers: this.headers }); },
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      set(k, v) { if (typeof k === 'object') Object.assign(this.headers, k); else this.headers[k.toLowerCase()] = v; return this; },
      type() { return this; },
      send(b) { resolve({ status: this.statusCode, body: b, headers: this.headers }); },
      sendFile() { resolve({ status: 404, body: {} }); },
      redirect() { resolve({ status: 302, body: {} }); },
    };
    if (!route) return resolve({ status: 404, body: { error: 'Not found' } });
    const groups = u.pathname.match(route.re).groups || {};
    const params = Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, decodeURIComponent(v)]));
    const req = {
      method, path: u.pathname, params, query: Object.fromEntries(u.searchParams), body: body || {}, ip: 'demo', protocol: 'https',
      get(h) { h = h.toLowerCase(); return h === 'host' ? 'menu.bellacasa.example' : headers[h]; },
    };
    let i = 0;
    const next = err => {
      if (err) return errorHandler ? errorHandler(err, req, res, () => {}) : resolve({ status: 500, body: { error: String(err) } });
      const h = route.handlers[i++];
      if (!h) return;
      try { const r = h(req, res, next); if (r && r.catch) r.catch(next); } catch (e) { next(e); }
    };
    next();
  });
  return app;
}
express.json = () => (req, res, next) => next();
express.static = () => (req, res, next) => next();
module.exports = express;
