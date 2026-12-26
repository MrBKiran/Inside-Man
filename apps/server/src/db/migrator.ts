import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { inTransaction, type Db, type Tx } from './pool.js';

const DIRECTORY = new URL('../../migrations/', import.meta.url);
/** Any constant works; it stops two processes migrating at once. */
const LOCK_KEY = 7_411_001;

interface Migration {
  readonly name: string;
  readonly sql: string;
  readonly checksum: string;
}

async function readMigrations(): Promise<Migration[]> {
  const names = (await readdir(DIRECTORY)).filter((name) => name.endsWith('.sql')).sort();
  return Promise.all(
    names.map(async (name) => {
      const sql = (await readFile(new URL(name, DIRECTORY), 'utf8')).replaceAll('\r\n', '\n');
      return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') };
    }),
  );
}

/** Compares the files with what the database has applied, and returns the ones still to run. */
async function pending(tx: Tx): Promise<Migration[]> {
  const { rows } = await tx.query<{ name: string; checksum: string }>(
    'SELECT name, checksum FROM schema_migrations',
  );
  const applied = new Map(rows.map((row) => [row.name, row.checksum]));
  return (await readMigrations()).filter((migration) => {
    const checksum = applied.get(migration.name);
    if (checksum === undefined) return true;
    if (checksum !== migration.checksum) {
      throw new Error(`Migration ${migration.name} changed after it was applied. Add a new file instead.`);
    }
    return false;
  });
}

/** Applies every new migration in one transaction and returns their names. */
export async function migrate(db: Db): Promise<string[]> {
  return inTransaction(db, async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
    await tx.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const migrations = await pending(tx);
    for (const { name, sql, checksum } of migrations) {
      await tx.query(sql);
      await tx.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, checksum]);
    }
    return migrations.map((migration) => migration.name);
  });
}

export async function assertSchemaCurrent(db: Db): Promise<void> {
  const tx = await db.connect();
  try {
    const { rows } = await tx.query<{ exists: boolean }>(
      "SELECT to_regclass('schema_migrations') IS NOT NULL AS exists",
    );
    if (!rows[0]?.exists || (await pending(tx)).length > 0) {
      throw new Error('The database schema is out of date. Run: npm run db:migrate');
    }
  } finally {
    tx.release();
  }
}
