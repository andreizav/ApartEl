# ApartEl — Specification

## Overview
- **Repository:** `andreizav/ApartEl` (`main`)
- **Stack:** Angular 21 (Standalone, Signals, OnPush, Zoneless) + NestJS 11 + Prisma 7 (PostgreSQL)
- **Constraints:** `Zero-Seed`, `Action-First`, strict DTO validation, minimalist Light/Dark + RU/EN UI.

## Core Modules (`server-nest/src/modules/`)
- `auth`: Single-source JWT (`JWT_SECRET` required in prod, checked before DB writes), atomic `$transaction` registration, password stripping, `GET /api/auth/me`, `PATCH /api/auth/password`, `POST /api/auth/logout`.
- `bootstrap`: Parallel `Promise.all` workspace snapshot (`GET /api/bootstrap`) with zero N+1 loops and `POST /api/bootstrap/clear` (explicit wipe preserving active user). No demo seeding.
- `requests`: Unified `ServiceRequest` entity (`inquiry | cleaning | maintenance | checkin | other`; `open | in_progress | resolved | archived`; `low | normal | high | urgent`). Auto-links `booking.assignedCleanerId` for cleaning tasks; auto-creates `inquiry` requests on manual Telegram sync.
- `portfolio`: Granular CRUD for groups/units (`/groups`, `/units`) + bulk `PUT /api/portfolio`. Deleting a unit preserves transactions and requests (`unitId: null`).
- `bookings`: Overlap-checked CRUD (`GET/POST/PATCH/DELETE /api/bookings`) scoped strictly to tenant.
- `clients`: ID-based guest CRM (`PATCH/DELETE /api/clients/:id`, `POST /api/clients/:id/read`) allowing phone edits.
- `staff`: Password-stripped team CRUD preventing self-deletion.
- `transactions`: Full P&L CRUD (`PATCH/DELETE /api/transactions/:id`), categories/subcategories, and `sync-unit-income/:unitId` using tenant `defaultCurrency`.
- `channels`, `inventory`, `settings`, `messages`, `notifications`, `scraper` (`AuthGuard` + SSRF protection rejecting private/loopback IPs and non-HTTPS URLs).

## Frontend Routes (`src/app/app.routes.ts`)
1. `/` — Minimalist Login & Registration (`guestGuard`, live DB health dot)
2. `/dashboard` — Overview (KPIs, Today arrivals/departures, Open requests, Zero-Seed onboarding)
3. `/dashboard/calendar` — Multi-Calendar (create/edit/delete booking + auto cleaning request option)
4. `/dashboard/properties` — Unified Units + Channels & iCal + Inventory
5. `/dashboard/requests` — Unified Requests Queue + Guests & Messaging CRM
6. `/dashboard/staff` — Team directory + persisted assigned `ServiceRequest` tasks
7. `/dashboard/pnl` — Finance / P&L (`USD | EUR | ILS | UAH`, edit/delete, Excel export)
8. `/dashboard/settings` — Workspace name/currency, Telegram bot, password change, clear data
