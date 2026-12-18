# Project Context

> Автоматически обновляется workflow `.github/workflows/sync-context.yml` при каждом push в `main`.

## Структура файлов
```text
.agents/project.conf
.agents/skills/auto-task/SKILL.md
.agents/skills/dispatch/SKILL.md
.agents/skills/start-ticket/SKILL.md
.agents/workflows/auto-task.md
.dockerignore
.github/ISSUE_TEMPLATE/agent-task.md
.github/workflows/sync-context.yml
.gitignore
AGENTS.md
CLAUDE.md
Dockerfile
GEMINI.md
HANDOFF.md
README.md
SPEC.md
angular.json
docs/PROJECT_CONTEXT.md
docs/PROJECT_INIT_TEMPLATE.md
docs/TASKS_HISTORY.md
index.html
package-lock.json
package.json
proxy.conf.json
scripts/drive-relay.sh
server-nest/.gitignore
server-nest/.prettierrc
server-nest/check_schema.sql
server-nest/eslint.config.mjs
server-nest/nest-cli.json
server-nest/package-lock.json
server-nest/package.json
server-nest/prisma.config.ts
server-nest/prisma/schema.prisma
server-nest/prisma/seed.ts
server-nest/src/app.controller.spec.ts
server-nest/src/app.controller.ts
server-nest/src/app.module.ts
server-nest/src/app.service.ts
server-nest/src/main.ts
server-nest/src/modules/auth/auth.controller.ts
server-nest/src/modules/auth/auth.guard.ts
server-nest/src/modules/auth/auth.module.ts
server-nest/src/modules/auth/auth.service.spec.ts
server-nest/src/modules/auth/auth.service.ts
server-nest/src/modules/auth/dto/login.dto.ts
server-nest/src/modules/auth/dto/register.dto.ts
server-nest/src/modules/auth/user.decorator.ts
server-nest/src/modules/bookings/bookings.controller.ts
server-nest/src/modules/bookings/bookings.module.ts
server-nest/src/modules/bookings/bookings.service.ts
server-nest/src/modules/bookings/dto/create-booking.dto.ts
server-nest/src/modules/bootstrap/bootstrap.controller.ts
server-nest/src/modules/bootstrap/bootstrap.module.ts
server-nest/src/modules/bootstrap/bootstrap.service.ts
server-nest/src/modules/channels/channels.controller.ts
server-nest/src/modules/channels/channels.module.ts
server-nest/src/modules/channels/channels.service.ts
server-nest/src/modules/clients/clients.controller.ts
server-nest/src/modules/clients/clients.module.ts
server-nest/src/modules/clients/clients.service.ts
server-nest/src/modules/inventory/inventory.controller.ts
server-nest/src/modules/inventory/inventory.module.ts
server-nest/src/modules/inventory/inventory.service.ts
server-nest/src/modules/messages/messages.controller.ts
server-nest/src/modules/messages/messages.module.ts
server-nest/src/modules/messages/messages.service.ts
server-nest/src/modules/notifications/notifications.module.ts
server-nest/src/modules/notifications/notifications.service.ts
server-nest/src/modules/portfolio/portfolio.controller.ts
server-nest/src/modules/portfolio/portfolio.module.ts
server-nest/src/modules/portfolio/portfolio.service.ts
server-nest/src/modules/scraper/scraper.controller.ts
server-nest/src/modules/scraper/scraper.module.ts
server-nest/src/modules/scraper/scraper.service.ts
server-nest/src/modules/settings/settings.controller.ts
server-nest/src/modules/settings/settings.module.ts
server-nest/src/modules/settings/settings.service.ts
server-nest/src/modules/staff/staff.controller.ts
server-nest/src/modules/staff/staff.module.ts
server-nest/src/modules/staff/staff.service.ts
server-nest/src/modules/tenants/tenants.controller.ts
server-nest/src/modules/tenants/tenants.module.ts
server-nest/src/modules/tenants/tenants.service.ts
server-nest/src/modules/transactions/transactions.controller.ts
server-nest/src/modules/transactions/transactions.module.ts
server-nest/src/modules/transactions/transactions.service.ts
server-nest/src/shared/database-url.ts
server-nest/src/shared/prisma.service.ts
server-nest/src/shared/shared.module.ts
server-nest/src/shared/telegram.service.ts
server-nest/test/app.e2e-spec.ts
server-nest/test/jest-e2e.json
server-nest/tsconfig.build.json
server-nest/tsconfig.json
server-nest/verify_db.js
server-nest/verify_fix.ts
src/app/app.component.html
src/app/app.component.ts
src/app/app.routes.ts
src/app/channel-manager/channel-manager.component.html
src/app/channel-manager/channel-manager.component.ts
src/app/channel-simulator/channel-simulator.component.html
src/app/channel-simulator/channel-simulator.component.ts
src/app/clients/clients.component.html
src/app/clients/clients.component.ts
src/app/communications/communications.component.html
src/app/communications/communications.component.ts
src/app/dashboard/dashboard.component.html
src/app/dashboard/dashboard.component.ts
src/app/dashboard/home.component.html
src/app/dashboard/home.component.ts
src/app/db-simulator/db-simulator.component.html
src/app/db-simulator/db-simulator.component.ts
src/app/inventory/inventory.component.html
src/app/inventory/inventory.component.ts
src/app/login/login.component.html
src/app/login/login.component.ts
src/app/multi-calendar/multi-calendar.component.html
src/app/multi-calendar/multi-calendar.component.ts
src/app/pnl/pnl.component.html
src/app/pnl/pnl.component.ts
src/app/properties/properties.component.html
src/app/properties/properties.component.ts
src/app/settings/settings.component.html
src/app/settings/settings.component.ts
src/app/shared/api.service.ts
src/app/shared/auth-token.service.ts
src/app/shared/auth.interceptor.ts
src/app/shared/models.ts
src/app/shared/portfolio.service.ts
src/app/staff/staff.component.html
src/app/staff/staff.component.ts
src/environments/environment.prod.ts
src/environments/environment.ts
src/favicon.png
src/main.ts
src/styles.css
tailwind.config.js
tsconfig.json
```

