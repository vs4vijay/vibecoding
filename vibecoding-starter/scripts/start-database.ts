#!/usr/bin/env bun

import { localDatabaseUrl, startLocalDatabase } from './local-database';

const stop = await startLocalDatabase();
console.log(`PGlite socket ready at ${localDatabaseUrl}`);

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  await stop();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Under `bun run dev` the parent holds our stdin pipe. If it dies without a chance
// to stop us, the pipe closes and we stop ourselves instead of lingering on the port.
if (process.env.PGLITE_STOP_ON_STDIN_CLOSE) {
  process.stdin.on('end', () => void shutdown());
  process.stdin.on('close', () => void shutdown());
  process.stdin.resume();
}
