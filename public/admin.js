(() => {
  const $ = s => document.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'value' || k === 'checked') continue;
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(kid));
    if ('value' in attrs) n.value = attrs.value ?? '';
    if ('checked' in attrs) n.checked = !!attrs.checked;
    return n;
  };
  async function api(path, opts = {}) {
    const res = await fetch(path, { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
    const json = res.headers.get('content-type')?.includes('json') ? await res.json() : {};
    if (res.status === 401 && !path.includes('login')) { showAuth(); throw new Error(json.error || 'Please log in'); }
    if (!res.ok) throw new Error(json.error || 'Something went wrong');
    return json;
  }
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2200);
  }
  const fmtDate = d => d ? new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  let me = null;
  const money = v => new Intl.NumberFormat(me?.settings.locale || 'en-US', { style: 'currency', currency: me?.settings.currency || 'USD' }).format(v || 0);
  const content = () => $('#content');
  const page = (title, sub, ...kids) => content().replaceChildren(...[el('h1', {}, title), sub ? el('p', { class: 'sub' }, sub) : null, ...kids].filter(k => k != null && k !== false));

  // ---------- auth ----------
  async function showAuth() {
    $('#shell').classList.add('hidden'); $('#auth').classList.remove('hidden');
    const setup = location.pathname.startsWith('/setup');
    $('#login-form').classList.toggle('hidden', setup);
    $('#setup-form').classList.toggle('hidden', !setup);
    if (setup) {
      const s = await api('/api/setup').catch(() => ({}));
      $('#setup-key-wrap').classList.toggle('hidden', !s.needsKey);
    }
  }
  const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').slice(0, 40);
  $('#setup-form').name.oninput = e => { if (!$('#setup-form').slug.dataset.touched) { $('#setup-form').slug.value = slugify(e.target.value); } $('#slug-preview').textContent = $('#setup-form').slug.value || 'your-name'; };
  $('#setup-form').slug.oninput = e => { e.target.dataset.touched = '1'; $('#slug-preview').textContent = slugify(e.target.value); };
  $('#setup-form').onsubmit = async e => {
    e.preventDefault(); const f = e.target; $('#setup-error').textContent = '';
    try {
      await api('/api/setup', { method: 'POST', body: { name: f.name.value, slug: f.slug.value, password: f.password.value, setupKey: f.setupKey.value, sampleMenu: f.sampleMenu.checked } });
      history.replaceState(null, '', '/admin'); start('settings');
    } catch (err) { $('#setup-error').textContent = err.message; }
  };
  $('#login-form').onsubmit = async e => {
    e.preventDefault(); const f = e.target; $('#login-error').textContent = '';
    try { await api('/api/admin/login', { method: 'POST', body: { slug: f.slug.value.trim().toLowerCase(), password: f.password.value } }); start(); }
    catch (err) { $('#login-error').textContent = err.message; }
  };
  $('#logout').onclick = async () => { await api('/api/admin/logout', { method: 'POST' }); location.href = '/admin'; };

  async function start(tab) {
    try { me = await api('/api/admin/me'); } catch { return showAuth(); }
    $('#auth').classList.add('hidden'); $('#shell').classList.remove('hidden');
    $('#side-name').textContent = me.settings.name;
    $('#guest-link').href = me.guestUrl;
    document.documentElement.style.setProperty('--brand', me.settings.brandColor);
    go(tab || location.hash.slice(1) || 'dashboard');
    refreshBadges(); setInterval(refreshBadges, 20000);
  }
  async function refreshBadges() {
    try {
      const [o, s] = await Promise.all([api('/api/admin/orders'), api('/api/admin/stats')]);
      const n = o.orders.filter(x => x.status === 'new').length;
      $('#badge-orders').textContent = n; $('#badge-orders').classList.toggle('hidden', !n);
      $('#badge-msgs').textContent = s.messagesPending; $('#badge-msgs').classList.toggle('hidden', !s.messagesPending);
      if (current === 'orders' && n !== refreshBadges.last) TABS.orders();
      refreshBadges.last = n;
    } catch { /* ignore */ }
  }

  let current = null;
  function go(tab) {
    if (!TABS[tab]) tab = 'dashboard';
    current = tab; location.hash = tab;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    TABS[tab]().catch(e => toast(e.message));
  }
  $('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); };

  // ---------- tabs ----------
  const TABS = {
    async dashboard() {
      const s = await api('/api/admin/stats');
      const stat = (v, k) => el('div', { class: 'stat' }, el('div', { class: 'v' }, String(v)), el('div', { class: 'k' }, k));
      page('Dashboard', `Your guest menu: ${me.guestUrl}`,
        !me.aiEnabled ? el('div', { class: 'banner' }, 'The menu assistant is using the built-in answer engine (free). Add an ANTHROPIC_API_KEY on the server to let it answer any question in natural language.') : null,
        me.messagingProvider === 'manual' && s.messagesPending ? el('div', { class: 'banner' }, `${s.messagesPending} guest message${s.messagesPending > 1 ? 's are' : ' is'} waiting for you to send in the Messages tab.`) : null,
        el('div', { class: 'stats' },
          stat(s.customers, 'Guests in your list'), stat(s.newCustomers30d, 'New guests (30 days)'), stat(s.returningCustomers, 'Came back 2+ times'),
          stat(s.orders30d, 'Orders (30 days)'), stat(money(s.revenue30d), 'Ordered through menu (30 days)'),
          stat(s.avgRating ?? '–', `Average rating (${s.ratings})`), stat(`${s.rewardsRedeemed}/${s.rewardsIssued}`, 'Rewards used / given'),
          stat(s.referrals, 'Guests from referrals'), stat(s.messagesSent, 'Messages sent')),
        el('div', { class: 'section', style: 'margin-top:16px' },
          el('h2', {}, 'Automations'),
          el('p', { class: 'help' }, 'Birthday gifts, reward reminders and “we miss you” messages run on their own every 15 minutes. You can run them now too.'),
          el('button', { class: 'btn', onclick: async () => { const r = await api('/api/admin/automations/run', { method: 'POST' }); toast(`Birthday: ${r.summary.birthday}, reminders: ${r.summary.reminders}, win-back: ${r.summary.winback}`); } }, 'Run automations now')));
    },

    async orders() {
      const { orders } = await api('/api/admin/orders');
      const next = { new: 'preparing', preparing: 'served', served: 'completed' };
      const label = { preparing: 'Start preparing', served: 'Mark served', completed: 'Paid / completed' };
      page('Orders', 'Orders placed from the table. Points are added when you mark an order paid.',
        el('div', { class: 'table-wrap' }, el('table', {},
          el('tr', {}, el('th', {}, '#'), el('th', {}, 'Time'), el('th', {}, 'Table'), el('th', {}, 'Guest'), el('th', {}, 'Items'), el('th', {}, 'Total'), el('th', {}, 'Status'), el('th', {}, '')),
          orders.length ? orders.map(o => el('tr', {},
            el('td', {}, String(o.number)), el('td', {}, fmtDate(o.createdAt)), el('td', {}, o.table || '–'), el('td', {}, o.customerName),
            el('td', {}, o.items.map(i => el('div', {}, `${i.qty}× ${i.name}`)), o.note ? el('div', { class: 'muted small' }, `“${o.note}”`) : null),
            el('td', {}, money(o.total)), el('td', {}, el('span', { class: `status ${o.status}` }, o.status)),
            el('td', {}, el('div', { class: 'row-actions' },
              next[o.status] ? el('button', { class: 'btn small primary', onclick: () => setStatus(o, next[o.status]) }, label[next[o.status]]) : null,
              !['completed', 'cancelled'].includes(o.status) ? el('button', { class: 'btn small danger', onclick: () => setStatus(o, 'cancelled') }, 'Cancel') : null))))
            : el('tr', {}, el('td', { colspan: 8, class: 'muted' }, 'No orders yet.')))));
      async function setStatus(o, status) {
        const r = await api(`/api/admin/orders/${o.id}`, { method: 'PATCH', body: { status } });
        if (r.points && r.points.added) toast(`+${r.points.added} points for ${o.customerName}${r.points.rewards.length ? ' and a new reward!' : ''}`);
        TABS.orders(); refreshBadges();
      }
    },

    async redeem() {
      const input = el('input', { placeholder: 'MJ-7K2Q', autocomplete: 'off' });
      const out = el('div', { class: 'result' });
      async function lookup() {
        out.replaceChildren();
        const code = input.value.trim().toUpperCase(); if (!code) return;
        const { rewards } = await api(`/api/admin/rewards?code=${encodeURIComponent(code)}`);
        const r = rewards[0];
        if (!r) { out.append(el('p', { class: 'error' }, 'No reward with that code.')); return; }
        const expired = new Date(r.expiresAt) < new Date();
        out.append(el('div', { class: 'section' },
          el('h2', {}, r.title), el('p', {}, `For ${r.customerName || 'guest'} · ${r.type} reward`),
          el('p', { class: 'muted' }, r.redeemedAt ? `Already used ${fmtDate(r.redeemedAt)}` : expired ? `Expired ${fmtDate(r.expiresAt)}` : `Valid until ${fmtDate(r.expiresAt)}`),
          !r.redeemedAt && !expired ? el('button', { class: 'btn primary', onclick: async () => {
            try { await api(`/api/admin/rewards/${r.code}/redeem`, { method: 'POST' }); toast('Reward used ✓'); input.value = ''; out.replaceChildren(); } catch (e) { toast(e.message); }
          } }, 'Use this reward now') : null));
      }
      input.onkeydown = e => { if (e.key === 'Enter') lookup(); };
      const { rewards } = await api('/api/admin/rewards');
      page('Redeem a code', 'Type the code the guest shows you.',
        el('div', { class: 'redeem-box' }, input, el('button', { class: 'btn primary', onclick: lookup }, 'Check')), out,
        el('h2', { style: 'margin-top:24px' }, 'Recent rewards'),
        el('div', { class: 'table-wrap' }, el('table', {},
          el('tr', {}, el('th', {}, 'Code'), el('th', {}, 'Reward'), el('th', {}, 'Guest'), el('th', {}, 'Given'), el('th', {}, 'Expires'), el('th', {}, 'Used')),
          rewards.slice(0, 50).map(r => el('tr', {}, el('td', {}, el('b', {}, r.code)), el('td', {}, r.title), el('td', {}, r.customerName || ''), el('td', {}, fmtDate(r.createdAt)), el('td', {}, fmtDate(r.expiresAt)), el('td', {}, r.redeemedAt ? fmtDate(r.redeemedAt) : '–'))))));
      input.focus();
    },

    async menu() { renderMenuEditor(JSON.parse(JSON.stringify(me.menu))); },
    async settings() { renderSettings(JSON.parse(JSON.stringify(me.settings))); },

    async messages() {
      const { messages, provider } = await api('/api/admin/messages');
      const providerText = {
        manual: 'Messages wait here. Tap "WhatsApp" or "SMS" to send from your phone, then mark as sent. (To send them automatically, connect Twilio on the server.)',
        console: 'Test mode: messages are printed in the server log only.',
        'twilio-sms': 'Messages are sent automatically by SMS (Twilio).',
        'twilio-whatsapp': 'Messages are sent automatically on WhatsApp (Twilio).',
      }[provider] || provider;
      const wa = m => `https://wa.me/${m.to.replace(/[^\d]/g, '')}?text=${encodeURIComponent(m.body)}`;
      const sms = m => `sms:${m.to}?&body=${encodeURIComponent(m.body)}`;
      const mark = async (m, status) => { await api(`/api/admin/messages/${m.id}`, { method: 'PATCH', body: { status } }); TABS.messages(); refreshBadges(); };
      page('Messages', providerText,
        el('div', { class: 'table-wrap' }, el('table', {},
          el('tr', {}, el('th', {}, 'When'), el('th', {}, 'Type'), el('th', {}, 'To'), el('th', {}, 'Message'), el('th', {}, 'Status'), el('th', {}, '')),
          messages.length ? messages.map(m => el('tr', {},
            el('td', {}, fmtDate(m.createdAt)), el('td', {}, m.kind), el('td', {}, m.to),
            el('td', {}, el('div', { class: 'msg-body' }, m.body), m.error ? el('div', { class: 'error' }, m.error) : null),
            el('td', {}, el('span', { class: `status ${m.status}` }, m.status)),
            el('td', {}, el('div', { class: 'row-actions' },
              m.status === 'pending' ? [
                el('a', { class: 'btn small primary', href: wa(m), target: '_blank', onclick: () => setTimeout(() => mark(m, 'sent'), 800) }, 'WhatsApp'),
                el('a', { class: 'btn small', href: sms(m), onclick: () => setTimeout(() => mark(m, 'sent'), 800) }, 'SMS'),
                el('button', { class: 'btn small', onclick: () => mark(m, 'sent') }, 'Mark sent'),
                el('button', { class: 'btn small ghost', onclick: () => mark(m, 'skipped') }, 'Skip')] : null,
              m.status === 'failed' ? el('button', { class: 'btn small', onclick: async () => { await api(`/api/admin/messages/${m.id}/retry`, { method: 'POST' }); TABS.messages(); } }, 'Retry') : null))))
            : el('tr', {}, el('td', { colspan: 6, class: 'muted' }, 'No messages yet. They appear when guests sign up, have a birthday coming, or have a reward about to expire.')))));
    },

    async customers() {
      const { customers } = await api('/api/admin/customers');
      const search = el('input', { placeholder: 'Search name or phone', style: 'max-width:320px' });
      const tbody = el('tbody');
      const draw = () => {
        const q = search.value.toLowerCase();
        tbody.replaceChildren(...customers.filter(c => !q || c.name.toLowerCase().includes(q) || c.phone.includes(q)).map(c => el('tr', {},
          el('td', {}, el('b', {}, c.name), el('div', { class: 'small muted' }, c.email || '')),
          el('td', {}, c.phone, c.optIn ? null : el('div', { class: 'small muted' }, 'no messages')),
          el('td', {}, c.birthday ? new Date(`2000-${c.birthday}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '–'),
          el('td', {}, String(c.points || 0)), el('td', {}, String(c.visits || 0)), el('td', {}, String(c.activeRewards)),
          el('td', {}, fmtDate(c.lastVisitAt)),
          el('td', {}, el('div', { class: 'row-actions' },
            el('button', { class: 'btn small', onclick: async () => {
              const n = prompt(`Add or remove points for ${c.name} (e.g. 50 or -20):`); if (!n) return;
              await api(`/api/admin/customers/${c.id}`, { method: 'PATCH', body: { pointsDelta: parseInt(n, 10) } }); TABS.customers();
            } }, 'Points'),
            el('button', { class: 'btn small', onclick: async () => {
              const t = prompt(`Gift for ${c.name} (e.g. "Free dessert"):`); if (!t) return;
              await api(`/api/admin/customers/${c.id}/rewards`, { method: 'POST', body: { title: t, validDays: 14, notify: true } }); toast('Gift created'); TABS.customers();
            } }, 'Gift'))))));
      };
      search.oninput = draw;
      page('Guests', `${customers.length} guests joined through your menu.`,
        search,
        el('div', { class: 'table-wrap', style: 'margin-top:12px' }, el('table', {},
          el('thead', {}, el('tr', {}, ['Name', 'Phone', 'Birthday', 'Points', 'Visits', 'Rewards', 'Last seen', ''].map(h => el('th', {}, h)))), tbody)),
        el('button', { class: 'btn', style: 'margin-top:12px', onclick: () => {
          const rows = [['name', 'phone', 'email', 'birthday', 'points', 'visits', 'joined', 'last_seen', 'messages_ok']].concat(customers.map(c => [c.name, c.phone, c.email, c.birthday, c.points, c.visits, c.createdAt, c.lastVisitAt, c.optIn]));
          const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
          const a = el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'guests.csv' }); a.click();
        } }, 'Download as CSV'));
      draw();
    },

    async feedback() {
      const { feedback } = await api('/api/admin/feedback');
      page('Feedback', 'What guests told you after their meal.',
        el('div', { class: 'table-wrap' }, el('table', {},
          el('tr', {}, el('th', {}, 'When'), el('th', {}, 'Guest'), el('th', {}, 'Rating'), el('th', {}, 'Comment')),
          feedback.length ? feedback.map(f => el('tr', {}, el('td', {}, fmtDate(f.createdAt)), el('td', {}, f.customerName), el('td', {}, '★'.repeat(f.rating) + '☆'.repeat(5 - f.rating)), el('td', {}, f.comment || '')))
            : el('tr', {}, el('td', { colspan: 4, class: 'muted' }, 'No feedback yet.')))));
    },

    async qr() {
      const img = el('img', { class: 'qr-img', alt: 'QR code', src: '/api/admin/qr.png' });
      const tableIn = el('input', { placeholder: 'Table number (optional)', style: 'max-width:240px' });
      const dl = el('a', { class: 'btn primary', href: '/api/admin/qr.png', download: 'menu-qr.png' }, 'Download PNG');
      tableIn.oninput = () => {
        const q = tableIn.value.trim() ? `?table=${encodeURIComponent(tableIn.value.trim())}` : '';
        img.src = `/api/admin/qr.png${q}`; dl.href = img.src; dl.download = `menu-qr${q ? `-table-${tableIn.value.trim()}` : ''}.png`;
      };
      page('QR codes', 'Print this and put it on each table. With a table number, orders show which table they came from.',
        me.settings.publicUrl ? null : el('div', { class: 'banner' }, 'Tip: set your public web address in Offers & settings → Basics before printing, so the QR points to your real domain.'),
        el('div', { class: 'section', style: 'display:flex;gap:20px;flex-wrap:wrap;align-items:center' }, img,
          el('div', {}, tableIn, el('div', { style: 'margin-top:12px;display:flex;gap:8px' }, dl, el('a', { class: 'btn', href: me.guestUrl, target: '_blank' }, 'Open the menu')))));
    },
  };

  // ---------- menu editor ----------
  function renderMenuEditor(menu) {
    const wrap = el('div');
    const csv = el('textarea', { rows: 5, placeholder: 'category,name,description,price,tags,allergens\nMains,Grilled Lemon Chicken,"Herb-marinated, roasted veg",18,gluten-free|popular,\nDesserts,Tiramisu,Espresso-soaked ladyfingers,9,,gluten|dairy|eggs' });
    const testIn = el('input', { placeholder: 'Try: Is the chicken gluten-free?' });
    const testOut = el('div', { class: 'chat-out muted' });
    const draw = () => {
      wrap.replaceChildren(...menu.categories.map((c, ci) => el('div', { class: 'cat' },
        el('div', { class: 'cat-head' },
          el('input', { value: c.name, placeholder: 'Category name', oninput: e => { c.name = e.target.value; } }),
          el('button', { class: 'icon', title: 'Move up', onclick: () => { if (ci) { menu.categories.splice(ci - 1, 0, menu.categories.splice(ci, 1)[0]); draw(); } } }, '↑'),
          el('button', { class: 'icon', title: 'Delete category', onclick: () => { if (confirm(`Delete "${c.name}" and its ${c.items.length} items?`)) { menu.categories.splice(ci, 1); draw(); } } }, '✕')),
        el('div', { class: 'colhead' }, el('span', {}, 'Name'), el('span', {}, 'Description'), el('span', {}, 'Price'), el('span', {}, 'Tags'), el('span', {}, 'Allergens'), el('span', {}, '')),
        c.items.map((it, ii) => el('div', { class: `mitem ${it.available === false ? 'off' : ''}` },
          el('input', { value: it.name, placeholder: 'Dish name', oninput: e => { it.name = e.target.value; } }),
          el('input', { value: it.description, placeholder: 'Short description', oninput: e => { it.description = e.target.value; } }),
          el('input', { value: it.price, type: 'number', step: '0.01', min: '0', oninput: e => { it.price = e.target.value; } }),
          el('input', { value: (it.tags || []).join(', '), placeholder: 'vegan, gluten-free', list: 'tag-list', oninput: e => { it.tags = e.target.value.split(','); } }),
          el('input', { value: (it.allergens || []).join(', '), placeholder: 'none', list: 'allergen-list', oninput: e => { it.allergens = e.target.value.split(','); } }),
          el('div', { class: 'acts' },
            el('label', { class: 'toggle', title: 'Available today' }, el('input', { type: 'checkbox', checked: it.available !== false, onchange: e => { it.available = e.target.checked; draw(); } })),
            el('button', { class: 'icon', title: 'Move up', onclick: () => { if (ii) { c.items.splice(ii - 1, 0, c.items.splice(ii, 1)[0]); draw(); } } }, '↑'),
            el('button', { class: 'icon', title: 'Delete', onclick: () => { c.items.splice(ii, 1); draw(); } }, '✕')))),
        el('button', { class: 'btn small', style: 'margin-top:10px', onclick: () => { c.items.push({ name: '', description: '', price: 0, tags: [], allergens: [], available: true }); draw(); } }, '+ Add dish'))));
    };
    async function save() {
      try { const r = await api('/api/admin/menu', { method: 'PUT', body: menu }); me.menu = r.menu; menu = JSON.parse(JSON.stringify(r.menu)); draw(); toast('Menu saved'); }
      catch (e) { toast(e.message); }
    }
    page('Menu', 'Prices, descriptions and tags are what the menu assistant uses to answer guests. Untick a dish to hide it when it runs out.',
      el('div', { class: 'banner' }, 'Allergens: list everything a dish contains (gluten, dairy, nuts, eggs, soy, shellfish, fish, sesame). The assistant treats a dish with a filled-in allergen list as free of anything not listed. Use tags like vegan, vegetarian, gluten-free, spicy, popular.'),
      el('datalist', { id: 'tag-list' }, ['vegan', 'vegetarian', 'gluten-free', 'dairy-free', 'nut-free', 'spicy', 'popular', 'new'].map(v => el('option', { value: v }))),
      el('datalist', { id: 'allergen-list' }, ['gluten', 'dairy', 'nuts', 'peanuts', 'eggs', 'soy', 'shellfish', 'fish', 'sesame'].map(v => el('option', { value: v }))),
      wrap,
      el('button', { class: 'btn', onclick: () => { menu.categories.push({ name: 'New category', items: [{ name: '', description: '', price: 0, tags: [], allergens: [], available: true }] }); draw(); } }, '+ Add category'),
      el('div', { class: 'section', style: 'margin-top:16px' },
        el('h2', {}, 'Test the menu assistant'),
        el('p', { class: 'help' }, `Ask a question the way a guest would. ${me.aiEnabled ? 'Answers come from Claude.' : 'Answers come from the built-in engine.'} Save the menu first to test changes.`),
        el('div', { class: 'chat-test' }, testIn, el('button', { class: 'btn primary', onclick: async () => {
          testOut.textContent = '…';
          const r = await api('/api/admin/chat-test', { method: 'POST', body: { message: testIn.value } });
          const names = r.item_ids.map(id => me.menu.categories.flatMap(c => c.items).find(i => i.id === id)?.name).filter(Boolean);
          testOut.textContent = `${r.reply}${names.length ? `\n→ ${names.join(', ')}` : ''}`;
        } }, 'Ask'))),
      el('div', { class: 'section' },
        el('h2', {}, 'Import from a spreadsheet'),
        el('p', { class: 'help' }, 'Paste CSV with columns: category, name, description, price, tags, allergens. Separate several tags or allergens with |.'),
        csv,
        el('div', { style: 'display:flex;gap:8px;margin-top:10px' },
          el('button', { class: 'btn', onclick: () => importCsv('append') }, 'Add to menu'),
          el('button', { class: 'btn danger', onclick: () => { if (confirm('Replace the whole menu with this CSV?')) importCsv('replace'); } }, 'Replace menu'))),
      el('div', { class: 'savebar' }, el('button', { class: 'btn primary', onclick: save }, 'Save menu')));
    async function importCsv(mode) {
      try { const r = await api('/api/admin/menu/import', { method: 'POST', body: { csv: csv.value, mode } }); me.menu = r.menu; menu = JSON.parse(JSON.stringify(r.menu)); csv.value = ''; draw(); toast(`Imported ${r.imported} dishes`); }
      catch (e) { toast(e.message); }
    }
    draw();
  }

  // ---------- settings ----------
  function renderSettings(s) {
    const get = p => p.split('.').reduce((o, k) => o[k], s);
    const set = (p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], s)[last] = v; };
    const field = (p, label, opts = {}) => {
      const v = get(p);
      if (typeof v === 'boolean') return el('label', { class: 'toggle', style: 'margin-top:12px' }, el('input', { type: 'checkbox', checked: v, onchange: e => set(p, e.target.checked) }), label);
      const input = opts.textarea
        ? el('textarea', { rows: 3, value: v, oninput: e => set(p, e.target.value) })
        : el('input', { value: v, type: typeof v === 'number' ? 'number' : (opts.type || 'text'), placeholder: opts.placeholder || '', oninput: e => set(p, typeof v === 'number' ? Number(e.target.value) : e.target.value) });
      return el('label', {}, label, opts.help ? el('span', { class: 'muted' }, ` ${opts.help}`) : null, input);
    };
    const section = (title, help, ...kids) => el('div', { class: 'section' }, el('h2', {}, title), help ? el('p', { class: 'help' }, help) : null, ...kids);
    const days = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

    page('Offers & settings', 'Everything a guest sees and every automatic message is set here.',
      section('Basics', null,
        el('div', { class: 'grid2' },
          field('name', 'Restaurant name'), field('tagline', 'Line under the menu title'),
          field('address', 'Address'), field('phone', 'Phone'),
          field('publicUrl', 'Public web address', { placeholder: 'https://menu.myrestaurant.com', help: '(used in QR codes and message links)' }),
          field('brandColor', 'Brand color', { type: 'color' }),
          field('currency', 'Currency code', { placeholder: 'USD, EUR, COP…' }), field('locale', 'Language/format', { placeholder: 'en-US, es-CO…' }),
          field('timezone', 'Time zone', { placeholder: 'America/New_York' }), field('logoUrl', 'Logo image URL (optional)'))),
      section('Opening hours', 'Used for "are you open?" answers and to pause ordering when closed. A closing time earlier than opening means after midnight.',
        Object.entries(days).map(([k, name]) => el('div', { class: 'hours-row' },
          el('span', {}, name),
          el('input', { type: 'time', value: s.hours[k].open, oninput: e => { s.hours[k].open = e.target.value; } }),
          el('input', { type: 'time', value: s.hours[k].close, oninput: e => { s.hours[k].close = e.target.value; } }),
          el('label', { class: 'toggle', style: 'margin:0' }, el('input', { type: 'checkbox', checked: s.hours[k].closed, onchange: e => { s.hours[k].closed = e.target.checked; } }), 'Closed')))),
      section('Ordering from the table', null,
        field('ordering.enabled', 'Guests can place orders from their phone'),
        field('ordering.allowWhenClosed', 'Accept orders outside opening hours'),
        field('ordering.askTableNumber', 'Ask for the table number')),
      section('Welcome offer', 'Shown before the menu to new guests in exchange for their details.',
        field('welcomeOffer.enabled', 'Show the welcome offer'),
        el('div', { class: 'grid2' }, field('welcomeOffer.headline', 'Small line on top'), field('welcomeOffer.title', 'The gift'),
          field('welcomeOffer.description', 'Description'), field('welcomeOffer.validDays', 'Valid for (days)')),
        field('welcomeOffer.askEmail', 'Ask for email'), field('welcomeOffer.askBirthday', 'Ask for birthday')),
      section('Menu assistant', null,
        field('ai.assistantName', 'Assistant name'),
        field('ai.extraInstructions', 'Notes for the assistant', { textarea: true, help: '(e.g. "Our fryer is shared, so nothing fried is truly gluten-free". Used only when Claude is connected.)' })),
      section('Loyalty points', 'Points are added when staff mark an order as paid.',
        field('loyalty.enabled', 'Turn on points'),
        el('div', { class: 'grid2' }, field('loyalty.pointsPerUnit', 'Points per 1 unit of currency'), field('loyalty.rewardThreshold', 'Points needed for a reward'),
          field('loyalty.rewardTitle', 'Reward'), field('loyalty.rewardValidDays', 'Reward valid for (days)'))),
      section('Birthday gift', null,
        field('birthday.enabled', 'Send a birthday gift'),
        el('div', { class: 'grid3' }, field('birthday.daysBefore', 'Days before birthday'), field('birthday.rewardTitle', 'Gift'), field('birthday.validDays', 'Valid for (days after birthday)'))),
      section('Reminders', null,
        field('reminders.enabled', 'Remind guests before a reward expires'), field('reminders.daysBeforeExpiry', 'Days before it expires'),
        field('winback.enabled', 'Send a “we miss you” message'), field('winback.afterDays', 'After this many days without a visit')),
      section('Bring a friend', 'Each guest gets a share link. When a friend joins through it, both get a reward.',
        field('referral.enabled', 'Turn on referrals'),
        el('div', { class: 'grid3' }, field('referral.friendRewardTitle', 'Friend gets'), field('referral.referrerRewardTitle', 'Guest who shared gets'), field('referral.validDays', 'Valid for (days)'))),
      section('Feedback & reviews', 'After ordering, guests rate their visit. Everyone is offered your Google review link (Google does not allow asking only happy guests); ratings at or above the number below get a bigger invitation.',
        field('feedback.enabled', 'Ask for feedback'),
        el('div', { class: 'grid2' }, field('feedback.googleReviewUrl', 'Google review link', { placeholder: 'https://g.page/r/…/review' }), field('feedback.reviewPromptMinStars', 'Highlight review link from (stars)'))),
      section('Message texts', 'Placeholders: {{first_name}} {{name}} {{restaurant}} {{reward}} {{code}} {{days_left}} {{points}} {{link}} {{referral_link}}',
        field('templates.welcome', 'After sign-up', { textarea: true }),
        field('templates.birthday', 'Birthday', { textarea: true }),
        field('templates.rewardReminder', 'Reward about to expire', { textarea: true }),
        field('templates.winback', 'We miss you', { textarea: true }),
        field('templates.loyaltyReward', 'Points reward / gift', { textarea: true }),
        field('templates.referralThanks', 'Friend joined', { textarea: true })),
      section('Password', null, (() => {
        const cur = el('input', { type: 'password', placeholder: 'Current password' }), nxt = el('input', { type: 'password', placeholder: 'New password (8+ characters)' });
        return el('div', { class: 'grid3' }, cur, nxt, el('button', { class: 'btn', style: 'margin-top:6px', onclick: async () => {
          try { await api('/api/admin/password', { method: 'POST', body: { current: cur.value, next: nxt.value } }); toast('Password changed'); cur.value = nxt.value = ''; } catch (e) { toast(e.message); }
        } }, 'Change password'));
      })()),
      el('div', { class: 'savebar' }, el('button', { class: 'btn primary', onclick: async () => {
        try {
          const r = await api('/api/admin/settings', { method: 'PUT', body: s });
          me.settings = r.settings; $('#side-name').textContent = r.settings.name;
          document.documentElement.style.setProperty('--brand', r.settings.brandColor);
          toast('Saved');
        } catch (e) { toast(e.message); }
      } }, 'Save settings')));
  }

  start();
})();
