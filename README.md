# ApartEl

Runs short-term rentals from one place: calendar, guests, cleaning, supplies and money for any number of apartments. Russian and English, phone and desktop.

## What it does
- **Calendar.** All properties on one screen, bookings by dragging, protection against double bookings.
- **Airbnb, Booking.com, Vrbo.** Calendars are read and given out as iCal links, one property at a time or a whole list at once. Names and prices come from the reports these sites export (CSV, XLS).
- **Upload of old records.** Excel, Word, PDF, CSV, scans and photos, including hand-made occupancy charts. Accounting books too: cash journals, lists of properties and expense items, exchange rates, P&L, pivot tables; totals and balances are checked against the file. Everything is shown for review before saving, and an upload can be undone.
- **Messages.** Telegram and WhatsApp chats with guests and the team in one inbox, with translation and prepared replies.
- **Team.** Invitation by link, tasks with checklists and photos, automatic cleaning after check-out. Cleaners see only their own tasks.
- **Money and supplies.** Income, expenses, profit by property, current exchange rates, receipts read from a photo, low-stock list, Excel export. Reports: profit and loss with a plan, cleanings by people and days, cash balances.
- **AI.** Works with a local model out of the box; OpenAI, Claude, Gemini, OpenRouter, Groq, DeepSeek, Mistral or any compatible service can be added. The assistant changes data only after a person confirms.

## Start on this computer
Needs Node 24 and PostgreSQL.
```bash
npm ci && npm ci --prefix server-nest
cp server-nest/.env.example server-nest/.env   # set DATABASE_URL
npm run migrate --prefix server-nest
npm start                                      # http://localhost:3000
```
The first person to register becomes the owner of a new workspace.

## Checks
```bash
npm run verify            # types, lint, builds, unit and end-to-end tests, migrations
npm run verify -- --fast  # without the database
```
The end-to-end tests use their own database, `apartel_test`; set `TEST_DATABASE_URL` for another one.

## Production
```bash
docker build -t apartel .
docker run -p 4000:4000 -e DATABASE_URL=... -e JWT_SECRET=... apartel
```
The container updates the database schema on start and answers on `/api/health`. Uploaded files are kept in PostgreSQL, so backing up the database backs up everything. All settings are listed in [server-nest/.env.example](server-nest/.env.example).

## Limits worth knowing
- Airbnb and Booking.com give direct account access only to certified partners. ApartEl uses calendar links and exported reports, which any host has. Sites reread calendars on their own schedule, usually every few hours.
- Calendar links given to these sites and WhatsApp Cloud work only when the app has a public https address (`PUBLIC_URL`).
- WhatsApp by QR code uses an unofficial connection: WhatsApp may block a number that sends a lot of messages to strangers. The official way is WhatsApp Cloud.
