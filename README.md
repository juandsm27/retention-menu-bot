# Retention Menu Bot

A QR-code menu for any restaurant that turns one scan into a returning guest. The owner sets everything up in an admin panel: menu, prices, hours, offers, rewards and message texts. No code changes per restaurant.

## What the guest gets (follows the flow in the video)

1. **Scan the table QR** → the menu loads.
2. **Welcome offer** before the menu ("Would you like a free appetizer?").
3. **Sign-up**: name, phone, email, birthday, and consent to texts.
4. **Unique reward code** (e.g. `MJ-7K2Q`) valid for N days.
5. **Menu assistant**: guests ask "Is the chicken gluten-free?" and get an answer plus tappable dishes to add to the order.
6. **Order from the table** → it shows up in the staff Orders screen.
7. **Rate the visit** → everyone is offered your Google review link; low ratings also go privately to the manager.
8. **Bring a friend**: share link; the friend and the guest both get a reward.
9. **My rewards**: points, progress bar, active codes.

## What runs automatically

- **Birthday gift + message** N days before the birthday (once a year).
- **"We still owe you that appetizer"** reminder N days before a reward expires.
- **"We miss you"** after N days without a visit.
- **Loyalty points** when staff mark an order paid; a reward is issued at the threshold.

## What the owner/staff use (`/admin`)

Dashboard · Orders (new → preparing → served → paid) · Redeem a code · Menu editor (with CSV import and a "test the assistant" box) · Offers & settings (hours, every offer, every message text) · Messages · Guests (points, gifts, CSV export) · Feedback · QR codes (per table).

## Run it

```bash
npm install
npm start            # http://localhost:3000  → first visit opens the setup screen
npm test             # API + automation tests
```

Node 22 or newer. Settings go in `.env` (see `.env.example`); all are optional.

### Menu assistant
- **Free, default**: built-in answer engine. Handles dishes, dietary tags, allergens, prices, hours, address, rewards.
- **Claude** (any phrasing, any language): set `ANTHROPIC_API_KEY`. Uses `claude-opus-5-5` at low effort by default (change with `CLAUDE_MODEL` / `CLAUDE_EFFORT`), with the API's automatic refusal fallback turned on. If the API fails, the built-in engine answers instead.

### Guest messages
- **`manual` (default, free)**: messages wait in the Messages tab; staff tap **WhatsApp** or **SMS** to send from their own phone.
- **`twilio-sms`** / **`twilio-whatsapp`**: sent automatically through Twilio (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`). Note: WhatsApp requires approved message templates for messages sent outside a 24-hour conversation window, which reminders usually are.
- **`console`**: prints to the log (testing).

### More than one restaurant
The first restaurant is created freely at `/setup`. To add more on the same server, set `SETUP_KEY` and enter it on the setup screen. Each restaurant has its own login, menu, guests and link `/r/<name>`.

### Hosting
Any Node host (Render, Railway, Fly.io, a VPS). Keep `DATA_FILE` on a persistent disk and back it up. Set `PUBLIC_URL` to your domain before printing QR codes. The JSON database is fine for a few restaurants; move to Postgres before scaling up.

## Files
- `src/server.js` — web server and all API routes
- `src/chat.js` — menu assistant (built-in engine + Claude)
- `src/retention.js` — rewards, points, birthday / reminder / win-back automations
- `src/messaging.js` — manual / Twilio SMS / Twilio WhatsApp
- `src/defaults.js` — default settings and the sample menu
- `public/` — guest menu (`menu.*`) and owner panel (`admin.*`)

## Browser demo
`node demo/build.js` builds `demo/dist/demo.html`: the same app running entirely in the browser (sample restaurant, data kept in that browser). Used for the shareable test link.
