# ApartEl — Session Handoff State
Compact disk sync between **Antigravity IDE** and **Claude Code**. Keep under 40 lines.

## Current Status: v2 (2026-12-26)
- **Server and interface rewritten** after comparing the first version (`39dc708`) with the refactoring (`c0a9872`). Structure and rules: `SPEC.md`; start, checks, limits: `README.md`.
- **Returned from the first version, now real instead of simulated:** WhatsApp, AI keys, iCal sync, exchange rates, Excel import, property page with photos and P&L, arrival message, stock linked to expenses, drag in the calendar.
- **New:** upload of Word, Excel, PDF, scans and photos with review and undo; occupancy charts (`imports/board.ts`); one inbox for guests and team (Telegram, WhatsApp); invitations and roles; tasks with checklists and photos; assistant whose changes are confirmed by a person; local model added automatically.
- **Database:** `scripts/migrate.mjs` upgrades databases made with `prisma db push` on the first start.

## Verification
- `npm run verify` PASS: types, lint, builds, 69 unit and 27 end-to-end tests, migrations match the schema.
- Container (`docker build`) started with a copy of the older database under a role limited to its own schema: upgraded, records kept, `/api/health` OK.
- Interface driven through a headless browser with the local model: Word table, photo of a table, receipt, assistant question and task card.
- **Not checked with real accounts:** Telegram bot, WhatsApp (QR and Cloud), live Airbnb and Booking calendars, cloud AI keys. They are covered by tests with stand-in servers only.

## Known Risks
- Airbnb and Booking have no open API: calendars by iCal, names and prices from their reports.
- iCal links given out and WhatsApp Cloud need a public https address; the NUC is reachable only at home.
- WhatsApp by QR is unofficial: a number may be blocked for mass messages.
- On the NUC the local model runs on the Mac: `LOCAL_AI_URL` and `LOCAL_AI_KEY` have to be set in the project environment.

## Next Atomic Step
1. Deploy v2 to the NUC (approved by the owner 2026-12-26; not done yet, it needs the Servel admin sign-in). Backup: `/srv/backups/apartel-before-v2-20261226.dump`, previous image: `servel-proj-apartel:before-v2`. Set `LOCAL_AI_URL` and `LOCAL_AI_KEY` first.
2. Connect a real Telegram bot and one real Airbnb or Booking calendar, then check both directions.
3. The 132 old pull requests by bots were closed on 2026-12-26; their branches are still on GitHub.
