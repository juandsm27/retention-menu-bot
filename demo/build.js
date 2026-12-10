// Builds demo/dist/demo.html: one self-contained page that runs the real app (src/server.js,
// public/menu.*, public/admin.*) entirely in the browser, for a no-install test link.
// Run: node demo/build.js
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
function patch(src, pairs, name) {
  for (const [a, b] of pairs) {
    const before = src;
    src = typeof a === 'string' ? src.split(a).join(b) : src.replace(a, b);
    if (src === before) throw new Error(`${name}: patch not applied: ${a}`);
  }
  return src;
}
const body = html => html.match(/<body[^>]*>([\s\S]*)<\/body>/)[1].replace(/<script[\s\S]*?<\/script>/g, '');

async function main() {
  const bundle = await esbuild.build({
    entryPoints: [path.join(__dirname, 'entry.js')], bundle: true, platform: 'browser', format: 'iife', minify: true, write: false,
    alias: {
      express: path.join(__dirname, 'shims/express.js'), fs: path.join(__dirname, 'shims/fs.js'), path: path.join(__dirname, 'shims/path.js'),
      crypto: path.join(__dirname, 'shims/crypto.js'), qrcode: path.join(__dirname, 'shims/qrcode.js'), '@anthropic-ai/sdk': path.join(__dirname, 'shims/empty.js'),
    },
    inject: [path.join(__dirname, 'shims/globals.js')],
    define: { __dirname: '"/"' },
  });
  const qrLib = read('node_modules/qrcode-generator/qrcode.js');
  const backend = bundle.outputFiles[0].text;

  // Shadow-DOM friendly CSS
  const shadowCss = css => css
    .replace(/:root\b/g, ':host')
    .replace('html, body { margin: 0; height: 100%; }', '')
    .replace(/(^|\n)body \{/, '$1:host {')
    .replace(/body\.guest /g, '')
    .replace(/body\.admin \{[^}]*\}/, '')
    .replace(/100dvh/g, 'var(--screen-h, 760px)')
    .replace(/100vh/g, '100%')
    .replace(/@media \(max-width: 820px\)/, '@container (max-width: 820px)');
  const baseCss = shadowCss(read('public/style.css'));
  const adminCss = baseCss + shadowCss(read('public/admin.css')) + `
:host { container-type: inline-size; display: block; }
.shell { height: 100%; min-height: 0; }
aside { height: 100%; overflow: auto; position: static; }
#content { height: 100%; overflow: auto; }
.auth { min-height: 100%; height: 100%; }
@container (max-width: 820px) { .shell { display: flex; flex-direction: column; } aside { height: auto; } #content { flex: 1; } }
.ask-modal { position: fixed; inset: 0; background: rgba(0,0,0,.6); display: grid; place-items: center; z-index: 50; padding: 16px; }
.ask-modal .card { width: 100%; max-width: 380px; }`;
  const guestCss = baseCss + `
:host { display: block; }
#app { min-height: var(--screen-h, 760px); }`;

  const themeJs = read('public/theme.js');
  const menuJs = themeJs + patch(read('public/menu.js'), [
    ["location.pathname.split('/').filter(Boolean)[1]", "'bella-casa'"],
    ['new URLSearchParams(location.search)', "new URLSearchParams('t=7')"],
    [/document\.querySelector\(/g, 'ROOT.querySelector('],
    [/document\.querySelectorAll\(/g, 'ROOT.querySelectorAll('],
    ["document.addEventListener('click'", "ROOT.addEventListener('click'"],
    ['window.scrollTo(0, 0)', 'ROOT.host.scrollTop = 0'],
    ['document.title = s.name;', ''],
    [/typing\.scrollIntoView\(\{ behavior: 'smooth', block: 'end' \}\)/g, "ROOT.host.scrollTo({ top: ROOT.host.scrollHeight, behavior: 'smooth' })"],
    ['document.documentElement.style.setProperty(k, v)', 'ROOT.host.style.setProperty(k, v)'],
    ['${location.origin}/r/', 'https://menu.bellacasa.example/r/'],
    // The demo's share button shows the link instead of opening another window.
    ["window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');", "toast('Share link: ' + link);"],
  ], 'menu.js');

  const adminJs = themeJs + patch(read('public/admin.js'), [
    [/document\.querySelector\(/g, 'ROOT.querySelector('],
    [/document\.querySelectorAll\(/g, 'ROOT.querySelectorAll('],
    ["location.pathname.startsWith('/setup')", 'false'],
    ["history.replaceState(null, '', '/admin'); ", ''],
    ["location.href = '/admin';", 'showAuth();'],
    ["location.hash.slice(1)", "''"],
    ['current = tab; location.hash = tab;', 'current = tab;'],
    [/document\.documentElement\.style\.setProperty\('--brand'/g, "ROOT.host.style.setProperty('--brand'"],
    [/prompt\(/g, 'await window.askText('],
    ["src: '/api/admin/qr.png'", "src: window.qrDataUrl('')"],
    ["href: '/api/admin/qr.png'", "href: window.qrDataUrl('')"],
    ['img.src = `/api/admin/qr.png${q}`;', 'img.src = window.qrDataUrl(tableIn.value.trim());'],
    ['refreshBadges(); setInterval(refreshBadges, 20000);',
      "refreshBadges(); setInterval(refreshBadges, 20000);\n    window.addEventListener('rmb-change', () => { refreshBadges(); if (['dashboard', 'orders', 'messages', 'feedback', 'customers'].includes(current)) TABS[current]().catch(() => {}); });"],
  ], 'admin.js');

  const template = fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8');
  const out = template
    .replace('/*QRLIB*/', () => qrLib.replace(/<\/script/gi, '<\\/script'))
    .replace('/*BACKEND*/', () => backend.replace(/<\/script/gi, '<\\/script'))
    .replace('/*GUEST_CSS*/', () => JSON.stringify(guestCss))
    .replace('/*ADMIN_CSS*/', () => JSON.stringify(adminCss))
    .replace('/*GUEST_HTML*/', () => JSON.stringify(body(read('public/menu.html'))))
    .replace('/*ADMIN_HTML*/', () => JSON.stringify(body(read('public/admin.html'))))
    .replace('/*MENU_JS*/', () => JSON.stringify(menuJs))
    .replace('/*ADMIN_JS*/', () => JSON.stringify(adminJs));
  // Three pages from one template: both views together, only the guest menu, only the owner panel.
  const pages = { 'demo.html': ['all', 'Retention Menu Bot demo'], 'guest.html': ['guest', 'Bella Casa · Carta'], 'admin.html': ['owner', 'Bella Casa · Panel del dueño'] };
  fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
  for (const [file, [mode, title]] of Object.entries(pages)) {
    const html = out.replace('/*MODE*/', JSON.stringify(mode)).replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
    fs.writeFileSync(path.join(__dirname, 'dist', file), html);
    console.log(`demo/dist/${file} ${(html.length / 1024).toFixed(0)} KB`);
  }
}
main().catch(e => { console.error(e); process.exit(1); });
