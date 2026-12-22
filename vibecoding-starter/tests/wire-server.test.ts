import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { Client, Pool } from 'pg';
import { executeQuery } from '../src/lib/db';
import { sleep, startTestDatabase, type TestDatabase } from './helpers';

describe('PGlite wire server', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await startTestDatabase({ holdTimeoutMs: 300 });
  });

  afterAll(() => database.stop());

  test('concurrent clients each get their own results', async () => {
    const pool = new Pool({ connectionString: database.url, max: 8 });
    try {
      const results = await Promise.all(
        Array.from({ length: 8 }, async (_, client) => {
          for (let i = 0; i < 25; i++) {
            const { rows } = await pool.query('SELECT $1::int AS c, $2::int AS i, pg_sleep(0.001)', [client, i]);
            if (rows[0].c !== client || rows[0].i !== i) return `client ${client} got ${JSON.stringify(rows[0])}`;
          }
          return 'ok';
        })
      );
      expect(results).toEqual(Array(8).fill('ok'));
    } finally {
      await pool.end();
    }
  });

  test('a transaction commits or rolls back as a unit', async () => {
    const client = new Client({ connectionString: database.url });
    await client.connect();
    try {
      await client.query('BEGIN');
      await client.query(`INSERT INTO items (id, name) VALUES ('wire-tx', 'tx')`);
      await client.query('ROLLBACK');
      expect(await executeQuery(`SELECT 1 FROM items WHERE id = 'wire-tx'`)).toHaveLength(0);

      await client.query('BEGIN');
      await client.query(`INSERT INTO items (id, name) VALUES ('wire-tx', 'tx')`);
      await client.query('COMMIT');
      expect(await executeQuery(`SELECT 1 FROM items WHERE id = 'wire-tx'`)).toHaveLength(1);
    } finally {
      await client.end();
    }
  });

  test('a client that disconnects mid-transaction is rolled back and frees the session', async () => {
    const dying = new Client({ connectionString: database.url });
    dying.on('error', () => undefined);
    await dying.connect();
    await dying.query('BEGIN');
    await dying.query(`INSERT INTO items (id, name) VALUES ('wire-dead', 'dead')`);
    (dying as unknown as { connection: { stream: { destroy(): void } } }).connection.stream.destroy();

    const started = Date.now();
    const rows = await executeQuery(`SELECT 1 FROM items WHERE id = 'wire-dead'`);
    expect(rows).toHaveLength(0);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test('a connection that sits in a transaction while others wait is evicted', async () => {
    const hog = new Client({ connectionString: database.url });
    const hogErrors: Error[] = [];
    hog.on('error', (error) => hogErrors.push(error));
    await hog.connect();
    await hog.query('BEGIN');

    // Everyone else is blocked until the hog is evicted after holdTimeoutMs.
    const started = Date.now();
    const [row] = await executeQuery<{ ok: number }>('SELECT 1 AS ok');
    expect(row.ok).toBe(1);
    expect(Date.now() - started).toBeGreaterThanOrEqual(250);
    expect(Date.now() - started).toBeLessThan(2000);

    await sleep(50);
    expect(hogErrors.length).toBeGreaterThan(0);
    await hog.end().catch(() => undefined);
  });

  test('NOTIFY reaches listeners on other connections', async () => {
    const listener = new Client({ connectionString: database.url });
    await listener.connect();
    const received: string[] = [];
    listener.on('notification', (message) => received.push(message.payload ?? ''));
    try {
      await listener.query('LISTEN wire_test');
      await executeQuery(`SELECT pg_notify('wire_test', 'hello')`);
      await sleep(100);
      expect(received).toEqual(['hello']);
    } finally {
      await listener.end();
    }
  });

  test('Date parameters round-trip exactly regardless of host time zone', async () => {
    const now = new Date();
    const [row] = await executeQuery<{ d: Date }>('SELECT $1::timestamptz AS d', [now]);
    expect(row.d.getTime()).toBe(now.getTime());
  });
});
