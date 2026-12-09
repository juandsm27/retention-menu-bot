// Outgoing guest messages (birthday, reminders, win-back...).
// MESSAGING_PROVIDER:
//   manual          (default) messages wait in the admin "Messages" tab; staff tap
//                   "Send on WhatsApp" / "Send SMS" which opens their own phone app. Free, no accounts.
//   twilio-sms      sends SMS through Twilio (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM)
//   twilio-whatsapp sends WhatsApp through Twilio (same vars; TWILIO_FROM is your WhatsApp sender number)
//   console         prints to the server log and marks as sent (for testing)
const store = require('./db');
const { newId } = require('./util');

function provider() { return (process.env.MESSAGING_PROVIDER || 'manual').toLowerCase(); }

async function twilioSend(to, body, whatsapp) {
  const sid = process.env.TWILIO_ACCOUNT_SID, token = process.env.TWILIO_AUTH_TOKEN, from = process.env.TWILIO_FROM;
  if (!sid || !token || !from) throw new Error('Twilio is not configured (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM)');
  const params = new URLSearchParams({
    To: whatsapp ? `whatsapp:${to}` : to,
    From: whatsapp && !from.startsWith('whatsapp:') ? `whatsapp:${from}` : from,
    Body: body,
  });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Twilio error ${res.status}`);
  return data.sid;
}

async function deliver(msg) {
  const p = provider();
  if (p === 'manual') return msg; // stays pending until staff sends it
  try {
    if (p === 'console') console.log(`[message → ${msg.to}] ${msg.body}`);
    else if (p === 'twilio-sms') msg.providerId = await twilioSend(msg.to, msg.body, false);
    else if (p === 'twilio-whatsapp') msg.providerId = await twilioSend(msg.to, msg.body, true);
    else throw new Error(`Unknown MESSAGING_PROVIDER "${p}"`);
    msg.status = 'sent';
    msg.sentAt = new Date().toISOString();
    msg.error = null;
  } catch (e) {
    msg.status = 'failed';
    msg.error = e.message;
  }
  store.save();
  return msg;
}

// Queue a message for a customer. Skips guests who did not agree to messages or have no phone.
async function queue({ restaurant, customer, kind, body }) {
  if (!customer || !customer.phone || !customer.optIn) return null;
  const db = store.get();
  const msg = {
    id: newId('msg'), restaurantId: restaurant.id, customerId: customer.id, kind,
    to: customer.phone, body, status: 'pending', createdAt: new Date().toISOString(), sentAt: null, error: null,
  };
  db.messages.push(msg);
  store.save();
  return deliver(msg);
}

module.exports = { queue, deliver, provider };
