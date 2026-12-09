// El "asistente de la carta": responde preguntas de los clientes usando solo la carta del restaurante.
// - Con ANTHROPIC_API_KEY, responde Claude (cualquier forma de preguntar, cualquier idioma).
// - Sin ella, un motor de reglas integrado responde lo más común (dietas, alérgenos, precios,
//   "¿tienen pollo?", horario, dirección, recomendaciones). Gratis y sin configurar nada.
const { hoursText, isOpen, money } = require('./util');

// Quita tildes y pasa a minúsculas: "Lácteos" -> "lacteos".
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = s => norm(s).match(/[a-z0-9]+/g) || [];

// Etiquetas que entiende el motor (el dueño puede escribirlas en español o inglés).
const TAG_ALIASES = {
  'gluten-free': ['sin gluten', 'libre de gluten', 'gluten-free', 'gluten free', 'gf'],
  vegan: ['vegano', 'vegana', 'vegan'],
  vegetarian: ['vegetariano', 'vegetariana', 'vegetarian'],
  'dairy-free': ['sin lacteos', 'sin lactosa', 'dairy-free', 'dairy free'],
  'nut-free': ['sin nueces', 'sin frutos secos', 'nut-free', 'nut free'],
  spicy: ['picante', 'spicy'],
  popular: ['popular', 'recomendado', 'favorito', 'especialidad', 'de la casa'],
};
const ALLERGEN_ALIASES = {
  gluten: ['gluten', 'trigo'],
  dairy: ['lacteos', 'lactosa', 'leche', 'dairy'],
  nuts: ['nueces', 'frutos secos', 'nuts', 'almendras'],
  peanuts: ['mani', 'cacahuate', 'peanuts'],
};
function canon(value, table) {
  const v = norm(value).trim();
  for (const [k, list] of Object.entries(table)) if (list.includes(v)) return k;
  return v;
}
const tagsOf = it => (it.tags || []).map(t => canon(t, TAG_ALIASES));
const allergensOf = it => (it.allergens || []).map(a => canon(a, ALLERGEN_ALIASES));

// Lo que el cliente puede pedir, con las palabras que lo delatan en la pregunta.
const DIET = [
  { tag: 'gluten-free', label: 'sin gluten', pl: 'sin gluten', words: ['sin gluten', 'libre de gluten', 'celiaco', 'celiaca', 'celiacos', 'gluten', 'gluten free'] },
  { tag: 'vegan', label: 'vegano', pl: 'veganas', words: ['vegano', 'vegana', 'veganos', 'veganas', 'vegan'] },
  { tag: 'vegetarian', label: 'vegetariano', pl: 'vegetarianas', words: ['vegetariano', 'vegetariana', 'vegetarianos', 'vegetarianas', 'sin carne', 'vegetarian'] },
  { tag: 'dairy-free', label: 'sin lácteos', pl: 'sin lácteos', words: ['sin lacteos', 'sin lactosa', 'sin leche', 'lactosa', 'lacteos', 'intolerante a la lactosa'] },
  { tag: 'nut-free', label: 'sin nueces', pl: 'sin nueces', words: ['sin nueces', 'sin frutos secos', 'nueces', 'frutos secos', 'mani'] },
  { tag: 'spicy', label: 'picante', pl: 'picantes', words: ['picante', 'picantes', 'picoso', 'picosa', 'spicy'] },
];
// Para etiquetas de alérgenos, un plato también cuenta si su lista de alérgenos está llena y no lo incluye.
const ALLERGEN_FOR_TAG = { 'gluten-free': 'gluten', 'dairy-free': 'dairy', 'nut-free': 'nuts' };

const STOP = new Set(('el la los las un una unos unas lo le les al del de en con y o u pero para por a ' +
  'es son esta estan hay ser tiene tienen tienes tengo tenemos hace que cual cuales como cuando donde quien ' +
  'algo alguno alguna algunos algunas algun nada todo todos otra otro otros otras mas menos muy tambien ' +
  'me mi mis yo te tu tus su sus se nos usted ustedes este esta estos estas ese esa esos esas eso esto ' +
  'plato platos opcion opciones comida comidas menu carta cosa cosas quiero quisiera queria puedo puede pueden podria ' +
  'recomiendas recomienda recomiendan recomendar recomendacion sugieres sugiere sugerencia mejor mejores bueno buena ' +
  'buenos buenas rico rica ricos favorito favoritos popular populares especialidad especial cuanto cuesta cuestan ' +
  'precio precios valor vale barato barata baratos baratas economico economica pedir pido comer tomar hoy noche ahora ' +
  'disponible disponibles hola gracias favor si no ok contiene contienen lleva llevan alergico alergica alergia ' +
  'apto apta aptos aptas seguro segura tipo tipos dan sirven venden ofrecen hacen debajo bajo hasta maximo ' +
  'the a an is are do does you have any what which some for with without and or me my i please menu dish dishes ' +
  'option options food something anything want would like how much recommend best free no not one ones under less than cheap').split(' '));

