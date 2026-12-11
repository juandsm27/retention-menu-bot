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
    if (res.status === 401 && !path.includes('login')) { showAuth(); throw new Error(json.error || 'Inicia sesión'); }
    if (!res.ok) throw new Error(json.error || 'Algo salió mal');
    return json;
  }
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2200);
  }
  const fmtDate = d => d ? new Date(d).toLocaleString('es', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  let me = null;
  const money = v => new Intl.NumberFormat(me?.settings.locale || 'es-CO', { style: 'currency', currency: me?.settings.currency || 'USD' }).format(v || 0);
  const content = () => $('#content');
  const page = (title, sub, ...kids) => content().replaceChildren(...[el('h1', {}, title), sub ? el('p', { class: 'sub' }, sub) : null, ...kids].filter(k => k != null && k !== false));
  const STATUS = { new: 'nuevo', preparing: 'en preparación', served: 'servido', completed: 'pagado', cancelled: 'cancelado', pending: 'pendiente', sent: 'enviado', failed: 'falló', skipped: 'omitido' };
  const KIND = { welcome: 'bienvenida', birthday: 'cumpleaños', reminder: 'recordatorio', winback: 'te extrañamos', loyalty: 'puntos', referral: 'referido', gift: 'regalo' };
  const ordering = () => !!me?.settings.ordering.enabled;

  // ---------- acceso ----------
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
  $('#setup-form').name.oninput = e => { if (!$('#setup-form').slug.dataset.touched) { $('#setup-form').slug.value = slugify(e.target.value); } $('#slug-preview').textContent = $('#setup-form').slug.value || 'tu-nombre'; };
  $('#setup-form').slug.oninput = e => { e.target.dataset.touched = '1'; $('#slug-preview').textContent = slugify(e.target.value); };
  $('#setup-form').onsubmit = async e => {
    e.preventDefault(); const f = e.target; $('#setup-error').textContent = '';
    const sample = f.querySelector('input[name=menuStart]:checked')?.value === 'sample';
    try {
      await api('/api/setup', { method: 'POST', body: { name: f.name.value, slug: f.slug.value, password: f.password.value, setupKey: f.setupKey.value, sampleMenu: sample } });
      history.replaceState(null, '', '/admin'); start(sample ? 'settings' : 'menu');
    } catch (err) { $('#setup-error').textContent = err.message; }
  };
  $('#login-form').onsubmit = async e => {
    e.preventDefault(); const f = e.target; $('#login-error').textContent = '';
    try { await api('/api/admin/login', { method: 'POST', body: { slug: f.slug.value.trim().toLowerCase(), password: f.password.value } }); start(); }
    catch (err) { $('#login-error').textContent = err.message; }
  };
  $('#logout').onclick = async () => { await api('/api/admin/logout', { method: 'POST' }); location.href = '/admin'; };

  function applyOrderingVisibility() {
    $('#tab-orders').classList.toggle('hidden', !ordering());
  }
  async function start(tab) {
    try { me = await api('/api/admin/me'); } catch { return showAuth(); }
    $('#auth').classList.add('hidden'); $('#shell').classList.remove('hidden');
    $('#side-name').textContent = me.settings.name;
    $('#guest-link').href = me.guestUrl;
    document.documentElement.style.setProperty('--brand', me.settings.brandColor);
    applyOrderingVisibility();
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
    } catch { /* ignorar */ }
  }

  let current = null;
  function go(tab) {
    if (!TABS[tab] || (tab === 'orders' && !ordering())) tab = 'dashboard';
    current = tab; location.hash = tab;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    TABS[tab]().catch(e => toast(e.message));
  }
  $('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); };

  // ---------- pestañas ----------
  const TABS = {
    async dashboard() {
      const s = await api('/api/admin/stats');
      const stat = (v, k) => el('div', { class: 'stat' }, el('div', { class: 'v' }, String(v)), el('div', { class: 'k' }, k));
      page('Resumen', `La carta de tus clientes: ${me.guestUrl}`,
        !me.aiEnabled ? el('div', { class: 'banner' }, 'El asistente de la carta usa el motor de respuestas integrado (gratis). Agrega una ANTHROPIC_API_KEY en el servidor para que entienda cualquier pregunta en lenguaje natural.') : null,
        me.messagingProvider === 'manual' && s.messagesPending ? el('div', { class: 'banner' }, `${s.messagesPending === 1 ? 'Hay 1 mensaje' : `Hay ${s.messagesPending} mensajes`} para clientes esperando que los envíes desde la pestaña Mensajes.`) : null,
        el('div', { class: 'stats' },
          stat(s.customers, 'Clientes en tu lista'), stat(s.newCustomers30d, 'Clientes nuevos (30 días)'), stat(s.returningCustomers, 'Volvieron 2 o más veces'),
          ordering() ? stat(s.orders30d, 'Pedidos (30 días)') : null, ordering() ? stat(money(s.revenue30d), 'Pedido por la carta (30 días)') : null,
          stat(s.avgRating ?? '–', `Calificación promedio (${s.ratings})`), stat(`${s.rewardsRedeemed}/${s.rewardsIssued}`, 'Premios usados / entregados'),
          stat(s.referrals, 'Clientes por referidos'), stat(s.messagesSent, 'Mensajes enviados')),
        el('div', { class: 'section', style: 'margin-top:16px' },
          el('h2', {}, 'Automatizaciones'),
          el('p', { class: 'help' }, 'Los regalos de cumpleaños, los recordatorios de premios y los mensajes de “te extrañamos” se revisan solos cada 15 minutos. También puedes correrlos ahora.'),
          el('button', { class: 'btn', onclick: async () => { const r = await api('/api/admin/automations/run', { method: 'POST' }); toast(`Cumpleaños: ${r.summary.birthday}, recordatorios: ${r.summary.reminders}, te extrañamos: ${r.summary.winback}`); } }, 'Correr automatizaciones ahora')));
    },

    async orders() {
      const { orders } = await api('/api/admin/orders');
      const next = { new: 'preparing', preparing: 'served', served: 'completed' };
      const label = { preparing: 'Empezar a preparar', served: 'Marcar servido', completed: 'Pagado / cerrado' };
      page('Pedidos', 'Pedidos hechos desde la mesa. Los puntos se suman cuando marcas un pedido como pagado.',
        el('div', { class: 'table-wrap' }, el('table', {},
          el('tr', {}, el('th', {}, '#'), el('th', {}, 'Hora'), el('th', {}, 'Mesa'), el('th', {}, 'Cliente'), el('th', {}, 'Productos'), el('th', {}, 'Total'), el('th', {}, 'Estado'), el('th', {}, '')),
          orders.length ? orders.map(o => el('tr', {},
            el('td', {}, String(o.number)), el('td', {}, fmtDate(o.createdAt)), el('td', {}, o.table || '–'), el('td', {}, o.customerName),
            el('td', {}, o.items.map(i => el('div', {}, `${i.qty}× ${i.name}`)), o.note ? el('div', { class: 'muted small' }, `“${o.note}”`) : null),
            el('td', {}, money(o.total)), el('td', {}, el('span', { class: `status ${o.status}` }, STATUS[o.status] || o.status)),
            el('td', {}, el('div', { class: 'row-actions' },
              next[o.status] ? el('button', { class: 'btn small primary', onclick: () => setStatus(o, next[o.status]) }, label[next[o.status]]) : null,
              !['completed', 'cancelled'].includes(o.status) ? el('button', { class: 'btn small danger', onclick: () => setStatus(o, 'cancelled') }, 'Cancelar') : null))))
            : el('tr', {}, el('td', { colspan: 8, class: 'muted' }, 'Todavía no hay pedidos.')))));
      async function setStatus(o, status) {
        const r = await api(`/api/admin/orders/${o.id}`, { method: 'PATCH', body: { status } });
        if (r.points && r.points.added) toast(`+${r.points.added} puntos para ${o.customerName}${r.points.rewards.length ? ' y un premio nuevo' : ''}`);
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
        if (!r) { out.append(el('p', { class: 'error' }, 'No hay ningún premio con ese código.')); return; }
        const expired = new Date(r.expiresAt) < new Date();
        out.append(el('div', { class: 'section' },
          el('h2', {}, r.title), el('p', {}, `Para ${r.customerName || 'cliente'} · premio de ${KIND[r.type] || r.type}`),
          el('p', { class: 'muted' }, r.redeemedAt ? `Ya se usó: ${fmtDate(r.redeemedAt)}` : expired ? `Venció: ${fmtDate(r.expiresAt)}` : `Válido hasta: ${fmtDate(r.expiresAt)}`),
          !r.redeemedAt && !expired ? el('button', { class: 'btn primary', onclick: async () => {
            try { await api(`/api/admin/rewards/${r.code}/redeem`, { method: 'POST' }); toast('Premio canjeado ✓'); input.value = ''; out.replaceChildren(); } catch (e) { toast(e.message); }
          } }, 'Canjear ahora') : null));
      }
      input.onkeydown = e => { if (e.key === 'Enter') lookup(); };
      const { rewards } = await api('/api/admin/rewards');
      page('Canjear un código', 'Escribe el código que te muestra el cliente.',
        el('div', { class: 'redeem-box' }, input, el('button', { class: 'btn primary', onclick: lookup }, 'Revisar')), out,
        el('h2', { style: 'margin-top:24px' }, 'Premios recientes'),
        el('div', { class: 'table-wrap' }, el('table', {},
          el('tr', {}, el('th', {}, 'Código'), el('th', {}, 'Premio'), el('th', {}, 'Cliente'), el('th', {}, 'Entregado'), el('th', {}, 'Vence'), el('th', {}, 'Usado')),
          rewards.slice(0, 50).map(r => el('tr', {}, el('td', {}, el('b', {}, r.code)), el('td', {}, r.title), el('td', {}, r.customerName || ''), el('td', {}, fmtDate(r.createdAt)), el('td', {}, fmtDate(r.expiresAt)), el('td', {}, r.redeemedAt ? fmtDate(r.redeemedAt) : '–'))))));
      input.focus();
    },

    async menu() { renderMenuEditor(JSON.parse(JSON.stringify(me.menu))); },
    async settings() { renderSettings(JSON.parse(JSON.stringify(me.settings))); },

    async messages() {
      const { messages, provider } = await api('/api/admin/messages');
      const providerText = {
        manual: 'Los mensajes esperan aquí. Toca "WhatsApp" o "SMS" para enviarlos desde tu celular y luego márcalos como enviados. (Para que salgan solos, conecta Twilio en el servidor).',
        console: 'Modo de prueba: los mensajes solo se imprimen en el registro del servidor.',
        'twilio-sms': 'Los mensajes se envían solos por SMS (Twilio).',
        'twilio-whatsapp': 'Los mensajes se envían solos por WhatsApp (Twilio).',
      }[provider] || provider;
      const wa = m => `https://wa.me/${m.to.replace(/[^\d]/g, '')}?text=${encodeURIComponent(m.body)}`;
      const sms = m => `sms:${m.to}?&body=${encodeURIComponent(m.body)}`;
      const mark = async (m, status) => { await api(`/api/admin/messages/${m.id}`, { method: 'PATCH', body: { status } }); TABS.messages(); refreshBadges(); };
      page('Mensajes', providerText,
        el('div', { class: 'table-wrap' }, el('table', {},
          el('tr', {}, el('th', {}, 'Cuándo'), el('th', {}, 'Tipo'), el('th', {}, 'Para'), el('th', {}, 'Mensaje'), el('th', {}, 'Estado'), el('th', {}, '')),
          messages.length ? messages.map(m => el('tr', {},
            el('td', {}, fmtDate(m.createdAt)), el('td', {}, KIND[m.kind] || m.kind), el('td', {}, m.to),
            el('td', {}, el('div', { class: 'msg-body' }, m.body), m.error ? el('div', { class: 'error' }, m.error) : null),
            el('td', {}, el('span', { class: `status ${m.status}` }, STATUS[m.status] || m.status)),
            el('td', {}, el('div', { class: 'row-actions' },
              m.status === 'pending' ? [
                el('a', { class: 'btn small primary', href: wa(m), target: '_blank', onclick: () => setTimeout(() => mark(m, 'sent'), 800) }, 'WhatsApp'),
                el('a', { class: 'btn small', href: sms(m), onclick: () => setTimeout(() => mark(m, 'sent'), 800) }, 'SMS'),
                el('button', { class: 'btn small', onclick: () => mark(m, 'sent') }, 'Marcar enviado'),
                el('button', { class: 'btn small ghost', onclick: () => mark(m, 'skipped') }, 'Omitir')] : null,
              m.status === 'failed' ? el('button', { class: 'btn small', onclick: async () => { await api(`/api/admin/messages/${m.id}/retry`, { method: 'POST' }); TABS.messages(); } }, 'Reintentar') : null))))
            : el('tr', {}, el('td', { colspan: 6, class: 'muted' }, 'Todavía no hay mensajes. Aparecen cuando un cliente se registra, se acerca su cumpleaños o un premio está por vencer.')))));
    },

    async customers() {
      const { customers } = await api('/api/admin/customers');
      const search = el('input', { placeholder: 'Buscar por nombre o celular', style: 'max-width:320px' });
      const tbody = el('tbody');
      const draw = () => {
        const q = search.value.toLowerCase();
        tbody.replaceChildren(...customers.filter(c => !q || c.name.toLowerCase().includes(q) || c.phone.includes(q)).map(c => el('tr', {},
          el('td', {}, el('b', {}, c.name), el('div', { class: 'small muted' }, c.email || '')),
          el('td', {}, c.phone, c.optIn ? null : el('div', { class: 'small muted' }, 'sin mensajes')),
          el('td', {}, c.birthday ? new Date(`2000-${c.birthday}T12:00:00`).toLocaleDateString('es', { month: 'short', day: 'numeric' }) : '–'),
          el('td', {}, String(c.points || 0)), el('td', {}, String(c.visits || 0)), el('td', {}, String(c.activeRewards)),
          el('td', {}, fmtDate(c.lastVisitAt)),
          el('td', {}, el('div', { class: 'row-actions' },
            el('button', { class: 'btn small primary', onclick: async () => {
              const n = await prompt(`Registrar visita de ${c.name}: ¿cuánto gastó? (los puntos se suman solos)`); if (n == null || n === '') return;
              const r = await api(`/api/admin/customers/${c.id}/visit`, { method: 'POST', body: { amount: n } });
              toast(`Visita registrada: +${r.points.added} puntos${r.points.rewards.length ? ' y un premio nuevo' : ''}`); TABS.customers();
            } }, 'Registrar visita'),
            el('button', { class: 'btn small', onclick: async () => {
              const n = await prompt(`Sumar o restar puntos a ${c.name} (ej.: 50 o -20):`); if (!n) return;
              await api(`/api/admin/customers/${c.id}`, { method: 'PATCH', body: { pointsDelta: parseInt(n, 10) } }); TABS.customers();
            } }, 'Puntos'),
            el('button', { class: 'btn small', onclick: async () => {
              const t = await prompt(`Regalo para ${c.name} (ej.: "Postre gratis"):`); if (!t) return;
              await api(`/api/admin/customers/${c.id}/rewards`, { method: 'POST', body: { title: t, validDays: 14, notify: true } }); toast('Regalo creado'); TABS.customers();
            } }, 'Regalo'))))));
      };
      search.oninput = draw;
      page('Clientes', `${customers.length} clientes se unieron desde tu carta. Cuando vengan, usa “Registrar visita” para sumarles puntos.`,
        search,
        el('div', { class: 'table-wrap', style: 'margin-top:12px' }, el('table', {},
          el('thead', {}, el('tr', {}, ['Nombre', 'Celular', 'Cumpleaños', 'Puntos', 'Visitas', 'Premios', 'Última visita', ''].map(h => el('th', {}, h)))), tbody)),
        el('button', { class: 'btn', style: 'margin-top:12px', onclick: () => {
          const rows = [['nombre', 'celular', 'correo', 'cumpleanos', 'puntos', 'visitas', 'se_unio', 'ultima_visita', 'acepta_mensajes']].concat(customers.map(c => [c.name, c.phone, c.email, c.birthday, c.points, c.visits, c.createdAt, c.lastVisitAt, c.optIn ? 'si' : 'no']));
          const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
          const a = el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'clientes.csv' }); a.click();
        } }, 'Descargar como CSV'));
      draw();
    },

    async feedback() {
      const { feedback } = await api('/api/admin/feedback');
      page('Opiniones', 'Lo que te contaron los clientes sobre su visita.',
        el('div', { class: 'table-wrap' }, el('table', {},
          el('tr', {}, el('th', {}, 'Cuándo'), el('th', {}, 'Cliente'), el('th', {}, 'Calificación'), el('th', {}, 'Comentario')),
          feedback.length ? feedback.map(f => el('tr', {}, el('td', {}, fmtDate(f.createdAt)), el('td', {}, f.customerName), el('td', {}, '★'.repeat(f.rating) + '☆'.repeat(5 - f.rating)), el('td', {}, f.comment || '')))
            : el('tr', {}, el('td', { colspan: 4, class: 'muted' }, 'Todavía no hay opiniones.')))));
    },

    async qr() {
      const img = el('img', { class: 'qr-img', alt: 'Código QR', src: '/api/admin/qr.png' });
      const tableIn = el('input', { placeholder: 'Número de mesa (opcional)', style: 'max-width:240px' });
      const dl = el('a', { class: 'btn primary', href: '/api/admin/qr.png', download: 'qr-carta.png' }, 'Descargar PNG');
      tableIn.oninput = () => {
        const q = tableIn.value.trim() ? `?table=${encodeURIComponent(tableIn.value.trim())}` : '';
        img.src = `/api/admin/qr.png${q}`; dl.href = img.src; dl.download = `qr-carta${q ? `-mesa-${tableIn.value.trim()}` : ''}.png`;
      };
      page('Códigos QR', 'Imprímelo y ponlo en cada mesa. Con número de mesa, sabrás desde qué mesa escanearon.',
        me.settings.publicUrl ? null : el('div', { class: 'banner' }, 'Consejo: antes de imprimir, pon tu dirección web pública en Ofertas y ajustes → Datos básicos, para que el QR apunte a tu dominio real.'),
        el('div', { class: 'section', style: 'display:flex;gap:20px;flex-wrap:wrap;align-items:center' }, img,
          el('div', {}, tableIn, el('div', { style: 'margin-top:12px;display:flex;gap:8px' }, dl, el('a', { class: 'btn', href: me.guestUrl, target: '_blank' }, 'Abrir la carta')))));
    },
  };

  // ---------- editor de la carta ----------
  const blankDish = () => ({ name: '', description: '', price: 0, tags: [], allergens: [], available: true });
  function renderMenuEditor(menu) {
    const wrap = el('div');
    const csv = el('textarea', { rows: 5, placeholder: 'categoria,nombre,descripcion,precio,etiquetas,alergenos\nPlatos fuertes,Pollo a la parrilla,"Marinado en hierbas, vegetales asados",18,sin gluten|popular,\nPostres,Tiramisú,Bizcochos bañados en espresso,9,,gluten|lácteos|huevo' });
    const testIn = el('input', { placeholder: 'Prueba: ¿El pollo es sin gluten?' });
    const testOut = el('div', { class: 'chat-out muted' });
    const draw = () => {
      wrap.replaceChildren(...(menu.categories.length ? menu.categories.map((c, ci) => el('div', { class: 'cat' },
        el('div', { class: 'cat-head' },
          el('input', { value: c.name, placeholder: 'Nombre de la categoría', oninput: e => { c.name = e.target.value; } }),
          el('button', { class: 'icon', title: 'Subir', onclick: () => { if (ci) { menu.categories.splice(ci - 1, 0, menu.categories.splice(ci, 1)[0]); draw(); } } }, '↑'),
          el('button', { class: 'icon', title: 'Eliminar categoría', onclick: () => { if (confirm(`¿Eliminar "${c.name}" y sus ${c.items.length} platos?`)) { menu.categories.splice(ci, 1); draw(); } } }, '✕')),
        el('div', { class: 'colhead' }, el('span', {}, 'Nombre'), el('span', {}, 'Descripción'), el('span', {}, 'Precio'), el('span', {}, 'Etiquetas'), el('span', {}, 'Alérgenos'), el('span', {}, '')),
        c.items.map((it, ii) => el('div', { class: `mitem ${it.available === false ? 'off' : ''}` },
          el('input', { value: it.name, placeholder: 'Nombre del plato', oninput: e => { it.name = e.target.value; } }),
          el('input', { value: it.description, placeholder: 'Descripción corta', oninput: e => { it.description = e.target.value; } }),
          el('input', { value: it.price, type: 'number', step: '0.01', min: '0', oninput: e => { it.price = e.target.value; } }),
          el('input', { value: (it.tags || []).join(', '), placeholder: 'vegano, sin gluten', list: 'tag-list', oninput: e => { it.tags = e.target.value.split(','); } }),
          el('input', { value: (it.allergens || []).join(', '), placeholder: 'ninguno', list: 'allergen-list', oninput: e => { it.allergens = e.target.value.split(','); } }),
          el('div', { class: 'acts' },
            el('label', { class: 'toggle', title: 'Disponible hoy' }, el('input', { type: 'checkbox', checked: it.available !== false, onchange: e => { it.available = e.target.checked; draw(); } })),
            el('button', { class: 'icon', title: 'Subir', onclick: () => { if (ii) { c.items.splice(ii - 1, 0, c.items.splice(ii, 1)[0]); draw(); } } }, '↑'),
            el('button', { class: 'icon', title: 'Eliminar', onclick: () => { c.items.splice(ii, 1); draw(); } }, '✕')))),
        el('button', { class: 'btn small', style: 'margin-top:10px', onclick: () => { c.items.push(blankDish()); draw(); } }, '+ Agregar plato')))
        : [el('div', { class: 'section' }, el('h2', {}, 'Tu carta está vacía'), el('p', { class: 'help' }, 'Empieza con “+ Agregar categoría” (por ejemplo Entradas, Platos fuertes, Postres, Bebidas) y agrega tus platos, o pega tu carta desde una hoja de cálculo más abajo. No olvides “Guardar carta”.'))]));
    };
    async function save() {
      try { const r = await api('/api/admin/menu', { method: 'PUT', body: menu }); me.menu = r.menu; menu = JSON.parse(JSON.stringify(r.menu)); draw(); toast('Carta guardada'); }
      catch (e) { toast(e.message); }
    }
    page('Carta', 'Los precios, descripciones y etiquetas son lo que usa el asistente para responder. Desmarca un plato para ocultarlo cuando se acabe.',
      el('div', { class: 'banner' }, 'Alérgenos: escribe todo lo que contiene el plato (gluten, lácteos, nueces, maní, huevo, soya, mariscos, pescado, ajonjolí). El asistente entiende que un plato con la lista llena no contiene lo que no aparece. Etiquetas útiles: vegano, vegetariano, sin gluten, sin lácteos, picante, popular.'),
      el('datalist', { id: 'tag-list' }, ['vegano', 'vegetariano', 'sin gluten', 'sin lácteos', 'sin nueces', 'picante', 'popular', 'nuevo'].map(v => el('option', { value: v }))),
      el('datalist', { id: 'allergen-list' }, ['gluten', 'lácteos', 'nueces', 'maní', 'huevo', 'soya', 'mariscos', 'pescado', 'ajonjolí'].map(v => el('option', { value: v }))),
      wrap,
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        el('button', { class: 'btn', onclick: () => { menu.categories.push({ name: 'Nueva categoría', items: [blankDish()] }); draw(); } }, '+ Agregar categoría'),
        el('button', { class: 'btn danger', onclick: () => { if (confirm('¿Vaciar toda la carta? Se borran todas las categorías y platos al guardar.')) { menu.categories = []; draw(); toast('Carta vaciada. Toca "Guardar carta" para confirmar.'); } } }, 'Vaciar carta')),
      el('div', { class: 'section', style: 'margin-top:16px' },
        el('h2', {}, 'Prueba el asistente de la carta'),
        el('p', { class: 'help' }, `Pregunta como lo haría un cliente. ${me.aiEnabled ? 'Responde Claude.' : 'Responde el motor integrado.'} Guarda la carta antes de probar los cambios.`),
        el('div', { class: 'chat-test' }, testIn, el('button', { class: 'btn primary', onclick: async () => {
          testOut.textContent = '…';
          const r = await api('/api/admin/chat-test', { method: 'POST', body: { message: testIn.value } });
          const names = r.item_ids.map(id => me.menu.categories.flatMap(c => c.items).find(i => i.id === id)?.name).filter(Boolean);
          testOut.textContent = `${r.reply}${names.length ? `\n→ ${names.join(', ')}` : ''}`;
        } }, 'Preguntar'))),
      el('div', { class: 'section' },
        el('h2', {}, 'Importar desde una hoja de cálculo'),
        el('p', { class: 'help' }, 'Pega un CSV (desde Excel o Google Sheets: Archivo → Descargar → CSV) con las columnas: categoría, nombre, descripción, precio, etiquetas, alérgenos. Separa varias etiquetas o alérgenos con |.'),
        csv,
        el('div', { style: 'display:flex;gap:8px;margin-top:10px' },
          el('button', { class: 'btn', onclick: () => importCsv('append') }, 'Agregar a la carta'),
          el('button', { class: 'btn danger', onclick: () => { if (confirm('¿Reemplazar toda la carta con este CSV?')) importCsv('replace'); } }, 'Reemplazar la carta'))),
      el('div', { class: 'savebar' }, el('button', { class: 'btn primary', onclick: save }, 'Guardar carta')));
    async function importCsv(mode) {
      try { const r = await api('/api/admin/menu/import', { method: 'POST', body: { csv: csv.value, mode } }); me.menu = r.menu; menu = JSON.parse(JSON.stringify(r.menu)); csv.value = ''; draw(); toast(`Se importaron ${r.imported} platos`); }
      catch (e) { toast(e.message); }
    }
    draw();
  }

  // ---------- ajustes ----------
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
    if (s.ordering.whatsapp == null) s.ordering.whatsapp = '';
    // Restaurantes creados antes de que existiera la sección de marca.
    for (const [k, v] of Object.entries({ brandColor: '#6d28d9', accentColor: '', backgroundColor: '#ffffff', fontStyle: 'moderna', logoUrl: '', showNameWithLogo: true })) if (s[k] == null) s[k] = v;

    function brandingSection() {
      const PALETTES = [
        ['Blanco y violeta', '#6d28d9', '', '#ffffff'],
        ['Noche violeta', '#8b5cf6', '', '#0d0b14'],
        ['Carbón y oro', '#d4a017', '#f2c94c', '#141210'],
        ['Crema y terracota', '#c2410c', '#9a3412', '#fbf5ec'],
        ['Verde bosque', '#2f6f4e', '#b7791f', '#f4f1e8'],
        ['Blanco y rojo', '#d62828', '#d62828', '#ffffff'],
        ['Azul mar', '#0e7490', '#f97316', '#f1f7f9'],
      ];
      const logoImg = el('img', { class: 'logo logo-lg', alt: 'Logo' });
      const logoBox = el('div', { class: 'logo-box' });
      const prevLogo = el('img', { class: 'logo logo-sm', alt: '' });
      const prevName = el('div', { class: 'brand-name' });
      const preview = el('div', { class: 'brand-preview' },
        el('div', { class: 'bp-top' }, el('div', { class: 'brand-row' }, prevLogo, el('div', {}, prevName, el('div', { class: 'muted small' }, 'Abierto ahora'))), el('span', { class: 'pill' }, '★ Mis premios')),
        el('div', { class: 'bp-body' },
          el('div', { class: 'pane-title' }, 'Nuestra carta'),
          el('div', { class: 'item' }, el('div', { class: 'info' }, el('div', { class: 'name' }, 'Pollo a la parrilla con limón'), el('div', { class: 'desc' }, 'Hierbas, papas criollas y ensalada'), el('div', { class: 'tags' }, el('span', { class: 'tag popular' }, 'popular'), el('span', { class: 'tag gf' }, 'sin gluten'))), el('div', { class: 'right' }, el('div', { class: 'price' }, '$18.00'))),
          el('div', { class: 'msg-bot' }, el('div', { class: 'who' }, 'Asistente'), el('div', { class: 'text' }, 'Sí, el pollo a la parrilla es sin gluten.')),
          el('button', { class: 'btn primary block', type: 'button' }, 'Sí, lo quiero')));
      const colorIn = (p, label) => {
        const input = el('input', { type: 'color', value: get(p) || '#6d28d9', oninput: e => { set(p, e.target.value); refresh(); } });
        input.dataset.path = p;
        return el('label', {}, label, input);
      };
      const accentAuto = el('label', { class: 'toggle', style: 'margin-top:8px' }, el('input', { type: 'checkbox', checked: !s.accentColor, onchange: e => { s.accentColor = e.target.checked ? '' : (box.querySelector('[data-path=accentColor]').value); refresh(); } }), 'Acento automático (a partir del color principal)');
      const fontSel = el('select', { onchange: e => { s.fontStyle = e.target.value; refresh(); } },
        [['moderna', 'Moderna'], ['clasica', 'Clásica (con serifa)'], ['redondeada', 'Redondeada']].map(([v, t]) => el('option', { value: v }, t)));
      fontSel.value = s.fontStyle;
      const fileIn = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml', class: 'hidden', onchange: e => loadLogo(e.target.files[0]) });
      const urlIn = el('input', { placeholder: 'https://… (opcional, en vez de subir)', value: /^https:/.test(s.logoUrl) ? s.logoUrl : '', oninput: e => { s.logoUrl = e.target.value.trim(); refresh(); } });

      async function loadLogo(file) {
        if (!file) return;
        try {
          const src = await new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = fail; r.readAsDataURL(file); });
          const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('No se pudo leer la imagen')); i.src = src; });
          // Se reduce a 480 px como máximo para que la carta cargue rápido.
          const k = Math.min(1, 480 / Math.max(img.naturalWidth || 480, img.naturalHeight || 480));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round((img.naturalWidth || 480) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || 480) * k));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          let out = c.toDataURL('image/png');
          if (out.length > 350000) out = c.toDataURL('image/webp', 0.85);
          if (out.length > 350000) throw new Error('El logo es muy pesado. Prueba con una imagen más pequeña.');
          s.logoUrl = out; urlIn.value = ''; refresh(); toast('Logo listo. Toca "Guardar ajustes".');
        } catch (err) { toast(err.message); }
        fileIn.value = '';
      }
      function refresh() {
        const vars = window.rmbTheme(s);
        for (const [k, v] of Object.entries(vars)) preview.style.setProperty(k, v);
        preview.style.background = vars['--bg']; preview.style.color = vars['--text']; preview.style.fontFamily = vars['--font'];
        for (const i of [logoImg, prevLogo]) { i.classList.toggle('hidden', !s.logoUrl); if (s.logoUrl) i.src = s.logoUrl; }
        logoBox.replaceChildren(s.logoUrl ? logoImg : el('div', { class: 'muted small' }, 'Sin logo todavía. Se mostrará el nombre del restaurante.'));
        prevName.textContent = s.name;
        prevName.classList.toggle('hidden', !!s.logoUrl && !s.showNameWithLogo);
        box.querySelectorAll('input[type=color]').forEach(i => { const v = s[i.dataset.path]; if (v) i.value = v; });
        if (s.accentColor === '') { const a = box.querySelector('[data-path=accentColor]'); a.disabled = true; } else box.querySelector('[data-path=accentColor]').disabled = false;
        accentAuto.querySelector('input').checked = !s.accentColor;
      }
      const box = section('Logo y colores', 'Así se ve tu carta para el cliente. Los cambios se ven en la vista previa; toca "Guardar ajustes" para publicarlos.',
        el('div', { class: 'brand-grid' },
          el('div', {},
            el('div', { class: 'label' }, 'Logo'),
            logoBox,
            el('div', { class: 'row-btns' },
              el('button', { class: 'btn small', type: 'button', onclick: () => fileIn.click() }, 'Subir logo'),
              el('button', { class: 'btn small ghost', type: 'button', onclick: () => { s.logoUrl = ''; urlIn.value = ''; refresh(); } }, 'Quitar logo'), fileIn),
            el('p', { class: 'help' }, 'PNG con fondo transparente o JPG. Se ajusta solo al tamaño de la carta.'),
            el('label', {}, 'O pega el enlace de tu logo', urlIn),
            el('label', { class: 'toggle', style: 'margin-top:12px' }, el('input', { type: 'checkbox', checked: s.showNameWithLogo, onchange: e => { s.showNameWithLogo = e.target.checked; refresh(); } }), 'Mostrar el nombre junto al logo'),
            el('div', { class: 'label', style: 'margin-top:18px' }, 'Combinaciones listas'),
            el('div', { class: 'palettes' }, PALETTES.map(([name, b, a, bg]) => el('button', { type: 'button', class: 'palette', title: name, onclick: () => { Object.assign(s, { brandColor: b, accentColor: a, backgroundColor: bg }); refresh(); } },
              el('span', { class: 'sw', style: `background:${bg}` }, el('i', { style: `background:${b}` }), el('i', { style: `background:${a || b}` })), name))),
            el('div', { class: 'grid3' }, colorIn('brandColor', 'Color principal'), colorIn('accentColor', 'Color de acento'), colorIn('backgroundColor', 'Color de fondo')),
            el('p', { class: 'help' }, 'Principal: botones y resaltados. Acento: precios y códigos. Fondo: claro u oscuro, el texto se ajusta solo.'),
            accentAuto,
            el('label', {}, 'Tipo de letra', fontSel)),
          el('div', {}, el('div', { class: 'label' }, 'Vista previa en el celular'), preview)));
      refresh();
      return box;
    }

    const days = { mon: 'Lunes', tue: 'Martes', wed: 'Miércoles', thu: 'Jueves', fri: 'Viernes', sat: 'Sábado', sun: 'Domingo' };

    page('Ofertas y ajustes', 'Aquí se configura todo lo que ve el cliente y cada mensaje automático.',
      section('Datos básicos', null,
        el('div', { class: 'grid2' },
          field('name', 'Nombre del restaurante'), field('tagline', 'Frase bajo el título de la carta'),
          field('address', 'Dirección'), field('phone', 'Teléfono'),
          field('publicUrl', 'Dirección web pública', { placeholder: 'https://menu.mirestaurante.com', help: '(se usa en los QR y en los enlaces de los mensajes)' }),
          field('currency', 'Código de moneda', { placeholder: 'COP, USD, MXN, EUR…' }), field('locale', 'Formato regional', { placeholder: 'es-CO, es-MX, es-ES…' }),
          field('timezone', 'Zona horaria', { placeholder: 'America/Bogota' }))),
      brandingSection(),
      section('Horario', 'Se usa para responder "¿están abiertos?". Si la hora de cierre es menor que la de apertura, significa después de medianoche.',
        Object.entries(days).map(([k, name]) => el('div', { class: 'hours-row' },
          el('span', {}, name),
          el('input', { type: 'time', value: s.hours[k].open, oninput: e => { s.hours[k].open = e.target.value; } }),
          el('input', { type: 'time', value: s.hours[k].close, oninput: e => { s.hours[k].close = e.target.value; } }),
          el('label', { class: 'toggle', style: 'margin:0' }, el('input', { type: 'checkbox', checked: s.hours[k].closed, onchange: e => { s.hours[k].closed = e.target.checked; } }), 'Cerrado')))),
      section('Pedidos desde la mesa', 'Apagado: los clientes ven la carta y le preguntan al asistente, pero le piden al mesero. Encendido: también pueden enviar el pedido desde el celular y te llega en la pestaña Pedidos.',
        field('ordering.enabled', 'Los clientes pueden hacer pedidos desde el celular'),
        field('ordering.allowWhenClosed', 'Aceptar pedidos fuera del horario'),
        field('ordering.askTableNumber', 'Pedir el número de mesa'),
        field('ordering.whatsapp', 'WhatsApp que recibe los pedidos', { placeholder: '+57 300 123 4567', type: 'tel', help: '(opcional: con el indicativo del país. Si lo pones, el cliente envía el pedido completo a este WhatsApp)' })),
      section('Oferta de bienvenida', 'Se muestra antes de la carta a los clientes nuevos, a cambio de sus datos.',
        field('welcomeOffer.enabled', 'Mostrar la oferta de bienvenida'),
        el('div', { class: 'grid2' }, field('welcomeOffer.headline', 'Frase pequeña de arriba'), field('welcomeOffer.title', 'El regalo'),
          field('welcomeOffer.description', 'Descripción'), field('welcomeOffer.validDays', 'Válido por (días)')),
        field('welcomeOffer.askEmail', 'Pedir correo'), field('welcomeOffer.askBirthday', 'Pedir cumpleaños')),
      section('Asistente de la carta', null,
        field('ai.assistantName', 'Nombre del asistente'),
        field('ai.extraInstructions', 'Notas para el asistente', { textarea: true, help: '(p. ej. "La freidora es compartida, así que nada frito es 100% sin gluten". Solo se usa con Claude conectado).' })),
      section('Puntos de fidelidad', 'Los puntos se suman cuando registras una visita en Clientes (o cuando marcas un pedido como pagado, si los pedidos están encendidos).',
        field('loyalty.enabled', 'Activar puntos'),
        el('div', { class: 'grid2' }, field('loyalty.pointsPerUnit', 'Puntos por cada unidad de moneda'), field('loyalty.rewardThreshold', 'Puntos necesarios para un premio'),
          field('loyalty.rewardTitle', 'Premio'), field('loyalty.rewardValidDays', 'Premio válido por (días)'))),
      section('Regalo de cumpleaños', null,
        field('birthday.enabled', 'Enviar regalo de cumpleaños'),
        el('div', { class: 'grid3' }, field('birthday.daysBefore', 'Días antes del cumpleaños'), field('birthday.rewardTitle', 'Regalo'), field('birthday.validDays', 'Válido por (días después del cumpleaños)'))),
      section('Recordatorios', null,
        field('reminders.enabled', 'Recordar a los clientes antes de que venza un premio'), field('reminders.daysBeforeExpiry', 'Días antes de que venza'),
        field('winback.enabled', 'Enviar un mensaje de “te extrañamos”'), field('winback.afterDays', 'Después de estos días sin visita')),
      section('Trae a un amigo', 'Cada cliente recibe un enlace para compartir. Cuando un amigo se une con él, ambos reciben un premio.',
        field('referral.enabled', 'Activar referidos'),
        el('div', { class: 'grid3' }, field('referral.friendRewardTitle', 'El amigo recibe'), field('referral.referrerRewardTitle', 'Quien comparte recibe'), field('referral.validDays', 'Válido por (días)'))),
      section('Opiniones y reseñas', 'Los clientes califican su visita. A todos se les ofrece tu enlace de reseñas de Google (Google no permite pedírselo solo a los clientes contentos); desde la calificación de abajo, la invitación se destaca más.',
        field('feedback.enabled', 'Pedir opiniones'),
        el('div', { class: 'grid2' }, field('feedback.googleReviewUrl', 'Enlace de reseñas de Google', { placeholder: 'https://g.page/r/…/review' }), field('feedback.reviewPromptMinStars', 'Destacar el enlace desde (estrellas)'))),
      section('Textos de los mensajes', 'Variables: {{first_name}} {{name}} {{restaurant}} {{reward}} {{code}} {{days_left}} {{points}} {{link}} {{referral_link}}',
        field('templates.welcome', 'Al registrarse', { textarea: true }),
        field('templates.birthday', 'Cumpleaños', { textarea: true }),
        field('templates.rewardReminder', 'Premio por vencer', { textarea: true }),
        field('templates.winback', 'Te extrañamos', { textarea: true }),
        field('templates.loyaltyReward', 'Premio por puntos / regalo', { textarea: true }),
        field('templates.referralThanks', 'Se unió un amigo', { textarea: true })),
      section('Contraseña', null, (() => {
        const cur = el('input', { type: 'password', placeholder: 'Contraseña actual' }), nxt = el('input', { type: 'password', placeholder: 'Nueva contraseña (8 caracteres o más)' });
        return el('div', { class: 'grid3' }, cur, nxt, el('button', { class: 'btn', style: 'margin-top:6px', onclick: async () => {
          try { await api('/api/admin/password', { method: 'POST', body: { current: cur.value, next: nxt.value } }); toast('Contraseña cambiada'); cur.value = nxt.value = ''; } catch (e) { toast(e.message); }
        } }, 'Cambiar contraseña'));
      })()),
      el('div', { class: 'savebar' }, el('button', { class: 'btn primary', onclick: async () => {
        try {
          const r = await api('/api/admin/settings', { method: 'PUT', body: s });
          me.settings = r.settings; $('#side-name').textContent = r.settings.name;
          document.documentElement.style.setProperty('--brand', r.settings.brandColor);
          applyOrderingVisibility();
          toast('Guardado');
        } catch (e) { toast(e.message); }
      } }, 'Guardar ajustes')));
  }

  start();
})();
