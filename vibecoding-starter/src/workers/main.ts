import { closePool } from '@/lib/db';
import { queue, Worker } from '@/lib/queue';
import { tasks } from './tasks';

const worker = new Worker(queue, tasks, {
  concurrency: Number(process.env.WORKER_CONCURRENCY) || undefined,
  pollInterval: Number(process.env.WORKER_POLL_INTERVAL_MS) || undefined,
  shutdownTimeout: Number(process.env.WORKER_SHUTDOWN_TIMEOUT_MS) || undefined,
});

async function shutdown() {
  await worker.stop();
  await closePool();
  process.exit(0);
}

// A second signal falls through to the default handler and exits immediately.
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());

await worker.start();
