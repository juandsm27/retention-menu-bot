# Retention Menu Bot

A QR-code menu for any restaurant that turns one scan into a returning guest. The whole app (guest page, admin panel, messages, assistant) is in Spanish. The owner sets everything up in an admin panel: menu, prices, hours, offers, rewards and message texts. No code changes per restaurant.

## Versions

| Version | What it is | Code | Demo |
|---|---|---|---|
| v3 (current, `main`) | v2 + guests complete the order and send it to the restaurant's WhatsApp; client and owner views on separate links | branch `v3` | Client: https://juandsm27.github.io/retention-menu-bot/ · Owner: https://juandsm27.github.io/retention-menu-bot/admin/ · Both side by side: https://juandsm27.github.io/retention-menu-bot/demo/ |
| v2 (2026-12-08) | Spanish, ordering off by default, logo and colors | branch `v2` | https://juandsm27.github.io/retention-menu-bot/v2/ |
| v1 (2026-12-03) | First build, in English | branch `v1` | https://juandsm27.github.io/retention-menu-bot/v1/ |

## Live demo and deploy

- **Demo (no server needed):** the client menu is at https://juandsm27.github.io/retention-menu-bot/ (send this one to guests), the owner panel at https://juandsm27.github.io/retention-menu-bot/admin/ (owner login `bella-casa` / `demo1234`), and both side by side at …/demo/. They share the same sample data in the visitor's browser: an order placed in the client tab shows up in the owner tab. `node demo/build.js` writes `demo/dist/guest.html`, `admin.html` and `demo.html`; copy them to `docs/index.html`, `docs/admin/index.html` and `docs/demo/index.html`.
- **Full app on Render:** [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/juandsm27/retention-menu-bot) — uses `render.yaml` (Node 22, 1 GB disk for the database, starter plan). After deploy, set `PUBLIC_URL` to the app address and open `/setup`.

## What the guest gets (follows the flow in the video)

1. **Scan the table QR** → the menu loads.
2. **Welcome offer** before the menu ("Would you like a free appetizer?").
3. **Sign-up**: name, phone, email, birthday, and consent to texts.
4. **Unique reward code** (e.g. `MJ-7K2Q`) valid for N days.
5. **Menu assistant**: guests ask "Is the chicken gluten-free?" and get an answer plus the matching dishes.
6. **Order from the table** (off by default) → when the owner turns it on under Ofertas y ajustes → Pedidos desde la mesa, guests add dishes with +, review the order (name and a note; asking for the table number is an optional setting, off by default) and confirm it. It shows up in the staff Orders screen. If the owner also fills in **WhatsApp que recibe los pedidos**, the last step is a green "Enviar pedido por WhatsApp" button that opens WhatsApp with the full order already written (order number, guest name, each dish with quantity and price, note, total). When ordering is off, the menu is view-and-ask only and shows "Para pedir, llama a tu mesero".
7. **Rate the visit** → everyone is offered your Google review link; low ratings also go privately to the manager.
8. **Bring a friend**: share link; the friend and the guest both get a reward.
9. **My rewards**: points, progress bar, active codes.

## Logo and colors

`/admin` → Ofertas y ajustes → **Logo y colores**: upload a logo (resized in the browser to 480 px and stored with the settings) or paste an https link, pick a ready palette or set the main, accent and background colors, and choose the font style (moderna, clásica, redondeada). A live phone preview shows the result; the guest page switches to light or dark text based on the background. Logic lives in `public/theme.js`.

## Your own menu

A new restaurant starts with an **empty menu** (the setup screen offers the sample menu only as an option). Build it in `/admin` → **Carta**:
- **+ Agregar categoría / + Agregar plato**: name, description, price, tags (sin gluten, vegano…), allergens, photo, available.
- **Importar desde una hoja de cálculo**: paste rows from Excel or Google Sheets (`categoría,nombre,descripción,precio,etiquetas,alérgenos`).
- **Vaciar carta** removes everything, e.g. the sample menu. Tap **Guardar carta** to save.

## What runs automatically

- **Birthday gift + message** N days before the birthday (once a year).
- **"We still owe you that appetizer"** reminder N days before a reward expires.
- **"We miss you"** after N days without a visit.
- **Loyalty points** when staff tap "Registrar visita" on a guest (Clientes tab, or `POST /api/admin/customers/:id/visit`), or when an order is marked paid; a reward is issued at the threshold.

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
