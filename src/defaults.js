// Default settings every new restaurant starts with. Owners change all of this in the admin panel.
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
    tagline: 'Browse, order, or just ask me anything.',
    currency: 'USD',
    locale: 'en-US',
    timezone: 'America/New_York',
    brandColor: '#8b5cf6',
    logoUrl: '',
    address: '',
    phone: '',
    publicUrl: '', // e.g. https://menu.myrestaurant.com — used in links inside text messages
    hours: defaultHours(),
    ordering: { enabled: true, allowWhenClosed: false, askTableNumber: true },
    welcomeOffer: {
      enabled: true,
      headline: 'A gift before you order',
      title: 'Free appetizer',
      description: 'Tell us a little about you and your first appetizer is on us.',
      validDays: 14,
      askEmail: true,
      askBirthday: true,
    },
    loyalty: {
      enabled: true,
      pointsPerUnit: 1, // points per 1 unit of currency spent
      rewardThreshold: 200,
      rewardTitle: '$10 off your next visit',
      rewardValidDays: 30,
    },
    birthday: { enabled: true, daysBefore: 7, rewardTitle: 'Free birthday dessert', validDays: 14 },
    reminders: { enabled: true, daysBeforeExpiry: 7 },
    winback: { enabled: true, afterDays: 30 },
    referral: {
      enabled: true,
      friendRewardTitle: '15% off your first visit',
      referrerRewardTitle: 'Free drink',
      validDays: 30,
    },
    feedback: { enabled: true, googleReviewUrl: '', reviewPromptMinStars: 4 },
    ai: { assistantName: 'Menu assistant', extraInstructions: '' },
    templates: {
      welcome: 'Hi {{first_name}}, welcome to {{restaurant}}! Your {{reward}} is ready. Show code {{code}} to your server. Valid {{days_left}} days.',
      birthday: 'Hi {{first_name}}, your birthday is coming up! {{restaurant}} has a gift waiting for you: {{reward}}. Code {{code}}, valid {{days_left}} days.',
      rewardReminder: '{{first_name}}, we still owe you that {{reward}}! Your code {{code}} is valid for another {{days_left}} days. See you soon at {{restaurant}}.',
      winback: 'We miss you, {{first_name}}! You have {{points}} points at {{restaurant}}. Come back soon. {{link}}',
      loyaltyReward: 'Nice, {{first_name}}! You earned {{reward}} at {{restaurant}}. Code {{code}}, valid {{days_left}} days.',
      referralThanks: '{{first_name}}, your friend just joined {{restaurant}}! Here is a thank-you: {{reward}}. Code {{code}}.',
    },
  };
}

function item(name, description, price, tags = [], allergens = []) {
  return { id: newId('itm'), name, description, price, tags, allergens, available: true };
}

// A small sample menu so a new restaurant can try the bot right away. Owners replace it.
function sampleMenu() {
  return {
    categories: [
      { id: newId('cat'), name: 'Starters', items: [
        item('Bruschetta Trio', 'Tomato, basil, whipped ricotta', 9, ['vegetarian', 'popular'], ['gluten', 'dairy']),
        item('Crispy Chicken Wings', 'Honey chili glaze, fresh herbs', 12, ['spicy'], ['gluten', 'soy']),
        item('Caprese Salad', 'Fresh mozzarella, heirloom tomato, basil', 11, ['vegetarian', 'gluten-free'], ['dairy']),
      ] },
      { id: newId('cat'), name: 'Mains', items: [
        item('Grilled Lemon Chicken', 'Herb-marinated, roasted veg', 18, ['gluten-free', 'dairy-free', 'popular'], []),
        item('Chicken Parmigiana', 'Breaded, mozzarella, marinara', 20, [], ['gluten', 'dairy', 'eggs']),
        item('Chicken Alfredo', 'Fettuccine, parmesan cream', 19, [], ['gluten', 'dairy', 'eggs']),
        item('Mushroom Risotto', 'Arborio, parmesan, thyme', 18, ['vegetarian', 'gluten-free'], ['dairy']),
        item('Penne Arrabbiata', 'Spicy tomato, garlic, chili', 16, ['vegan', 'spicy'], ['gluten']),
      ] },
      { id: newId('cat'), name: 'Desserts', items: [
        item('Tiramisu', 'Espresso-soaked ladyfingers', 9, ['popular'], ['gluten', 'dairy', 'eggs']),
        item('Panna Cotta', 'Vanilla bean, berry compote', 8, ['gluten-free'], ['dairy']),
        item('Gelato Trio', "Chef's selection of three", 7, ['gluten-free'], ['dairy', 'nuts']),
      ] },
      { id: newId('cat'), name: 'Drinks', items: [
        item('Fresh Lemonade', 'Mint, a little sparkle', 4, ['vegan', 'gluten-free', 'dairy-free', 'nut-free'], []),
        item('Espresso', 'Double shot', 3, ['vegan', 'gluten-free', 'dairy-free', 'nut-free'], []),
      ] },
    ],
  };
}

module.exports = { defaultSettings, sampleMenu, defaultHours };