function stem(w) {
  if (w.length > 4 && w.endsWith('es') && /[^aeiou]es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s')) return w.slice(0, -1);
  return w;
}

function flatItems(menu) {
  const out = [];
  for (const c of menu.categories || []) for (const it of c.items || []) {
    if (it.available === false) continue;
    out.push({ ...it, category: c.name });
  }
  return out;
}

function satisfies(item, tag) {
  const tags = tagsOf(item);
  if (tags.includes(tag)) return true;
  if (tag === 'vegetarian' && tags.includes('vegan')) return true;
  const a = ALLERGEN_FOR_TAG[tag];
  const al = allergensOf(item);
  if (a && al.length && !al.includes(a) && !(a === 'nuts' && al.includes('peanuts'))) return true;
  return false;
}
function hasAllergen(item, tag) {
  const a = ALLERGEN_FOR_TAG[tag];
  return a && allergensOf(item).includes(a);
}

function listNames(items) {
  const n = items.map(i => i.name);
  if (n.length <= 1) return n.join('');
  return `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`;
}

function ruleAnswer(question, restaurant) {
  const s = restaurant.settings;
  const raw = norm(question);
  const q = ` ${raw.replace(/[^a-z0-9]+/g, ' ')} `;
  const all = flatItems(restaurant.menu);
  const cur = v => money(v, s.currency, s.locale);
  const result = (reply, items = []) => ({ reply, item_ids: items.slice(0, 6).map(i => i.id), engine: 'rules' });
  const has = re => re.test(q);

  if (!all.length) return result('Todavía estamos preparando la carta. Pregúntale a tu mesero, con gusto te ayuda.');
  if (/^\s*(hola|holi|buenas|buenos dias|buenas tardes|buenas noches|hey|hi|hello)\s*$/.test(q)) {
    return result(`¡Hola! Te ayudo a elegir algo de la carta de ${s.name}. Pregúntame cosas como "¿qué es sin gluten?" o "¿algo por menos de ${cur(15)}?"`);
  }
  if (has(/ (horario|horarios|hora|horas|abierto|abiertos|abren|abre|cierran|cierra|cerrado|atienden|open|hours) /)) {
    const open = isOpen(s.hours, s.timezone);
    return result(`${open ? 'Ahora mismo estamos abiertos' : 'Ahora mismo estamos cerrados'}. Nuestro horario:\n${hoursText(s.hours)}`);
  }
  if (has(/ (direccion|donde quedan|donde estan|ubicados|ubicacion|parqueadero|estacionamiento|como llego|address) /)) {
    return result(s.address ? `Estamos en ${s.address}.` : 'Pregúntale a tu mesero cómo llegar.');
  }
  if (has(/ (telefono|llamar|reserva|reservar|reservacion|celular|whatsapp) /)) {
    return result(s.phone ? `Puedes comunicarte al ${s.phone}.` : 'Pregúntale a tu mesero por las reservas.');
  }
  if (has(/ (punto|puntos|recompensa|recompensas|premio|premios|cumpleanos|cupon|descuento|descuentos|codigo|beneficio|beneficios) /)) {
    const bits = [];
    if (s.loyalty.enabled) bits.push(`ganas ${s.loyalty.pointsPerUnit} punto${s.loyalty.pointsPerUnit === 1 ? '' : 's'} por cada ${cur(1)} y al llegar a ${s.loyalty.rewardThreshold} puntos recibes ${s.loyalty.rewardTitle}`);
    if (s.birthday.enabled) bits.push(`te enviamos un regalo de cumpleaños (${s.birthday.rewardTitle})`);
    if (s.referral.enabled) bits.push(`cuando traes a un amigo tú recibes ${s.referral.referrerRewardTitle} y tu amigo ${s.referral.friendRewardTitle}`);
    return result(bits.length ? `Como miembro, ${bits.join('; ')}. Toca "Mis premios" para ver tus códigos.` : 'Pregúntale a tu mesero por las promociones del momento.');
  }

  const diets = DIET.filter(d => d.words.some(w => q.includes(` ${w} `)));
  const dietWordSet = new Set(diets.flatMap(d => d.words.flatMap(words)));

  let maxPrice = null;
  const pm = raw.match(/(?:menos de|por debajo de|debajo de|bajo|hasta|maximo|max|under|below|less than|up to)\s*\$?\s*(\d+(?:[.,]\d+)?)/);
  if (pm) maxPrice = Number(pm[1].replace(',', '.'));
  const wantsCheap = has(/ (barato|barata|baratos|baratas|economico|economica|economicos|cheap|cheapest) /);
  const wantsPopular = has(/ (recomiendas|recomienda|recomiendan|recomendar|recomendacion|sugieres|sugiere|sugerencia|popular|populares|mejor|mejores|favorito|favoritos|especialidad|recommend|best) /) || q.includes(' que pido ');

  const kws = [...new Set(words(q).filter(w => !STOP.has(w) && !dietWordSet.has(w) && !/^\d/.test(w) && w.length > 1).map(stem))];
  const itemStems = it => new Set(words(`${it.name} ${it.description} ${it.category} ${(it.tags || []).join(' ')}`).map(stem));
  let matched = all;
  let matchedKw = [];
  if (kws.length) {
    const hits = all.filter(it => { const st = itemStems(it); return kws.some(k => st.has(k)); });
    const firstWord = k => words(q).find(w => stem(w) === k) || k;
    matchedKw = kws.filter(k => all.some(it => itemStems(it).has(k))).map(firstWord);
    if (hits.length) matched = hits;
    else if (!diets.length && maxPrice == null && !wantsCheap && !wantsPopular) {
      const fav = all.filter(i => satisfies(i, 'popular')).slice(0, 3);
      return result(`No encontré "${kws.join(' ')}" en nuestra carta.${fav.length ? ` A nuestros clientes les encanta ${listNames(fav)}:` : ''}`, fav);
    }
  }

  if (maxPrice != null) matched = matched.filter(i => Number(i.price) <= maxPrice);
  if (wantsCheap) matched = [...matched].sort((a, b) => a.price - b.price);

  const kwLabel = matchedKw.length ? `de ${matchedKw.join(' ')}` : '';
  const lines = [];
  let show = matched;

  if (diets.length) {
    const ok = matched.filter(i => diets.every(d => satisfies(i, d.tag)));
    const notOk = matched.filter(i => !ok.includes(i));
    const label = diets.map(d => d.label).join(' y ');
    const labelPl = diets.map(d => d.pl).join(' y ');
    const allergyish = diets.some(d => ALLERGEN_FOR_TAG[d.tag]);
    if (kwLabel && matched.length) {
      if (!ok.length) {
        const alt = all.filter(i => diets.every(d => satisfies(i, d.tag))).slice(0, 4);
        lines.push(`${matched.length === 1 ? `No, ${matched[0].name} no es ${label}` : `Ninguna de nuestras opciones ${kwLabel} es ${label}`}, lo siento.${alt.length ? ` Estas opciones sí son ${labelPl}:` : ''}`);
        show = alt;
      } else if (notOk.length) {
        const contains = notOk.filter(i => diets.some(d => hasAllergen(i, d.tag)));
        lines.push(`${contains.length ? `${listNames(contains)} no ${contains.length > 1 ? 'son' : 'es'} ${label}` : `No todos son ${label}`}, pero ${listNames(ok)} sí. Yo iría con ${ok.length > 1 ? 'uno de estos' : 'este'}:`);
        show = ok;
      } else {
        lines.push(`¡Sí! ${ok.length > 1 ? `Los ${ok.length} son` : `${ok[0].name} es`} ${label}:`);
        show = ok;
      }
    } else {
      show = ok;
      lines.push(ok.length ? `Estas son nuestras opciones ${labelPl}${maxPrice != null ? ` por menos de ${cur(maxPrice)}` : ''}:` : `No veo nada ${label}${maxPrice != null ? ` por menos de ${cur(maxPrice)}` : ''}. Pregúntale a tu mesero.`);
    }
    if (allergyish) {
      lines[lines.length - 1] = lines[lines.length - 1].replace(/:$/, '.');
      lines.push('Si tienes una alergia fuerte, avísale también a tu mesero para que la cocina tenga cuidado.');
    }
  } else if (kwLabel) {
    lines.push(matched.length ? `¡Sí! Tenemos ${matched.length} opci${matched.length > 1 ? 'ones' : 'ón'} ${kwLabel}${maxPrice != null ? ` por menos de ${cur(maxPrice)}` : ''}:` : `No hay opciones ${kwLabel} por menos de ${cur(maxPrice)}, lo siento.`);
  } else if (maxPrice != null || wantsCheap) {
    lines.push(matched.length ? (maxPrice != null ? `Esto es lo que hay por menos de ${cur(maxPrice)}:` : 'Nuestras opciones más económicas:') : `No hay nada por menos de ${cur(maxPrice)}, lo siento.`);
  } else if (wantsPopular) {
    const fav = all.filter(i => satisfies(i, 'popular'));
    show = fav.length ? fav : all.slice(0, 4);
    lines.push(fav.length ? 'Estos son los favoritos de nuestros clientes:' : 'Algunas buenas opciones para empezar:');
  } else {
    return result(`Puedo responderte sobre nuestros platos, precios, ingredientes, alérgenos y horario. Prueba con "¿qué es vegano?", "¿tienen pollo?" o "¿algo por menos de ${cur(12)}?"`);
  }
  return result(lines.join(' '), show);
}

// ---------- Claude ----------
let client = null;
function getClient() {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) return null;
  if (!client) {
    const Anthropic = require('@anthropic-ai/sdk').default || require('@anthropic-ai/sdk');
    client = new Anthropic();
  }
  return client;
}

const SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string', description: 'Respuesta corta y amable para el cliente (1 a 3 frases).' },
    item_ids: { type: 'array', items: { type: 'string' }, description: 'IDs de los platos que se muestran como tarjetas, el mejor primero. Vacío si no aplica.' },
  },
  required: ['reply', 'item_ids'],
  additionalProperties: false,
};

function systemPrompt(restaurant) {
  const s = restaurant.settings;
  const menu = flatItems(restaurant.menu).map(i => ({
    id: i.id, name: i.name, category: i.category, price: i.price, description: i.description,
    tags: i.tags, allergens: i.allergens,
  }));
  return [
    `Eres "${s.ai.assistantName}", el asistente de la carta del restaurante ${s.name}. Los clientes están en la mesa y escanearon un código QR con su celular.`,
    'Responde solo con la información de la carta y del restaurante que aparece abajo. Nunca inventes platos, precios, ingredientes ni datos de alérgenos.',
    'Etiquetas como "sin gluten" o "vegano" las pone el restaurante. La lista de alérgenos es lo que contiene el plato. Si falta información de alérgenos o no es segura, dilo, y ante cualquier pregunta sobre alergias recuérdale al cliente que le avise a su mesero.',
    'Recomienda platos concretos y pon sus ids en item_ids para que el cliente los vea. Respuestas cortas y cálidas. Responde en español, salvo que el cliente escriba en otro idioma.',
    s.ordering && s.ordering.enabled ? 'Los clientes pueden hacer el pedido desde la carta.' : 'Los clientes NO pueden pedir desde la carta: el pedido se le hace al mesero.',
    `Los precios están en ${s.currency}. En este momento el restaurante está ${isOpen(s.hours, s.timezone) ? 'abierto' : 'cerrado'}.`,
    `Horario:\n${hoursText(s.hours)}`,
    s.address ? `Dirección: ${s.address}` : '',
    s.phone ? `Teléfono: ${s.phone}` : '',
    s.ai.extraInstructions ? `Notas del dueño: ${s.ai.extraInstructions}` : '',
    `Carta (JSON):\n${JSON.stringify(menu)}`,
  ].filter(Boolean).join('\n\n');
}

