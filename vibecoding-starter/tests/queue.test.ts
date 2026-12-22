import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { z } from 'zod';
import { executeQuery, withTransaction } from '../src/lib/db';
import { PostgresQueue } from '../src/lib/queue/postgres-queue';
import { Worker } from '../src/lib/queue/worker';
import type { Job, JobPayload } from '../src/lib/queue/types';
import { sleep, startTestDatabase, waitFor, type TestDatabase } from './helpers';

describe('PostgresQueue', () => {
  let database: TestDatabase;
  const queue = new PostgresQueue();

  beforeAll(async () => {
    database = await startTestDatabase();
  });

  afterAll(() => database.stop());

  beforeEach(() => executeQuery('DELETE FROM jobs'));

  test('enqueue, claim, complete', async () => {
    const job = await queue.enqueue('demo', { n: 1 });
    expect(job.status).toBe('pending');
    expect(job.payload).toEqual({ n: 1 });
    expect(Math.abs(job.runAt.getTime() - Date.now())).toBeLessThan(5000);

    const claimed = await queue.claimJob('w1');
    expect(claimed?.id).toBe(job.id);
    expect(claimed?.status).toBe('active');
    expect(claimed?.attempts).toBe(1);
    expect(claimed?.lockedBy).toBe('w1');
    expect(await queue.claimJob('w2')).toBeNull();

    await queue.completeJob(job.id);
    expect((await queue.getJob(job.id))?.status).toBe('completed');
    expect(await queue.countJobs()).toEqual({ pending: 0, active: 0, completed: 1, failed: 0 });
  });

  test('claims by priority, then by run_at, and skips jobs that are not due', async () => {
    await queue.enqueue('demo', { order: 'later' }, { runAt: new Date(Date.now() + 60_000) });
    const low = await queue.enqueue('demo', { order: 'low' }, { priority: 0 });
    const high = await queue.enqueue('demo', { order: 'high' }, { priority: 10 });

    expect((await queue.claimJob('w'))?.id).toBe(high.id);
    expect((await queue.claimJob('w'))?.id).toBe(low.id);
    expect(await queue.claimJob('w')).toBeNull();
  });

  test('failed attempts back off, then the job is marked failed and releases its key', async () => {
    const job = await queue.enqueue('demo', {}, { maxAttempts: 2, jobKey: 'k' });

    await queue.claimJob('w');
    await queue.failJob(job.id, 'boom');
    let current = (await queue.getJob(job.id))!;
    expect(current.status).toBe('pending');
    expect(current.lastError).toBe('boom');
    expect(current.runAt.getTime()).toBeGreaterThan(Date.now() + 1000); // 2^1 seconds
    expect(await queue.claimJob('w')).toBeNull(); // not due yet

    await executeQuery(`UPDATE jobs SET run_at = NOW() WHERE id = $1`, [job.id]);
    await queue.claimJob('w');
    await queue.failJob(job.id, 'boom again');
    current = (await queue.getJob(job.id))!;
    expect(current.status).toBe('failed');
    expect(current.attempts).toBe(2);
    expect(current.key).toBeNull();
  });

  test('jobKey deduplicates unfinished jobs and frees up once the job finishes', async () => {
    const first = await queue.enqueue('demo', { v: 1 }, { jobKey: 'welcome:1' });
    const duplicate = await queue.enqueue('demo', { v: 2 }, { jobKey: 'welcome:1' });
    expect(duplicate.id).toBe(first.id);
    expect(duplicate.payload).toEqual({ v: 1 });
    expect(await executeQuery('SELECT id FROM jobs')).toHaveLength(1);

    await queue.claimJob('w');
    await queue.completeJob(first.id);
    const next = await queue.enqueue('demo', { v: 3 }, { jobKey: 'welcome:1' });
    expect(next.id).not.toBe(first.id);
  });

  test('reclaims active jobs whose lock went stale', async () => {
    const job = await queue.enqueue('demo', {});
    await queue.claimJob('dead-worker');
    expect(await queue.claimJob('w')).toBeNull();

    await executeQuery(`UPDATE jobs SET locked_at = NOW() - INTERVAL '1 hour' WHERE id = $1`, [job.id]);
    const reclaimed = await queue.claimJob('w');
    expect(reclaimed?.id).toBe(job.id);
    expect(reclaimed?.attempts).toBe(2);
    expect(reclaimed?.lockedBy).toBe('w');
  });

  test('retryJob only applies to failed jobs and resets the attempt budget', async () => {
    const job = await queue.enqueue('demo', {}, { maxAttempts: 1 });
    expect(await queue.retryJob(job.id)).toBeNull();

    await queue.claimJob('w');
    await queue.failJob(job.id, 'boom');
    const retried = await queue.retryJob(job.id);
    expect(retried?.status).toBe('pending');
    expect(retried?.attempts).toBe(0);
    expect((await queue.claimJob('w'))?.id).toBe(job.id);
  });

  test('deleteJob reports whether anything was deleted', async () => {
    const job = await queue.enqueue('demo', {});
    expect(await queue.deleteJob(job.id)).toBe(true);
    expect(await queue.deleteJob(job.id)).toBe(false);
  });

  test('getJobs filters by status and queue', async () => {
    await queue.enqueue('demo', {}, { queue: 'emails' });
    const other = await queue.enqueue('demo', {}, { queue: 'reports' });
    await queue.claimJob('w');
    await queue.claimJob('w');
    await queue.completeJob(other.id);

    expect((await queue.getJobs({ queue: 'emails' })).map((job) => job.status)).toEqual(['active']);
    expect((await queue.getJobs({ status: 'completed' })).map((job) => job.id)).toEqual([other.id]);
    expect(await queue.getJobs({ status: 'failed' })).toEqual([]);
  });

  test('enqueue inside withTransaction commits, notifies, or rolls back with the transaction', async () => {
    const notified: string[] = [];
    const unsubscribe = await queue.subscribe(() => notified.push('notify'));
    try {
      await expect(
        withTransaction(async () => {
          await queue.enqueue('demo', { rolledBack: true });
          throw new Error('abort');
        })
      ).rejects.toThrow('abort');
      await sleep(100);
      expect(await executeQuery('SELECT id FROM jobs')).toHaveLength(0);
      expect(notified).toEqual([]);

      await withTransaction(async () => {
        await executeQuery(`INSERT INTO items (id, name) VALUES ('tx-item', 'tx')`);
        await queue.enqueue('demo', { itemId: 'tx-item' });
        await sleep(50);
        expect(notified).toEqual([]); // NOTIFY waits for COMMIT
      });
      await waitFor(() => notified.length === 1);
      expect(await executeQuery('SELECT id FROM jobs')).toHaveLength(1);
    } finally {
      await unsubscribe();
      await executeQuery(`DELETE FROM items WHERE id = 'tx-item'`);
    }
  });
});

