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