async function claudeAnswer(question, history, restaurant) {
  const c = getClient();
  const msgs = [];
  for (const h of (history || []).slice(-8)) {
    if (h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim()) {
      msgs.push({ role: h.role, content: h.content.slice(0, 1000) });
    }
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  const merged = [];
  for (const m of msgs) {
    if (merged.length && merged[merged.length - 1].role === m.role) merged[merged.length - 1].content += `\n${m.content}`;
    else merged.push({ ...m });
  }
  if (merged.length && merged[merged.length - 1].role === 'user') merged.pop();
  merged.push({ role: 'user', content: String(question).slice(0, 1000) });

  const response = await c.beta.messages.create({
    model: process.env.CLAUDE_MODEL || 'claude-opus-5-5',
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: systemPrompt(restaurant),
    messages: merged,
    output_config: { effort: process.env.CLAUDE_EFFORT || 'low', format: { type: 'json_schema', schema: SCHEMA } },
  });
  if (response.stop_reason === 'refusal') throw new Error('refusal');
  const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const parsed = JSON.parse(text);
  const valid = new Set(flatItems(restaurant.menu).map(i => i.id));
  return { reply: String(parsed.reply || ''), item_ids: (parsed.item_ids || []).filter(id => valid.has(id)).slice(0, 6), engine: 'claude' };
}

async function answer(question, history, restaurant) {
  if (getClient()) {
    try { return await claudeAnswer(question, history, restaurant); }
    catch (e) { console.warn('[chat] Claude falló, uso las reglas:', e.message); }
  }
  return ruleAnswer(question, restaurant);
}

module.exports = { answer, ruleAnswer, flatItems, canonTag: t => canon(t, TAG_ALIASES) };
