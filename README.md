# ApartEl

Minimalist Property & Request Management System (PMS) built with **Angular 21** (Standalone, Zoneless, Signals, `OnPush`), **TailwindCSS**, **NestJS 11**, and **PostgreSQL** via **Prisma 7**.

## Features
- **Overview:** Revenue, occupancy, today's arrivals/departures, and open requests at a glance.
- **Multi-Calendar:** Create, edit, and delete bookings with optional automatic checkout cleaning task creation.
- **Properties (Unified):** Portfolio groups & units, manual iCal/OTA channel sync (`Action-First`), and inventory stock stepper.
- **Requests & Guests:** Unified PostgreSQL-backed `ServiceRequest` queue (`inquiry`, `cleaning`, `maintenance`, `checkin`, `other`) paired with Guest CRM & Telegram/direct messaging.
- **Team:** Staff directory with real persisted assigned tasks linked to `ServiceRequest`.
- **Finance (P&L):** Multi-currency (`USD`, `EUR`, `ILS`, `UAH`) income/expense tracking with edit/delete, unit income sync, and Excel export.
- **Settings:** Workspace profile, default currency, Telegram bot notifications & manual sync, password change, light/dark theme, and RU/EN language toggle.

## Quick Start (Local)
```bash
npm install
cd server-nest && npm install && cd ..
cp .env.example .env
# Configure DATABASE_URL (PostgreSQL) and JWT_SECRET
cd server-nest && npx prisma generate && npx prisma db push && cd ..
npm start
```

- Frontend dev server: `http://localhost:3000`
- Backend API: `http://localhost:4000` (health check: `GET /api/health`)
- Production build: `npm run build:prod`
- Backend unit tests: `cd server-nest && npm test`

## Environment Variables
| Variable | Required | Description |
| :--- | :---: | :--- |
| `DATABASE_URL` | Yes | PostgreSQL connection URL |
| `JWT_SECRET` | Yes (prod) | Random secret for JWT signing (`openssl rand -hex 32`) |
| `PORT` | No | Server port (default `4000`) |
| `SERVEL_DB_SCHEMA` | No | Optional PostgreSQL schema isolation (used by Servel) |
| `CORS_ORIGIN` | No | Comma-separated allowed CORS origins |