## Последние 15 коммитов
- `f10aa9e` 2026-12-18 — feat(db): move Prisma from SQLite to PostgreSQL (Andrey Zavoznenko)
- `c64a3e7` 2026-12-15 — chore(docs): sync project context [skip ci] (github-actions[bot])
- `fa496cb` 2026-12-16 — chore(init): bootstrap Servel Standard constitution, queue bridge and context sync (Andrey Zavoznenko)
- `171ba73` 2026-02-15 — I have upgraded the scraper to act much more like a human to bypass blocks: (andreizav)
- `d8166ad` 2026-02-15 — I have updated the scraper to be much more robust. (andreizav)
- `0f960bd` 2026-02-15 — Updated the Dockerfile to install Chromium and its dependencies in the production environment. (andreizav)
- `9ce1391` 2026-02-15 — Creating ScraperService with Puppeteer logic (andreizav)
- `7b86a08` 2026-02-15 — Removed: The large "Upload Photos" banner. (andreizav)
- `ee31f44` 2026-02-15 — Import URL Tab: Accepts Airbnb/Booking URLs. (andreizav)
- `26e79e7` 2026-02-15 — fixed the url.parse deprecation warning by upgrading (andreizav)
- `8b83656` 2026-02-15 — feat: Introduce portfolio management service with CRUD operations for units and groups, and establish a new comprehensive Prisma schema. (andreizav)
- `b3752d8` 2026-02-15 — hanged the iCal synchronization to manual mode. (andreizav)
- `50320ef` 2026-02-14 — fix: update path-to-regexp exclude pattern syntax (andreizav)
- `872950b` 2026-02-14 — fix: add startup diagnostics for Railway debugging (andreizav)
- `0cc4387` 2026-02-14 — fix: use DATABASE_URL env var in Prisma service (andreizav)

## Актуальный `HANDOFF.md`
# ApartEl — Session Handoff State
Compact disk sync between **Antigravity IDE** and **Claude Code**. Keep under 40 lines.

## Completed (`main`)
- **Prisma SQLite → PostgreSQL:** `@prisma/adapter-pg` + `pg` (better-sqlite3 removed). `DATABASE_URL` required (no file fallback); `src/shared/database-url.ts` adds `schema=` from `SERVEL_DB_SCHEMA` so Prisma uses the project's own schema, not `public`. Email lookups case-insensitive in the DB (`mode: 'insensitive'`). Docker: no `/data`, `prisma db push` without `--accept-data-loss`. Local dev: `postgresql://…@localhost:5432/apartel` (see `.env.example`).
- Bootstrapped Servel Standard constitution, queue bridge, and context sync (GitHub: `andreizav/ApartEl`, Google Drive: `projects/apartel` / `1EffPj_tNxGUaF2SP_bUPWex_DmO_U4tS`).

## Verification
- Postgres migration: jest 8/8, build PASS; `prisma db push` into an isolated schema (role without `public` rights) → 14 tables in `apartel`, 0 in `public`; register / case-insensitive login / duplicate 409 against real Postgres.
- Bridges checked (`gh auth status`, Google Drive folder `projects/apartel` + `NEXT_TASK.md` verified), Zero-Seed `.gitignore` active.

## Next Atomic Step
- Run `next`, `/run-task`, or `/auto-task` to execute `T-001` or the first `ready` GitHub Issue.
