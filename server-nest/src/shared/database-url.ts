/**
 * PostgreSQL connection settings from the environment.
 *
 * `DATABASE_URL` is required (no built-in fallback, so a misconfigured host fails loudly).
 * Under Servel the URL carries `options=-csearch_path=<schema>` and `SERVEL_DB_SCHEMA`
 * names the project's own schema; Prisma needs that schema explicitly (`?schema=`),
 * otherwise it would use `public`, which a project role may not touch.
 */
export interface DatabaseSettings {
  /** Connection string with `schema=` set when a schema is known. */
  url: string;
  /** Schema the tables live in; `undefined` means Prisma's default (`public`). */
  schema: string | undefined;
}

const SCHEMA_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;

export function databaseSettings(
  env: NodeJS.ProcessEnv = process.env,
): DatabaseSettings {
  const raw = env.DATABASE_URL?.trim();
  if (!raw) {
    throw new Error(
      'DATABASE_URL is not set: point it at PostgreSQL (see server-nest/.env.example)',
    );
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('DATABASE_URL is not a valid URL');
  }
  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
    throw new Error('DATABASE_URL must be a postgresql:// URL');
  }

  const schema =
    url.searchParams.get('schema')?.trim() ||
    env.SERVEL_DB_SCHEMA?.trim() ||
    undefined;
  if (schema !== undefined && !SCHEMA_NAME.test(schema)) {
    throw new Error('The database schema name is not valid');
  }
  if (schema !== undefined) url.searchParams.set('schema', schema);
  return { url: url.toString(), schema };
}
