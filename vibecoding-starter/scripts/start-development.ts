#!/usr/bin/env bun

import { spawn, type ChildProcess, type StdioOptions } from 'node:child_process';
import { host, isPortOpen, localDatabaseUrl, port } from './local-database';

const children: ChildProcess[] = [];
let shuttingDown = false;

type StartOptions = {
  env?: NodeJS.ProcessEnv;
  stdio?: StdioOptions;
  detached?: boolean;
};

function start(label: string, command: string, args: string[], options: StartOptions = {}) {
  const child = spawn(command, args, {
    stdio: options.stdio ?? ['inherit', 'pipe', 'pipe'],
    env: options.env ?? process.env,
    detached: options.detached ?? false,
  });
  child.stdout?.on('data', (data) => process.stdout.write(`[${label}] ${data}`));
  child.stderr?.on('data', (data) => process.stderr.write(`[${label}] ${data}`));
  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      console.error(`[${label}] exited (${signal || code})`);
      void shutdown(code ?? 1);
    }
  });
  children.push(child);
  return child;
}

async function waitForPort(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPortOpen()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`PGlite socket did not become ready on ${host}:${port}`);
}

function stop(group: ChildProcess[]) {
  for (const child of group) child.kill('SIGTERM');
  return Promise.all(group.map((child) => {
    if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
    return new Promise<void>((resolve) => child.once('exit', () => resolve()));
  }));
}

async function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  setTimeout(() => {
    for (const child of children) if (!child.killed) child.kill('SIGKILL');
    process.exit(exitCode);
  }, 5_000).unref();
  // Stop the database last so the worker can finish and record its in-flight jobs.
  const [database, ...clients] = children;
  await stop(clients);
  await stop([database]);
  process.exit(exitCode);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
process.on('SIGHUP', () => void shutdown()); // terminal closed

if (await isPortOpen()) {
  console.error(`[DEV] ${host}:${port} is already in use. Stop the process using it or set PGLITE_PORT to a free port.`);
  process.exit(1);
}

console.log('[DEV] Starting the local PGlite owner...');
// Detached so a terminal Ctrl-C reaches the database only through shutdown(), after its
// clients. Its stdin is a pipe from this process: if we die, it closes and the database
// stops itself instead of lingering on the port.
start('DB', 'bun', ['run', 'scripts/start-database.ts'], {
  env: { ...process.env, NODE_ENV: 'development', PGLITE_STOP_ON_STDIN_CLOSE: '1' },
  stdio: ['pipe', 'pipe', 'pipe'],
  detached: true,
});
await waitForPort();

const appEnv = { ...process.env, DATABASE_URL: localDatabaseUrl };
console.log(`[DEV] Database ready; starting web and worker against ${localDatabaseUrl}`);
start('NEXT', 'bun', ['next', 'dev'], { env: appEnv });
start('WORKER', 'bun', ['run', 'src/workers/main.ts'], { env: appEnv });
