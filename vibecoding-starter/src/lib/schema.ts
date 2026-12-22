/**
 * The database schema, as an ordered list of migrations: the single source of truth.
 *
 * `migrate()` runs each migration exactly once per database, in order, inside a
 * transaction, and records its name in `schema_migrations`. A migration that may
 * have run anywhere (a teammate's dev.db, production) is frozen: to change the
 * schema, append a new migration with the ALTER statements. Mirror the resulting
 * tables in `prisma/schema.prisma` (documentation only).
 */
export interface Migration {
  /** Unique, sortable, never reused. Convention: zero-padded number + short description. */
  name: string;
  /** One or more SQL statements. No parameters; runs in a transaction. */
  sql: string;
}

export const migrations: Migration[] = [
  {
    name: '0001_items_and_jobs',
    sql: `
      CREATE TABLE items (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE jobs (
        id TEXT PRIMARY KEY,
        task_identifier TEXT NOT NULL,
        payload JSONB DEFAULT '{}'::JSONB NOT NULL,
        status TEXT DEFAULT 'pending' NOT NULL,
        priority INTEGER DEFAULT 0 NOT NULL,
        run_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        attempts INTEGER DEFAULT 0 NOT NULL,
        max_attempts INTEGER DEFAULT 25 NOT NULL,
        last_error TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        locked_at TIMESTAMPTZ,
        locked_by TEXT,
        completed_at TIMESTAMPTZ,
        key TEXT UNIQUE,
        queue TEXT
      );

      -- Workers claim the highest-priority due job.
      CREATE INDEX jobs_claim_idx ON jobs (priority DESC, run_at) WHERE status = 'pending';
      -- Workers reclaim jobs whose lock went stale.
      CREATE INDEX jobs_active_locked_at_idx ON jobs (locked_at) WHERE status = 'active';
      -- The dashboard lists newest first.
      CREATE INDEX jobs_created_at_idx ON jobs (created_at DESC);
    `,
  },
];
