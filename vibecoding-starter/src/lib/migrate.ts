import { executeQuery, withTransaction } from './db';
import { migrations } from './schema';

/** Arbitrary constant; every process migrating the same database serializes on it. */
const MIGRATION_LOCK_ID = 7_201_001;

type Row = Record<string, unknown>;

export interface Querier {
  /** Run SQL and return its rows. Without params the SQL may contain several statements. */
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

/** What migrate() needs from a database. The default is the app's pool; scripts can pass PGlite directly. */
export interface MigrationDatabase extends Querier {
  transaction<T>(fn: (tx: Querier) => Promise<T>): Promise<T>;
}

const poolDatabase: MigrationDatabase = {
  query: executeQuery,
  transaction: (fn) => withTransaction(() => fn({ query: executeQuery })),
};

/**
 * Apply every migration from `src/lib/schema.ts` that the database has not run yet.
 * Safe to call on every start: it is a no-op once the database is current, and
 * concurrent callers (several replicas booting at once) take turns.
 * Returns the names of the migrations it applied.
 */
export async function migrate(database: MigrationDatabase = poolDatabase): Promise<string[]> {
  await database.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  return database.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID]);

    const appliedRows = await tx.query<{ name: string }>('SELECT name FROM schema_migrations');
    const applied = new Set(appliedRows.map((row) => row.name));

    if (applied.size === 0 && (await hasOtherTables(tx))) {
      throw new Error(
        'The database has tables but no migration history, so it was created by an older ' +
          'schema or another tool. Locally: stop the dev stack, run `rm -rf dev.db`, and start ' +
          'again. Elsewhere: insert the names of the migrations that already match the database ' +
          'into schema_migrations by hand.'
      );
    }

    const ran: string[] = [];
    for (const migration of migrations) {
      if (applied.has(migration.name)) continue;
      await tx.query(migration.sql);
      await tx.query('INSERT INTO schema_migrations (name) VALUES ($1)', [migration.name]);
      ran.push(migration.name);
    }
    return ran;
  });
}

async function hasOtherTables(tx: Querier): Promise<boolean> {
  const [row] = await tx.query<{ count: number }>(`
    SELECT COUNT(*)::int AS count FROM information_schema.tables
    WHERE table_schema = current_schema() AND table_name <> 'schema_migrations'
  `);
  return row.count > 0;
}
