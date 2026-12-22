import { connect } from 'node:net';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { closePool } from '../src/lib/db';
import { migrate, type MigrationDatabase, type Querier } from '../src/lib/migrate';
import { startWireServer } from './pglite-wire-server';

export const host = process.env.PGLITE_HOST || '127.0.0.1';
export const port = Number(process.env.PGLITE_PORT || 5440);
export const localDatabaseUrl = `postgresql://postgres@${host}:${port}/postgres`;

export function isPortOpen(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

/** Adapt a PGlite instance (or one of its transactions) to the migration runner. */
function pgliteQuerier(db: Pick<PGlite | Transaction, 'query' | 'exec'>): Querier {
  return {
    async query(sql, params = []) {
      if (params.length > 0) return (await db.query(sql, params)).rows as never[];
      const results = await db.exec(sql); // several statements; rows of the last one
      return (results.at(-1)?.rows ?? []) as never[];
    },
  };
}

export function pgliteDatabase(db: PGlite): MigrationDatabase {
  return {
    ...pgliteQuerier(db),
    transaction: (fn) => db.transaction((tx) => fn(pgliteQuerier(tx))),
  };
}

/**
 * Open the PGlite data directory, apply pending migrations, and serve it over the
 * Postgres wire protocol to any number of clients. Only one process may own the
 * data directory at a time. Returns a function that stops the server.
 */
export async function startLocalDatabase(): Promise<() => Promise<void>> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The PGlite socket server is development-only');
  }
  if (await isPortOpen()) {
    throw new Error(
      `${host}:${port} is already in use. Stop the process using it or set PGLITE_PORT to a free port.`
    );
  }

  const db = await PGlite.create(process.env.PGLITE_DATA_DIR || './dev.db');
  try {
    // Production servers run in UTC. Left alone, PGlite approximates the host zone
    // (IST becomes Etc/GMT-5) and anything that is not TIMESTAMPTZ drifts.
    await db.exec(`SET TIME ZONE 'UTC'`);
    for (const name of await migrate(pgliteDatabase(db))) {
      console.log(`Applied migration ${name}`);
    }
  } catch (error) {
    await db.close();
    throw error;
  }

  // Not @electric-sql/pglite-socket: see pglite-wire-server.ts for why.
  const server = await startWireServer({ db, host, port });

  return async () => {
    await server.close();
    await db.close();
  };
}

/**
 * Run a script against DATABASE_URL. When that is the local PGlite socket (the
 * default) and nothing is serving it yet, start it for the duration of the script.
 */
export async function withDatabase(run: () => Promise<void>): Promise<void> {
  process.env.DATABASE_URL ||= localDatabaseUrl;

  let stop: (() => Promise<void>) | undefined;
  if (process.env.DATABASE_URL === localDatabaseUrl && !(await isPortOpen())) {
    stop = await startLocalDatabase();
  }

  try {
    await run();
  } finally {
    await closePool();
    await stop?.();
  }
}
