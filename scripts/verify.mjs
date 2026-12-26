// Every check of the project, side by side: node scripts/verify.mjs [--fast]
// End-to-end tests need PostgreSQL: TEST_DATABASE_URL, or a local server where the test database can be created.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const server = join(root, 'server-nest');
const fast = process.argv.includes('--fast');
const database = process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgrespassword@localhost:5432/apartel_test';

function run(name, command, cwd = root, env = {}) {
  const started = Date.now();
  return new Promise((done) => {
    const child = spawn(command, { cwd, shell: true, env: { ...process.env, NG_CLI_ANALYTICS: 'false', ...env } });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => {
      console.log(`${code ? 'FAIL' : 'PASS'}  ${name}  ${((Date.now() - started) / 1000).toFixed(1)} s`);
      if (code) console.log(out.trim().split('\n').slice(-60).join('\n'));
      done(!code);
    });
  });
}

/** The end-to-end tests clear their tables, so they only ever get a database made for tests. */
async function prepareDatabase() {
  const url = new URL(database);
  const name = url.pathname.slice(1);
  if (!/test/.test(name)) throw new Error('The name of the test database must contain "test"');
  const { default: pg } = await import(createRequire(join(server, 'package.json')).resolve('pg'));
  const admin = new URL(database);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  const { rowCount } = await client.query('select 1 from pg_database where datname = $1', [name]);
  if (!rowCount) await client.query(`create database "${name.replaceAll('"', '')}"`);
  await client.end();
}

if (!(await run('prisma client', 'npx prisma generate', server))) process.exit(1);
const checks = [
  run('interface: types', 'npm run typecheck'),
  run('interface: build', 'npx ng build'),
  run('server: types', 'npm run typecheck', server),
  run('server: lint', 'npm run lint', server),
  run('server: unit tests', 'npm test', server),
];
if (!fast) {
  checks.push(
    prepareDatabase()
      .then(() => run('database: migrations', 'node scripts/migrate.mjs', server, { DATABASE_URL: database }))
      .then((ok) => ok && run('database: matches the schema', 'npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code', server, { DATABASE_URL: database }))
      .then((ok) => ok && run('server: end-to-end tests', 'npm run test:e2e', server, { DATABASE_URL: database }))
      .catch((error) => {
        console.log(`FAIL  database: ${error.message || error.code}`);
        return false;
      }),
  );
}
const results = await Promise.all(checks);
process.exit(results.every(Boolean) ? 0 : 1);
