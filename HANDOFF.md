# ApartEl — Session Handoff State
Compact disk sync between **Antigravity IDE** and **Claude Code**. Keep under 40 lines.

## Current Status: v2 (2026-12-26)
- **Server and interface rewritten** after comparing the first version (`39dc708`) with the refactoring (`c0a9872`). Structure and rules: `SPEC.md`; start, checks, limits: `README.md`.
- **Returned from the first version, now real instead of simulated:** WhatsApp, AI keys, iCal sync, exchange rates, Excel import, property page with photos and P&L, arrival message, stock linked to expenses, drag in the calendar.
- **New:** upload of Word, Excel, PDF, scans and photos with review and undo; occupancy charts (`imports/board.ts`); one inbox for guests and team (Telegram, WhatsApp); invitations and roles; tasks with checklists and photos; assistant whose changes are confirmed by a person; local model added automatically.
- **Accounting books (2026-12-26):** the owner's ten files (journals, hierarchies, rates, P&L, pivot in xlsx and PDF) set the requirements. New: `imports/books.ts`, `people.ts`, `finance/reports.service.ts`, page `finance/reports`, migration `4_ledger`. Rules: `SPEC.md`, "Books".
- **Database:** `scripts/migrate.mjs` upgrades databases made with `prisma db push` on the first start.

## Verification
- `npm run verify` PASS: types, lint, builds, 79 unit and 33 end-to-end tests, migrations match the schema.
- Container (`docker build`) started with a copy of the older database under a role limited to its own schema: upgraded, records kept, `/api/health` OK.
- Interface driven through a headless browser with the local model: Word table, photo of a table, receipt, assistant question and task card.
- All ten real files went through upload, review, save and undo on a local database: P&L 28 of 28 amounts, both cash balances and the cleaning total match. The files are not in the repository.
- **Not checked with real accounts:** Telegram bot, WhatsApp (QR and Cloud), live Airbnb and Booking calendars, cloud AI keys. They are covered by tests with stand-in servers only.

## Known Risks
- Airbnb and Booking have no open API: calendars by iCal, names and prices from their reports.
- iCal links given out and WhatsApp Cloud need a public https address: only the Railway copy has one, the NUC is reachable only at home.
- Railway and the NUC have separate databases that are not synchronized. Connect a Telegram bot or WhatsApp number to one of them only.
- WhatsApp by QR is unofficial: a number may be blocked for mass messages.
- On the NUC the local model runs on the Mac: `LOCAL_AI_URL` and `LOCAL_AI_KEY` are set in the project environment; it answers only while the Mac is on.

## Next Atomic Step
0. The owner loads the ten files (order: hierarchy, items, rates, `Summary`, cash journals, the rest) and says which units are `BH9_1–3` and `L8_1–3`: the old and new names cannot be matched by rules.
1. Online copy since 2026-12-26: `https://apartel-production.up.railway.app` (Railway project `ApartEl`: app and Postgres), started empty by the owner's choice. The first person to register becomes the owner, then sign-up closes (`ALLOW_REGISTRATION=false`). Update it with `scripts/deploy.sh`; a push changes nothing there. Health check and region (Europe) are set in the Railway service itself, `railway.json` is not read. The local model is out of reach from Railway: AI needs a cloud key.
   v2 runs on the NUC since 2026-12-26 (`https://apartel.servel.local`, health OK, records kept). Way back: image `servel-proj-apartel:before-v2` together with the newest `/srv/backups/apartel-before-v2-*.dump`.
2. Connect a real Telegram bot and one real Airbnb or Booking calendar, then check both directions.
3. The 132 old pull requests by bots were closed on 2026-12-26; their branches are still on GitHub.
