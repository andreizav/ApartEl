// Applies database migrations. Databases created earlier with `prisma db push`
// have the tables but no migration history, so their state is recorded first.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import pg from 'pg';

const raw = process.env.DATABASE_URL?.trim();
if (!raw) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const url = new URL(raw);
const schema = url.searchParams.get('schema') || process.env.SERVEL_DB_SCHEMA?.trim() || 'public';
url.searchParams.delete('schema');

const cli = createRequire(import.meta.url).resolve('prisma/build/index.js');
const prisma = (...args) => {
  const run = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' });
  if (run.status !== 0) process.exit(run.status ?? 1);
};

const client = new pg.Client({ connectionString: url.toString() });
await client.connect();
const { rows } = await client.query(
  'select table_name from information_schema.tables where table_schema = $1',
  [schema],
);
await client.end();

const tables = new Set(rows.map((r) => r.table_name));
if (tables.has('Tenant') && !tables.has('_prisma_migrations')) {
  console.log('Existing database without migration history: recording its current state');
  prisma('migrate', 'resolve', '--applied', '0_init');
  if (tables.has('ServiceRequest')) prisma('migrate', 'resolve', '--applied', '1_requests');
}
prisma('migrate', 'deploy');
