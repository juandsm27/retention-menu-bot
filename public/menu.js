(() => {
  const slug = location.pathname.split('/').filter(Boolean)[1];
  const params = new URLSearchParams(location.search);
  const table = params.get('t') || '';
  const ref = params.get('ref') || '';
  const K = k => `rmb:${slug}:${k}`;
  const ls = {
    get(k) { try { return localStorage.getItem(K(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(K(k), v); } catch { /* private mode */ } },
  };
  const ss = {
    get(k) { try { return sessionStorage.getItem(K(k)); } catch { return null; } },
    set(k, v) { try { sessionStorage.setItem(K(k), v); } catch { /* private mode */ } },
  };
  const $ = s => document.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(kid));
    return n;
  };

  let data = null;
  let token = ls.get('token');
  let cart = [];
  try { cart = JSON.parse(ls.get('cart') || '[]'); } catch { cart = []; }
  const history = [];
  let lastOrder = null;

  async function api(path, opts = {}) {
    const res = await fetch(`/api/r/${slug}${path}`, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { 'x-customer-token': token } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Algo salió mal');
    return json;
  }

  const money = v => new Intl.NumberFormat(data.settings.locale || 'es-CO', { style: 'currency', currency: data.settings.currency || 'USD' }).format(v);
  const items = () => data.menu.categories.flatMap(c => c.items);
  const findItem = id => items().find(i => i.id === id);
  const show = id => { document.querySelectorAll('.view').forEach(v => v.classList.toggle('hidden', v.id !== id)); window.scrollTo(0, 0); };
  const openSheet = id => $(id).classList.remove('hidden');
  const closeSheets = () => document.querySelectorAll('.sheet').forEach(s => s.classList.add('hidden'));
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 1800);
  }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-close]') || e.target.classList.contains('sheet')) closeSheets();
  });

  // ---------- boot ----------
  async function boot() {
    try {
      data = await api(ref ? `?ref=${encodeURIComponent(ref)}` : '');
    } catch (e) {
      $('#v-loading .muted').textContent = e.message;
      return;
    }
    const s = data.settings;
    document.title = s.name;
    for (const [k, v] of Object.entries(window.rmbTheme(s))) document.documentElement.style.setProperty(k, v);
    document.querySelectorAll('[data-logo]').forEach(img => {
      img.classList.toggle('hidden', !s.logoUrl);
      if (s.logoUrl) { img.src = s.logoUrl; img.alt = s.name; }
    });
    document.querySelectorAll('[data-bind]').forEach(n => { n.textContent = s[n.dataset.bind] || ''; });
    document.querySelectorAll('[data-name-with-logo]').forEach(n => n.classList.toggle('hidden', !!s.logoUrl && s.showNameWithLogo === false));
    if (!data.customer && token) { token = null; ls.set('token', ''); }
    cart = cart.filter(l => findItem(l.id));
    renderMenu();
    renderCart();
    $('#order-hint').textContent = s.ordering.enabled ? '' : 'Para pedir, llama a tu mesero. Aquí puedes ver la carta y preguntarle al asistente.';
    $('#btn-rate-menu').classList.toggle('hidden', !s.feedback.enabled);
    $('#btn-rate-menu').onclick = () => openFeedback();
    $('#open-state').textContent = data.isOpen ? 'Abierto ahora' : 'Cerrado ahora';
    $('#closed-banner').classList.toggle('hidden', data.isOpen || !s.ordering.enabled || s.ordering.allowWhenClosed);

    const canOffer = (s.welcomeOffer.enabled || (ref && s.referral.enabled)) && !data.customer && !ss.get('offerSeen');
    if (canOffer) {
      setTimeout(() => showOffer(), 700); // short "loading menu" moment, like a reveal
    } else {
      show('v-main');
    }
  }

  function showOffer() {
    const s = data.settings;
    if (data.referredBy && s.referral.enabled) {
      $('#offer-eyebrow').textContent = `${data.referredBy} te invitó`;
      $('#offer-q').textContent = '¡Bienvenido! ¿Te gustaría';
      $('#offer-title').textContent = s.referral.friendRewardTitle;
      $('#offer-desc').textContent = 'Cuéntanos un poco de ti para reclamarlo.';
    } else {
      $('#offer-eyebrow').textContent = s.welcomeOffer.headline;
      $('#offer-q').textContent = '¿Te gustaría una';
      $('#offer-title').textContent = s.welcomeOffer.title;
      $('#offer-desc').textContent = s.welcomeOffer.description;
    }
    show('v-offer');
  }

  $('#offer-yes').onclick = () => { ss.set('offerSeen', '1'); setupSignup(); show('v-signup'); };
  $('#offer-no').onclick = () => { ss.set('offerSeen', '1'); show('v-main'); };
  $('#signup-skip').onclick = () => show('v-main');

  function setupSignup() {
    const s = data.settings;
    $('#f-email').classList.toggle('hidden', !s.welcomeOffer.askEmail);
    $('#f-bday').classList.toggle('hidden', !s.welcomeOffer.askBirthday);
    const m = $('select[name=bmonth]'), d = $('select[name=bday]');
    if (m.options.length === 1) {
      const fmt = new Intl.DateTimeFormat(s.locale || 'es-CO', { month: 'long' });
      for (let i = 1; i <= 12; i++) m.append(el('option', { value: String(i).padStart(2, '0') }, fmt.format(new Date(2000, i - 1, 1))));
      for (let i = 1; i <= 31; i++) d.append(el('option', { value: String(i).padStart(2, '0') }, String(i)));
    }
  }

  $('#signup-form').onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector('[type=submit]');
    $('#signup-error').textContent = '';
    btn.disabled = true;
    try {
      const birthday = f.bmonth.value && f.bday.value ? `${f.bmonth.value}-${f.bday.value}` : '';
      const res = await api('/signup', { method: 'POST', body: { name: f.name.value, phone: f.phone.value, email: f.email.value, birthday, optIn: f.optIn.checked, ref } });
      token = res.token; ls.set('token', token);
      data.customer = res.customer;
      if (res.reward) {
        $('#rw-title').textContent = res.reward.title;
        $('#rw-for').textContent = `para ${res.customer.firstName}`;
        $('#rw-code').textContent = res.reward.code;
        $('#rw-days').textContent = Math.max(0, Math.ceil((new Date(res.reward.expiresAt) - Date.now()) / 86400000));
        show('v-reward');
      } else {
        toast(`¡Qué bueno verte de nuevo, ${res.customer.firstName}!`);
        show('v-main');
      }
    } catch (err) {
      $('#signup-error').textContent = err.message;
    } finally { btn.disabled = false; }
  };
  $('#rw-continue').onclick = () => show('v-main');

  // ---------- menu ----------
  const TAG_CLASS = { 'gluten-free': 'gf', vegan: 'vegan', vegetarian: 'vegetarian', spicy: 'spicy', popular: 'popular' };
  const TAG_LABEL = {};
  const tagKey = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const TAG_CANON = { 'sin gluten': 'gluten-free', 'libre de gluten': 'gluten-free', gf: 'gluten-free', vegano: 'vegan', vegana: 'vegan', vegetariano: 'vegetarian', vegetariana: 'vegetarian', picante: 'spicy', 'sin lacteos': 'dairy-free', 'sin nueces': 'nut-free', recomendado: 'popular', favorito: 'popular' };
  const tagClass = t => TAG_CLASS[TAG_CANON[tagKey(t)] || tagKey(t)] || '';
  function itemRow(it) {
    const inCart = cart.find(l => l.id === it.id);
    const canOrder = data.settings.ordering.enabled;
    return el('div', { class: 'item', 'data-id': it.id },
      el('div', { class: 'info' },
        el('div', { class: 'name' }, it.name),
        it.description ? el('div', { class: 'desc' }, it.description) : null,
        it.tags && it.tags.length ? el('div', { class: 'tags' }, it.tags.map(t => el('span', { class: `tag ${tagClass(t)}` }, TAG_LABEL[t] || t))) : null),
      el('div', { class: 'right' },
        el('div', { class: 'price' }, money(it.price)),
        canOrder ? el('button', { class: `add ${inCart ? 'in' : ''}`, 'aria-label': `Agregar ${it.name}`, onclick: () => addToCart(it.id) }, inCart ? `×${inCart.qty}` : '+') : null));
  }
  function renderMenu() {
    const nav = $('#cat-nav'), list = $('#menu-list');
    nav.replaceChildren(); list.replaceChildren();
    data.menu.categories.forEach((c, i) => {
      nav.append(el('a', { href: `#cat-${i}` }, c.name));
      list.append(el('div', { class: 'cat-title', id: `cat-${i}` }, c.name), ...c.items.map(itemRow));
    });
    if (!data.menu.categories.length) list.append(el('p', { class: 'muted' }, 'Estamos preparando la carta.'));
  }
  function refreshRows() {
    document.querySelectorAll('.item[data-id]').forEach(row => row.replaceWith(itemRow(findItem(row.dataset.id))));
  }

  // ---------- cart ----------
  function saveCart() { ls.set('cart', JSON.stringify(cart)); renderCart(); refreshRows(); }
  function addToCart(id) {
    const l = cart.find(x => x.id === id);
    if (l) l.qty++; else cart.push({ id, qty: 1 });
    toast('Agregado al pedido');
    saveCart();
  }
  function renderCart() {
    const n = cart.reduce((a, l) => a + l.qty, 0);
    const total = cart.reduce((a, l) => a + l.qty * (findItem(l.id)?.price || 0), 0);
    $('#cartbar').classList.toggle('hidden', !n);
    $('#cart-count').textContent = `${n} producto${n === 1 ? '' : 's'}`;
    $('#cart-total').textContent = money(total);
    $('#order-total').textContent = money(total);
    const lines = $('#order-lines'); lines.replaceChildren();
    for (const l of cart) {
      const it = findItem(l.id); if (!it) continue;
      lines.append(el('div', { class: 'line' },
        el('div', { class: 'n' }, it.name, el('div', { class: 'small muted' }, money(it.price))),
        el('div', { class: 'qty' },
          el('button', { onclick: () => { l.qty--; if (l.qty <= 0) cart = cart.filter(x => x !== l); saveCart(); if (!cart.length) closeSheets(); } }, '−'),
          el('span', {}, String(l.qty)),
          el('button', { onclick: () => { l.qty++; saveCart(); } }, '+'))));
    }
  }
  $('#btn-review-order').onclick = () => {
    $('#f-table').classList.toggle('hidden', !data.settings.ordering.askTableNumber);
    $('#order-table').value = $('#order-table').value || table;
    const wa = !!data.settings.ordering.whatsapp;
    $('#f-name').classList.toggle('hidden', !wa || !!data.customer);
    $('#btn-place').textContent = wa ? 'Confirmar pedido' : 'Hacer pedido';
    $('#order-error').textContent = '';
    openSheet('#sheet-order');
  };
  // Texto del pedido para WhatsApp, con todo el detalle.
  function orderText(o) {
    const out = [`*Pedido #${o.number} - ${data.settings.name}*`];
    if (o.customerName && o.customerName !== 'Invitado') out.push(`Cliente: ${o.customerName}`);
    if (o.table) out.push(`Mesa: ${o.table}`);
    out.push('');
    for (const l of o.items) out.push(`- ${l.qty} x ${l.name}: ${money(l.price * l.qty)}`);
    if (o.note) out.push('', `Nota: ${o.note}`);
    out.push('', `*Total: ${money(o.total)}*`);
    return out.join('\n');
  }
  $('#btn-place').onclick = async () => {
    const btn = $('#btn-place'); btn.disabled = true; $('#order-error').textContent = '';
    try {
      const res = await api('/orders', { method: 'POST', body: { items: cart, table: $('#order-table').value, note: $('#order-note').value, name: $('#order-name').value } });
      lastOrder = res.order;
      cart = []; saveCart(); $('#order-note').value = '';
      closeSheets();
      const waNum = data.settings.ordering.whatsapp;
      $('#btn-wa').classList.toggle('hidden', !waNum);
      $('#btn-rate').classList.toggle('primary', !waNum);
      if (waNum) $('#btn-wa').href = `https://wa.me/${waNum}?text=${encodeURIComponent(orderText(res.order))}`;
      $('#placed-title').textContent = waNum ? `Pedido #${res.order.number} listo` : `Pedido #${res.order.number} enviado a la cocina`;
      const L = data.settings.loyalty;
      $('#placed-sub').textContent = waNum ? 'Último paso: envíalo por WhatsApp para que el restaurante lo reciba.' : data.customer && L.enabled
        ? `Ganarás unos ${Math.floor(res.order.total * L.pointsPerUnit)} puntos cuando pagues.`
        : (L.enabled ? 'Únete a nuestros premios para ganar puntos en cada visita.' : '¡Buen provecho!');
      openSheet('#sheet-placed');
    } catch (e) {
      $('#order-error').textContent = e.message;
    } finally { btn.disabled = false; }
  };

  // ---------- chat ----------
  function showChat(on) {
    $('#chat-pane').classList.toggle('hidden', !on);
    $('#menu-pane').classList.toggle('hidden', on);
  }
  $('#back-to-menu').onclick = () => showChat(false);
  $('#ask-form').onsubmit = async e => {
    e.preventDefault();
    const input = $('#ask-input');
    const q = input.value.trim(); if (!q) return;
    input.value = '';
    showChat(true);
    const log = $('#chat-log');
    log.append(el('div', { class: 'msg-user' }, q));
    const typing = el('div', { class: 'msg-bot' }, el('div', { class: 'who' }, `✦ ${data.settings.assistantName}`), el('div', { class: 'typing' }, el('span'), el('span'), el('span')));
    log.append(typing);
    typing.scrollIntoView({ behavior: 'smooth', block: 'end' });
    try {
      const res = await api('/chat', { method: 'POST', body: { message: q, history } });
      history.push({ role: 'user', content: q }, { role: 'assistant', content: res.reply });
      const cards = (res.item_ids || []).map(findItem).filter(Boolean);
      typing.replaceChildren(
        el('div', { class: 'who' }, `✦ ${data.settings.assistantName}`),
        el('div', { class: 'text' }, res.reply),
        cards.length ? el('div', { class: 'cards' }, cards.map(itemRow)) : null);
    } catch (err) {
      typing.replaceChildren(el('div', { class: 'text muted' }, err.message));
    }
    typing.scrollIntoView({ behavior: 'smooth', block: 'end' });
  };

  // ---------- feedback ----------
  let rating = 0;
  $('#btn-rate').onclick = () => openFeedback();
  function openFeedback() {
    closeSheets();
    rating = 0;
    $('#fb-step1').classList.remove('hidden'); $('#fb-step2').classList.add('hidden');
    $('#fb-name').textContent = data.customer ? `, ${data.customer.firstName}!` : '!';
    $('#fb-comment').value = '';
    $('#btn-fb-send').disabled = true;
    const stars = $('#stars'); stars.replaceChildren();
    for (let i = 1; i <= 5; i++) {
      stars.append(el('button', { 'aria-label': `${i} star${i > 1 ? 's' : ''}`, onclick: () => {
        rating = i;
        stars.querySelectorAll('button').forEach((b, j) => b.classList.toggle('on', j < i));
        $('#btn-fb-send').disabled = false;
      } }, '★'));
    }
    openSheet('#sheet-feedback');
  }
  $('#btn-fb-send').onclick = async () => {
    const comment = $('#fb-comment').value;
    try {
      const res = await api('/feedback', { method: 'POST', body: { rating, comment, orderId: lastOrder && lastOrder.id } });
      $('#fb-step1').classList.add('hidden'); $('#fb-step2').classList.remove('hidden');
      const g = $('#btn-google');
      if (res.highlightReview) {
        $('#fb-thanks').textContent = '¡Gracias! 💜';
        $('#fb-text').textContent = res.reviewUrl ? '¿Lo compartirías en Google? Ayuda a que otras personas nos encuentren.' + (comment ? ' Copiamos tu comentario para que lo pegues.' : '') : 'Nos alegra que lo hayas disfrutado.';
      } else {
        $('#fb-thanks').textContent = 'Gracias por contarnos';
        $('#fb-text').textContent = 'Tu comentario le llegó directo al administrador. La próxima vez lo haremos mejor.';
      }
      g.classList.toggle('hidden', !res.reviewUrl);
      if (res.reviewUrl) {
        g.href = res.reviewUrl;
        g.className = `btn block ${res.highlightReview ? 'primary' : 'ghost'}`;
        g.textContent = res.highlightReview ? 'Escribir una reseña en Google' : 'Dejar una reseña pública';
        g.onclick = () => { if (comment) navigator.clipboard?.writeText(comment).catch(() => {}); };
      }
      renderRefer($('#fb-refer'));
    } catch (e) { toast(e.message); }
  };

  // ---------- referral + rewards ----------
  function referLink() {
    return data.customer ? `${location.origin}/r/${slug}?ref=${data.customer.referralCode}` : null;
  }
  function renderRefer(box) {
    const s = data.settings;
    const link = referLink();
    box.classList.toggle('hidden', !(s.referral.enabled && link));
    if (!link) return;
    const text = `¡Me encanta ${s.name}! Usa mi enlace y recibe ${s.referral.friendRewardTitle}: ${link}`;
    box.replaceChildren(
      el('div', { class: 'eyebrow' }, 'Trae a un amigo'),
      el('div', { class: 'people' }, '👤—👤'),
      el('h2', {}, `Tu amigo recibe ${s.referral.friendRewardTitle}`),
      el('div', { class: 'muted small' }, `Tú recibes ${s.referral.referrerRewardTitle} cuando se una.`),
      el('button', { class: 'btn primary block', onclick: async () => {
        if (navigator.share) { try { await navigator.share({ title: s.name, text, url: link }); return; } catch { /* cancelled */ } }
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
      } }, 'Compartir con un amigo'));
  }

  $('#btn-rewards').onclick = async () => {
    const body = $('#rewards-body'); body.replaceChildren();
    const s = data.settings;
    if (!data.customer) {
      body.append(
        el('p', {}, s.loyalty.enabled ? `Únete y gana ${s.loyalty.pointsPerUnit} punto${s.loyalty.pointsPerUnit === 1 ? '' : 's'} por cada ${money(1)}. Al llegar a ${s.loyalty.rewardThreshold} puntos recibes ${s.loyalty.rewardTitle}.` : 'Únete para recibir nuestras promociones.'),
        el('button', { class: 'btn primary block', onclick: () => { closeSheets(); setupSignup(); show('v-signup'); } }, s.welcomeOffer.enabled ? `Unirme y recibir: ${s.welcomeOffer.title}` : 'Unirme'));
      openSheet('#sheet-rewards');
      return;
    }
    try { data.customer = (await api('/me')).customer; } catch { /* use cached */ }
    const c = data.customer, L = s.loyalty;
    if (L.enabled) {
      body.append(el('div', { class: 'eyebrow' }, 'Puntos'), el('div', { class: 'points-big' }, String(c.points)),
        el('div', { class: 'progress' }, el('div', { style: `width:${Math.min(100, c.points / L.rewardThreshold * 100)}%` })),
        el('div', { class: 'small muted' }, `Te faltan ${Math.max(0, L.rewardThreshold - c.points)} puntos para: ${L.rewardTitle}`));
    }
    body.append(el('h2', { style: 'margin-top:18px' }, 'Tus códigos'));
    if (!c.rewards.length) body.append(el('p', { class: 'muted' }, 'No tienes premios activos en este momento.'));
    for (const r of c.rewards) {
      const days = Math.max(0, Math.ceil((new Date(r.expiresAt) - Date.now()) / 86400000));
      body.append(el('div', { class: 'reward-row' },
        el('div', {}, el('div', { style: 'font-weight:700' }, r.title), el('div', { class: 'c' }, r.code)),
        el('div', {}, el('div', { class: 'd' }, String(days)), el('div', { class: 'small muted' }, 'días restantes'))));
    }
    const refer = el('div', { class: 'card refer' }); body.append(refer); renderRefer(refer);
    body.append(el('button', { class: 'btn ghost block', onclick: () => { token = null; ls.set('token', ''); data.customer = null; closeSheets(); toast('Sesión cerrada'); } }, '¿No eres tú? Cerrar sesión'));
    openSheet('#sheet-rewards');
  };

  boot();
})();
