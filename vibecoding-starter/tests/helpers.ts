import { PGlite } from '@electric-sql/pglite';
import { pgliteDatabase } from '../scripts/local-database';
import { startWireServer } from '../scripts/pglite-wire-server';
import { closePool } from '../src/lib/db';
import { migrate } from '../src/lib/migrate';

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface TestDatabase {
  db: PGlite;
  url: string;
  stop: () => Promise<void>;
}

/**
 * An in-memory PGlite behind the same wire server `bun run dev` uses, on a free port.
 * Points DATABASE_URL (and therefore executeQuery and the queue) at it.
 */
export async function startTestDatabase(options: { holdTimeoutMs?: number; migrate?: boolean } = {}): Promise<TestDatabase> {
  const db = await PGlite.create();
  await db.exec(`SET TIME ZONE 'UTC'`);
  if (options.migrate ?? true) await migrate(pgliteDatabase(db));

  const server = await startWireServer({
    db,
    host: '127.0.0.1',
    port: 0,
    holdTimeoutMs: options.holdTimeoutMs,
    log: () => undefined,
  });
  const url = `postgresql://postgres@127.0.0.1:${server.port}/postgres`;

  await closePool();
  process.env.DATABASE_URL = url;

  return {
    db,
    url,
    stop: async () => {
      await closePool();
      await server.close();
      await db.close();
    },
  };
}

/** Poll until `condition` is true or `timeoutMs` passes. */
export async function waitFor(condition: () => Promise<boolean> | boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await sleep(25);
  }
  throw new Error(`Condition not met within ${timeoutMs}ms`);
}