describe('Worker', () => {
  let database: TestDatabase;
  const queue = new PostgresQueue();

  beforeAll(async () => {
    database = await startTestDatabase();
  });

  afterAll(() => database.stop());

  beforeEach(() => executeQuery('DELETE FROM jobs'));

  test('runs enqueued jobs promptly via NOTIFY and records success and failure', async () => {
    const seen: JobPayload[] = [];
    const worker = new Worker(
      queue,
      {
        record: async (payload) => { seen.push(payload); },
        explode: async () => { throw new Error('kaboom'); },
        validate: async (payload) => { z.object({ itemId: z.string(), count: z.number() }).parse(payload); },
      },
      { pollInterval: 60_000, concurrency: 2 } // a long poll interval: only NOTIFY can make this fast
    );
    await worker.start();
    try {
      const ok = await queue.enqueue('record', { hello: 'world' });
      const bad = await queue.enqueue('explode', {}, { maxAttempts: 1 });
      const unknown = await queue.enqueue('no-such-task', {}, { maxAttempts: 1 });
      const invalid = await queue.enqueue('validate', { count: 'many' }, { maxAttempts: 1 });

      await waitFor(async () => (await queue.countJobs()).pending === 0 && (await queue.countJobs()).active === 0, 3000);

      expect(seen).toEqual([{ hello: 'world' }]);
      expect((await queue.getJob(ok.id))?.status).toBe('completed');

      const failed = (await queue.getJob(bad.id))!;
      expect(failed.status).toBe('failed');
      expect(failed.lastError).toBe('kaboom');

      expect((await queue.getJob(unknown.id))?.lastError).toMatch(/No handler registered/);
      // Validation failures are readable on the dashboard instead of a JSON dump.
      expect((await queue.getJob(invalid.id))?.lastError).toMatch(/^Invalid payload: itemId: .*; count: .*/);
    } finally {
      await worker.stop();
    }
    expect(worker.isRunning()).toBe(false);
  });

  test('stop waits for running jobs', async () => {
    let finished = false;
    const worker = new Worker(queue, {
      slow: async () => { await sleep(300); finished = true; },
    }, { pollInterval: 50 });
    await worker.start();
    const job = await queue.enqueue('slow', {});
    await waitFor(async () => (await queue.getJob(job.id))?.status === 'active');

    await worker.stop();
    expect(finished).toBe(true);
    expect((await queue.getJob(job.id))?.status).toBe('completed');
  });

  test('passes the job record to the handler', async () => {
    let received: Job | undefined;
    const worker = new Worker(queue, { inspect: async (_payload, job) => { received = job; } }, { pollInterval: 50 });
    await worker.start();
    try {
      const job = await queue.enqueue('inspect', {}, { queue: 'q', priority: 3 });
      await waitFor(async () => (await queue.getJob(job.id))?.status === 'completed');
      expect(received?.id).toBe(job.id);
      expect(received?.queue).toBe('q');
      expect(received?.priority).toBe(3);
      expect(received?.attempts).toBe(1);
    } finally {
      await worker.stop();
    }
  });
});
