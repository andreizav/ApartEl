# ApartEl — Specification

Angular 21 (standalone, signals, zoneless, hash routes) + NestJS 11 + Prisma 7 on PostgreSQL. One container serves both.

## Rules
- **Zero-Seed, Action-First.** Nothing runs in the background without consent: calendars sync by themselves only when a period is chosen, Telegram and WhatsApp connect only when linked.
- Every record belongs to a `Tenant`; every query filters by `tenantId`. Roles: `owner`, `manager`, `staff` (own tasks, chat with the manager, supplies).
- Stays are whole days (`YYYY-MM-DD`, UTC midnight). Overlaps are checked under an advisory lock.
- Texts are always bilingual: `tr(lang, ru, en)` and `AppError(status, ru, en)` on the server, `t(ru, en)` in the interface.
- Keys and tokens are encrypted (AES-256-GCM) and never returned by the API. Files are opened by signed links.
- Requests to addresses given by people go through `safe-fetch` (no private networks).
- The schema changes only through `prisma/migrations`; `scripts/migrate.mjs` also adopts databases made with `db push`.

## Server (`server-nest/src/modules/`)
| Module | Purpose |
| :--- | :--- |
| `auth`, `team` | Sign-in, invitations, roles, sessions that end on password change |
| `workspace` | Settings, start data, notifications, today's summary, `GET /api/health`, events (`/api/events`, SSE) |
| `properties` | Buildings, units, photos, reading a public listing page |
| `bookings` | Stays; `applyEffects` keeps the cleaning task, income and commission in step with a stay |
| `channels` | iCal in and out, listing links, double-booking warnings |
| `tasks`, `inventory`, `finance` | Tasks with checklists and photos; stock moves that can create expenses; income, expenses, rates, export |
| `inbox` | Telegram bot, WhatsApp (QR and Cloud), chats with guests and the team |
| `imports` | `readers` (file → tables, text, pictures) → `board` (occupancy charts) → `columns` (known titles) → model for the rest → review → save → undo |
| `ai` | Providers in order with fallback, assistant with tools, reply drafts, receipts |

**Assistant.** Looks facts up with tools and proposes changes as cards; `decide` runs a card once. **Import.** A row is `new`, `update` (completes a known stay), `duplicate` or `error`; only ticked rows are saved.

## Interface (`src/app/`)
`core/` (API, store with live updates, formats, preferences), `ui/` (kit, icons), `pages/` (one lazy file per screen). Routes: `today`, `calendar`, `inbox`, `tasks`, `properties[/:id]`, `channels`, `guests`, `finance`, `inventory`, `team`, `imports[/:id]`, `assistant`, `settings`, `login`, `invite/:token`. `staff` sees `tasks`, `inbox`, `inventory`, `settings`.
