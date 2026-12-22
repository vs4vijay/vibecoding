import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, type PoolClient, type QueryResultRow } from 'pg';

const DEFAULT_DATABASE_URL = 'postgresql://postgres@127.0.0.1:5440/postgres';

declare global {
  var postgresPool: Pool | undefined;
}

/** Holds the connection of the enclosing withTransaction() call, if any. */
const transactionContext = new AsyncLocalStorage<PoolClient>();

export function getDatabaseUrl(): string {
  return process.env.DATABASE_URL || DEFAULT_DATABASE_URL;
}

export function getPool(): Pool {
  if (!global.postgresPool) {
    global.postgresPool = new Pool({
      connectionString: getDatabaseUrl(),
      max: Number(process.env.DATABASE_POOL_SIZE || 5),
      // Fail fast when the database is unreachable instead of hanging every request.
      connectionTimeoutMillis: Number(process.env.DATABASE_CONNECT_TIMEOUT_MS || 10_000),
    });
    // Idle connections drop when the database restarts; without a listener that crashes the process.
    global.postgresPool.on('error', (error) => {
      console.error('Idle database connection error:', error.message);
    });
  }

  return global.postgresPool;
}

/** Close every connection. The next getPool() call opens a fresh pool (a new DATABASE_URL is honored). */
export async function closePool(): Promise<void> {
  const pool = global.postgresPool;
  global.postgresPool = undefined;
  await pool?.end();
}

/**
 * Dates travel as ISO-8601 UTC strings. `pg` would otherwise serialize them in the
 * host's local time zone, which a plain TIMESTAMP column silently misreads.
 */
function normalizeParams(params: unknown[]): unknown[] {
  return params.map((param) => (param instanceof Date ? param.toISOString() : param));
}

/**
 * Execute parameterized SQL through the Postgres wire protocol in every environment.
 * Inside withTransaction() the query runs on the transaction's connection.
 */
export async function executeQuery<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  const client = transactionContext.getStore() ?? getPool();
  const result = await client.query(sql, normalizeParams(params));
  return result.rows as T[];
}

/**
 * Run `fn` in one transaction. Every executeQuery() call made while it runs, including
 * calls inside functions it awaits such as queue.enqueue(), shares the connection and
 * commits or rolls back together. Nested calls join the enclosing transaction.
 *
 * Do not await another database connection from inside `fn` (for example an HTTP
 * request to this same app): it deadlocks on the single-session local database and
 * exhausts the pool in production.
 */
export async function withTransaction<T>(fn: () => Promise<T>): Promise<T> {
  if (transactionContext.getStore()) return fn();

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await transactionContext.run(client, fn);
    await client.query('COMMIT');
    client.release();
    return result;
  } catch (error) {
    // A connection that cannot roll back may be stuck mid-transaction: discard it.
    await client.query('ROLLBACK').then(
      () => client.release(),
      (rollbackError: Error) => client.release(rollbackError)
    );
    throw error;
  }
}
