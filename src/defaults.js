// Ajustes con los que empieza cada restaurante nuevo. El dueño cambia todo esto en el panel.
const { newId } = require('./util');

function defaultHours() {
  const d = { open: '11:00', close: '22:00', closed: false };
  return {
    mon: { ...d }, tue: { ...d }, wed: { ...d }, thu: { ...d },
    fri: { open: '11:00', close: '23:00', closed: false },
    sat: { open: '11:00', close: '23:00', closed: false },
    sun: { open: '12:00', close: '21:00', closed: false },
  };
}

function defaultSettings(name) {
  return {
    name,
    tagline: 'Mira la carta o pregúntame lo que quieras.',
    currency: 'USD',
    locale: 'es-CO',
    timezone: 'America/Bogota',
    // Marca: lo que ve el cliente. accentColor vacío = se calcula a partir del color principal.
    brandColor: '#8b5cf6',
    accentColor: '',
    backgroundColor: '#0d0b14',
    fontStyle: 'moderna', // moderna | clasica | redondeada
    logoUrl: '', // URL https o imagen subida (data:image/...)
    showNameWithLogo: true,
    address: '',
    phone: '',
    publicUrl: '', // p. ej. https://menu.mirestaurante.com — se usa en los QR y en los enlaces de los mensajes
    hours: defaultHours(),
    // Pedidos desde la mesa: apagados por defecto. Así los clientes ven la carta y le preguntan
    // al asistente, pero el pedido se lo hacen al mesero.
    // whatsapp: número que recibe los pedidos (solo dígitos con indicativo, p. ej. 573001234567).
    // Si está, el cliente confirma el pedido y lo envía por WhatsApp con el detalle completo.
    ordering: { enabled: false, allowWhenClosed: false, askTableNumber: false, whatsapp: '' },
    welcomeOffer: {
      enabled: true,
      headline: 'Un regalo antes de pedir',
      title: 'Entrada gratis',
      description: 'Cuéntanos un poco de ti y tu primera entrada va por nuestra cuenta.',
      validDays: 14,
      askEmail: true,
      askBirthday: true,
    },
    loyalty: {
      enabled: true,
      pointsPerUnit: 1, // puntos por cada unidad de moneda gastada
      rewardThreshold: 200,
      rewardTitle: '$10 de descuento en tu próxima visita',
      rewardValidDays: 30,
    },
    birthday: { enabled: true, daysBefore: 7, rewardTitle: 'Postre gratis de cumpleaños', validDays: 14 },
    reminders: { enabled: true, daysBeforeExpiry: 7 },
    winback: { enabled: true, afterDays: 30 },
    referral: {
      enabled: true,
      friendRewardTitle: '15% de descuento en su primera visita',
      referrerRewardTitle: 'Bebida gratis',
      validDays: 30,
    },
    feedback: { enabled: true, googleReviewUrl: '', reviewPromptMinStars: 4 },
    ai: { assistantName: 'Asistente de la carta', extraInstructions: '' },
    templates: {
      welcome: '¡Hola {{first_name}}, bienvenido a {{restaurant}}! Tu regalo ({{reward}}) está listo. Muestra el código {{code}} a tu mesero. Válido por {{days_left}} días.',
      birthday: '¡Hola {{first_name}}, se acerca tu cumpleaños! En {{restaurant}} tenemos un regalo para ti: {{reward}}. Código {{code}}, válido por {{days_left}} días.',
      rewardReminder: '{{first_name}}, ¡todavía te debemos tu regalo: {{reward}}! Tu código {{code}} es válido por {{days_left}} días más. Te esperamos en {{restaurant}}.',
      winback: '¡Te extrañamos, {{first_name}}! Tienes {{points}} puntos en {{restaurant}}. Vuelve pronto. {{link}}',
      loyaltyReward: '¡Bien, {{first_name}}! Ganaste {{reward}} en {{restaurant}}. Código {{code}}, válido por {{days_left}} días.',
      referralThanks: '{{first_name}}, ¡tu amigo acaba de unirse a {{restaurant}}! Como agradecimiento: {{reward}}. Código {{code}}.',
    },
  };
}

function item(name, description, price, tags = [], allergens = []) {
  return { id: newId('itm'), name, description, price, tags, allergens, available: true };
}

// Carta de ejemplo para probar el bot de una vez. El dueño la edita o la borra.
function sampleMenu() {
  return {
    categories: [
      { id: newId('cat'), name: 'Entradas', items: [
        item('Trío de bruschettas', 'Tomate, albahaca, ricotta batida', 9, ['vegetariano', 'popular'], ['gluten', 'lácteos']),
        item('Alitas de pollo crujientes', 'Glaseado de miel y ají, hierbas frescas', 12, ['picante'], ['gluten', 'soya']),
        item('Ensalada caprese', 'Mozzarella fresca, tomate, albahaca', 11, ['vegetariano', 'sin gluten'], ['lácteos']),
      ] },
      { id: newId('cat'), name: 'Platos fuertes', items: [
        item('Pollo a la parrilla con limón', 'Marinado en hierbas, vegetales asados', 18, ['sin gluten', 'sin lácteos', 'popular'], []),
        item('Pollo a la parmesana', 'Apanado, mozzarella, salsa marinara', 20, [], ['gluten', 'lácteos', 'huevo']),
        item('Pollo Alfredo', 'Fettuccine en crema de parmesano', 19, [], ['gluten', 'lácteos', 'huevo']),
        item('Risotto de champiñones', 'Arroz arborio, parmesano, tomillo', 18, ['vegetariano', 'sin gluten'], ['lácteos']),
        item('Penne arrabbiata', 'Salsa de tomate picante, ajo, ají', 16, ['vegano', 'picante'], ['gluten']),
      ] },
      { id: newId('cat'), name: 'Postres', items: [
        item('Tiramisú', 'Bizcochos bañados en espresso', 9, ['popular'], ['gluten', 'lácteos', 'huevo']),
        item('Panna cotta', 'Vainilla y compota de frutos rojos', 8, ['sin gluten'], ['lácteos']),
        item('Trío de helados', 'Selección del chef', 7, ['sin gluten'], ['lácteos', 'nueces']),
      ] },
      { id: newId('cat'), name: 'Bebidas', items: [
        item('Limonada natural', 'Con hierbabuena y un toque de soda', 4, ['vegano', 'sin gluten', 'sin lácteos', 'sin nueces'], []),
        item('Espresso', 'Doble', 3, ['vegano', 'sin gluten', 'sin lácteos', 'sin nueces'], []),
      ] },
    ],
  };
}

module.exports = { defaultSettings, sampleMenu, defaultHours };
