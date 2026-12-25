# ApartEl — Session Handoff State
Compact disk sync between **Antigravity IDE** and **Claude Code**. Keep under 40 lines.

## Completed (`main`)
- **Full-System Refactor & Cleanup:**
  - Removed 3 fake simulators (`db-simulator`, `channel-simulator`, `communications`), fake Google/Telegram demo auth, fake Supabase badge, fake WhatsApp QR modal, fake SaaS `maxUnits: 1` paywall modal, `esm.sh` importmap, demo `seed.ts`, and scratch SQL/JS scripts.
  - Dropped unused dependencies (`multer` from frontend, `@nestjs/schedule` & `node-fetch` from backend).
- **Working Auth & DB Hardening (`server-nest`):**
  - Single-source `JWT_SECRET` check **before** DB writes; atomic `$transaction` registration; `password` stripped from all responses; `GET /api/auth/me`, `PATCH /api/auth/password`, `GET /api/health`.
  - Global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`) + `AllExceptionsFilter` with `x-request-id`.
  - Fixed `BootstrapService` N+1 loop (`Promise.all`), removed `POST /api/bootstrap/reset` demo seeding (`Zero-Seed`).
  - Secured `ScraperController` (`AuthGuard` + HTTPS/DNS SSRF checks).
  - Notifications now read tenant `tgBotToken` from DB settings.
- **Unified Request System (`ServiceRequest`):**
  - Added Prisma `ServiceRequest` model + `/api/requests` CRUD (auto-links cleaning tasks to bookings; manual Telegram sync creates `inquiry` requests).
  - Added granular Portfolio group/unit endpoints, booking delete, client ID-based updates (phone editable), transaction edit/delete, and `ILS` currency support.
- **Minimalist UI/UX Redesign (`src/app/`):**
  - Consolidated 12 noisy tabs into 6 primary sidebar views + Settings; Light/Dark theme + RU/EN toggle; Toast notifications instead of `alert()`; deterministic initials avatars; `OnPush` + Signals + strict TS.

## Verification
- Backend: `server-nest` `npm run build` + `npm test` (4 suites, 12/12 PASS).
- Frontend: `npx tsc --noEmit` + `NG_CLI_ANALYTICS=false npm run build -- --configuration production` PASS.
- NUC: `JWT_SECRET` set in Servel project env, `servel-proj-apartel` redeployed and live-smoked.

## Next Atomic Step
- Manual visual QA in browser on `https://apartel.servel.local` (Light/Dark, RU/EN, register/login, create property/booking/request).
