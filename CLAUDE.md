# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm install` — install dependencies (Node 22+ required).
- `npm start` — run the server on http://localhost:3000 (uses `.env` if present via `--env-file-if-exists`).
- `npm run dev` — same as start but with `--watch` (auto-restart on file changes).
- `npm test` — run `node --test test/*.test.js` (single test file `test/api.test.js`).
- `node demo/build.js` — builds the self-contained browser demo into `demo/dist/` (guest + owner views, sample restaurant, in-memory data). Used for the shareable test link.

Settings go in `.env` (see `.env.example`); everything is optional. Key vars: `PORT`, `DATA_FILE` (JSON database path, keep on a persistent disk), `PUBLIC_URL` (used in QR codes and message links), `SETUP_KEY` (required to add a 2nd+ restaurant), `ANTHROPIC_API_KEY` (enables the Claude menu assistant; otherwise the built-in rules engine answers), `CLAUDE_MODEL`, `CLAUDE_EFFORT`, `MESSAGING_PROVIDER` (manual/twilio-sms/twilio-whatsapp/console), `TWILIO_*`, `AUTOMATION_INTERVAL_MIN`, `NODE_ENV`.

## Architecture (big picture)

The app is an Express server (`src/server.js`) serving a JSON-file database plus a guest menu and an owner/admin panel, all in Spanish.

- `src/server.js` — web server + all API routes. Guest surface: `GET /api/r/:slug` (menu/settings), `POST /api/r/:slug/signup`, `POST /api/r/:slug/chat`, `POST /api/r/:slug/orders`, `POST /api/r/:slug/feedback`, `GET /api/r/:slug/me`. Admin surface: `/api/setup`, `/api/admin/login|logout|password|me|settings|menu|menu/import|stats|orders|customers|rewards|feedback|messages|automations/run|chat-test|qr.png`. Auth is cookie-based (`rmb_admin`) using signed tokens; guest identity uses a signed `x-customer-token`. The server auto-runs birthday/reward-expiry/win-back automations on a timer.
- `src/db.js` — tiny JSON-file store (`data/db.json` by default, gitignored). Debounced writes (`save()` batches within 150 ms). `load()`/`get()`/`save()`/`saveNow()`/`DATA_FILE`. Easy to swap for SQLite/Postgres later since every read/write goes through this one object.
- `src/util.js` — shared helpers: `newId`, `rewardCode` (e.g. `MJ-7K2Q`), `hashPassword`/`verifyPassword` (scrypt), `sign`/`unsign` (HMAC JWT-like tokens), `render` (mustache-lite `{{var}}`), `localNow`/`isOpen`/`hoursText` (timezone-aware open hours with late-night spillover), `normalizePhone`, `money`.
- `src/chat.js` — menu assistant. With `ANTHROPIC_API_KEY` it calls Claude (`claude-opus-5-5`, JSON-schema output, `server-side-fallback-2026-07-01` beta) and falls back to a built-in rules engine on failure. Without the key, the rules engine answers diet/allergen/price/hours/rewards questions directly. Exports `answer`, `ruleAnswer`, `flatItems`, `canonTag`.
- `src/retention.js` — rewards, points, and automations: `issueReward`, `notify`, `activeRewards`, `awardPoints`, `runAutomations` (idempotent via `automationLog` dedupe keys; runs every `AUTOMATION_INTERVAL_MIN`).
- `src/messaging.js` — guest messages: `manual` (default, queued in the Messages tab for staff to send from their phone), `twilio-sms`, `twilio-whatsapp`, `console` (logs + marks sent). `queue()` skips guests without phone/opt-in.
- `src/defaults.js` — `defaultSettings(name)` and the sample menu (`sampleMenu()`).
- `public/` — frontend: guest menu (`menu.html`, `menu.js`) and owner panel (`admin.html`, `admin.js`), shared `style.css`, plus `admin.css` and `theme.js` (logo/colors/font live preview).

## Important repo notes

- `data/`, `node_modules/`, and `.env` are gitignored (see `.gitignore`). `data/db.json` is created on first run.
- No Cursor/Copilot/Codex/Gemini rule files exist in the repo.
- Deploy target is Render via `render.yaml` (Node 22, starter plan, 1 GB persistent disk mounted at `/var/data`, `DATA_FILE=/var/data/db.json`). Set `PUBLIC_URL` after deploy and open `/setup`. There's also a "Deploy to Render" button in `README.md`.
- Versions live on branches: `main` = v3 (current), `v2`, `v1`; see `README.md` for demo URLs per version.
- Tests use a temp `DATA_FILE`, `MESSAGING_PROVIDER=manual`, and no `ANTHROPIC_API_KEY` so they exercise the rules engine. Run a single test file with `node --test test/api.test.js`.

## Reminder for this session

The user wants all changes pushed directly to GitHub (remote `origin` = `https://github.com/juandsm27/retention-menu-bot.git`, branch `main`), not left local-only. When work is done here, commit on `main` and push to `origin/main`.
