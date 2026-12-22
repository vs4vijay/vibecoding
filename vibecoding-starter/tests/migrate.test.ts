import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { pgliteDatabase } from '../scripts/local-database';
import { executeQuery } from '../src/lib/db';
import { migrate } from '../src/lib/migrate';
import { migrations } from '../src/lib/schema';
import { startTestDatabase, type TestDatabase } from './helpers';

describe('migrate', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await startTestDatabase({ migrate: false });
  });

  afterAll(() => database.stop());

  test('applies every migration once, through the pool, and is then a no-op', async () => {
    expect(await migrate()).toEqual(migrations.map((migration) => migration.name));
    expect(await migrate()).toEqual([]);

    const rows = await executeQuery<{ name: string }>('SELECT name FROM schema_migrations ORDER BY name');
    expect(rows.map((row) => row.name)).toEqual(migrations.map((migration) => migration.name));
  });

  test('migration names are unique', () => {
    expect(new Set(migrations.map((migration) => migration.name)).size).toBe(migrations.length);
  });

  test('every timestamp column is TIMESTAMPTZ', async () => {
    // A plain TIMESTAMP drops the offset on the way in and gains the host zone on the
    // way out, which once delayed every job by 30 minutes on an IST machine.
    const rows = await executeQuery<{ table_name: string; column_name: string; data_type: string }>(`
      SELECT table_name, column_name, data_type FROM information_schema.columns
      WHERE table_schema = current_schema() AND data_type LIKE 'timestamp%'
    `);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(`${row.table_name}.${row.column_name}: ${row.data_type}`).toEndWith('timestamp with time zone');
    }
  });

  test('refuses a database with tables but no migration history', async () => {
    const legacy = await PGlite.create();
    try {
      await legacy.exec('CREATE TABLE items (id TEXT PRIMARY KEY, created_at TIMESTAMP)');
      await expect(migrate(pgliteDatabase(legacy))).rejects.toThrow(/rm -rf dev\.db/);
    } finally {
      await legacy.close();
    }
  });

  test('works directly on a PGlite instance (how dev:db applies it before serving)', async () => {
    const fresh = await PGlite.create();
    try {
      expect(await migrate(pgliteDatabase(fresh))).toEqual(migrations.map((migration) => migration.name));
      expect(await migrate(pgliteDatabase(fresh))).toEqual([]);
    } finally {
      await fresh.close();
    }
  });
});
