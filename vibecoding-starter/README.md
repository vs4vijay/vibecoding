# Postgres-for-Everything Full-Stack Starter

A Next.js full-stack starter built on one idea: **use Postgres for everything**. No Redis, no RabbitMQ, no Docker for local development.

## Philosophy

- **One database for everything**: application data and the background job queue both live in Postgres.
- **One query path**: all code talks to the database through `executeQuery()` and the standard `pg` client, in every environment.
- **Zero-setup local development**: [PGlite](https://github.com/electric-sql/pglite) runs Postgres in a local Bun process and serves it over the Postgres wire protocol. Production uses a normal PostgreSQL server. The application code cannot tell the difference.
- **Schema as versioned raw SQL**: migrations live in one TypeScript file and are applied by a 60-line runner. No ORM migrations.
- **Swappable queue**: the app and the worker depend only on the `IQueue` interface.

## Tech Stack

- **Bun**: package manager, script/worker runtime, test runner
- **Next.js 16** (App Router), **React 19**, **TypeScript**, **Tailwind CSS 4**
- **PostgreSQL** in production, **PGlite** locally
- **Raw SQL via `pg`**, validated at the edges with **Zod**
- **Job queue** on `FOR UPDATE SKIP LOCKED` + `LISTEN/NOTIFY`
- **Prisma** for schema documentation and Prisma Studio only (never for queries)

## Quick Start

Requires [Bun](https://bun.sh) 1.0+.

```bash
bun install
bun run dev        # PGlite socket + Next.js + worker
```

Open http://localhost:7070. Migrations run automatically on first start. To add sample data, run `bun run db:seed` (it works whether or not the dev stack is running).

Create an item and watch the worker process it on the [job dashboard](http://localhost:7070/jobs):

```bash
curl -X POST http://localhost:7070/api/items \
  -H "Content-Type: application/json" \
  -d '{"name": "My Item", "description": "This triggers a background job"}'
```

## How Local Development Works

`bun run dev` manages three processes:

| Process  | What it does                                                                        |
| -------- | ----------------------------------------------------------------------------------- |
| `DB`     | The only process that opens `./dev.db`; migrates it, then serves PGlite on `127.0.0.1:5440` |
| `NEXT`   | The web app on port `7070`                                                          |
| `WORKER` | The background job worker                                                           |

The web app and the worker both receive `DATABASE_URL=postgresql://postgres@127.0.0.1:5440/postgres`. On shutdown the worker finishes its in-flight jobs before the database stops. If the supervisor is killed outright, the database process notices (its stdin pipe closes) and stops itself, so nothing lingers on the port.

To run the pieces separately:

```bash
bun run dev:db
DATABASE_URL=postgresql://postgres@127.0.0.1:5440/postgres bun run dev:app
DATABASE_URL=postgresql://postgres@127.0.0.1:5440/postgres bun run dev:worker
```

If port `5440` is taken, set `PGLITE_PORT` to a free port (and use the same port in `DATABASE_URL` for separately launched processes).

### The one thing PGlite does differently

PGlite is a single Postgres session. The local socket server (`scripts/pglite-wire-server.ts`) hands that session to one connection at a time, for the length of a query or, if the connection opens a transaction, for the whole transaction. Short transactions are invisible. A transaction that waits on *another* database connection, for example by making an HTTP request into this same app, blocks that connection forever; after 30 seconds the server evicts the offender and logs why. In production the same code would exhaust the connection pool instead, so the local behaviour is a feature: it surfaces the bug early.

PGlite also runs in UTC (as production servers do), so nothing depends on your machine's time zone.

## Scripts

```bash
bun run dev            # Full local stack
bun run dev:db         # Only the PGlite socket server
bun run dev:app        # Only Next.js
bun run dev:worker     # Only the worker

bun run db:init        # Apply pending migrations to DATABASE_URL (or to local PGlite)
bun run db:seed        # Reset the items table and insert sample rows
bun run db:generate    # Generate the Prisma client (only needed for Prisma Studio)
bun run db:studio      # Open Prisma Studio

bun run build          # Production build
bun run start          # Production web server
bun run start:worker   # Production worker
bun run lint
bun run typecheck
bun test               # Wire server, queue, worker, and migration tests on an in-memory PGlite
bun run check          # lint + typecheck + test
```

`db:init` and `db:seed` connect to `DATABASE_URL`. When that is unset or points at the local PGlite socket, they use the running dev stack if there is one and otherwise start PGlite just for the duration of the script.

## Project Structure

```
src/
├── app/
│   ├── api/health/         # GET: 200 when the database answers, 503 otherwise
│   ├── api/items/          # Item CRUD endpoints
│   ├── api/jobs/           # List, enqueue, inspect, retry, and delete jobs
│   ├── jobs/               # Job dashboard page
│   └── page.tsx
├── components/jobs/        # Dashboard components
├── lib/
│   ├── db.ts               # executeQuery() and withTransaction(): the single query path
│   ├── schema.ts           # Migrations: the single source of truth for the schema
│   ├── migrate.ts          # Applies pending migrations (tracked in schema_migrations)
│   ├── api.ts              # Shared route helpers (pagination, error responses)
│   └── queue/
│       ├── types.ts        # IQueue interface and job types
│       ├── postgres-queue.ts  # SKIP LOCKED + LISTEN/NOTIFY implementation
│       ├── worker.ts       # Worker (depends only on IQueue)
│       └── index.ts        # Exports the `queue` instance the app uses
└── workers/
    ├── main.ts             # Worker process entrypoint
    └── tasks/
        ├── index.ts        # Task registry
        ├── process-item.ts
        └── send-notification.ts
scripts/
├── pglite-wire-server.ts   # Serves one PGlite session to many Postgres clients
├── local-database.ts       # Local database helpers
├── start-database.ts       # `dev:db`
├── start-development.ts    # `dev`
├── initialize-database.ts  # `db:init`
└── seed-database.ts        # `db:seed`
tests/                      # `bun test`
prisma/schema.prisma        # Schema documentation (mirror of src/lib/schema.ts)
```

## Usage

### Querying the database

```typescript
import { executeQuery } from '@/lib/db';

const items = await executeQuery<{ id: string; name: string }>(
  'SELECT id, name FROM items WHERE id = $1',
  [itemId]
);
```

Always use `$1, $2` placeholders. Do not use Prisma client methods. `Date` parameters are sent as UTC ISO strings, so they round-trip exactly.

### Transactions

```typescript
import { executeQuery, withTransaction } from '@/lib/db';
import { queue } from '@/lib/queue';

const item = await withTransaction(async () => {
  const [item] = await executeQuery('INSERT INTO items (id, name) VALUES ($1, $2) RETURNING *', [id, name]);
  await queue.enqueue('process-item', { itemId: item.id }); // committed with the item, or not at all
  return item;
});
```

Every `executeQuery()` call made while the callback runs, including calls inside functions it awaits, uses the same connection. Nested `withTransaction()` calls join the outer transaction. Never await another database connection or an HTTP request inside one (see above).

### Items API

```bash
curl "http://localhost:7070/api/items?limit=10&offset=0"
curl http://localhost:7070/api/items/{id}
curl -X PATCH http://localhost:7070/api/items/{id} \
  -H "Content-Type: application/json" -d '{"name": "Renamed"}'
curl -X DELETE http://localhost:7070/api/items/{id}
```

### Background jobs

Enqueue from any server code:

```typescript
import { queue } from '@/lib/queue';

await queue.enqueue('process-item', { itemId });
await queue.enqueue('send-notification', payload, {
  runAt: new Date(Date.now() + 60_000), // run later
  maxAttempts: 5,
  priority: 10,                         // higher runs first
  jobKey: `welcome:${userId}`,          // at most one unfinished job per key; duplicates return the existing job
  queue: 'emails',                      // a label for filtering
});
```

Or over HTTP:

```bash
curl -X POST http://localhost:7070/api/jobs \
  -H "Content-Type: application/json" \
  -d '{"taskName": "process-item", "payload": {"itemId": "your-item-id"}}'

curl "http://localhost:7070/api/jobs?status=failed"     # pending | active | completed | failed
curl http://localhost:7070/api/jobs/{id}
curl -X POST http://localhost:7070/api/jobs/{id}/retry   # failed jobs only
curl -X DELETE http://localhost:7070/api/jobs/{id}
```

How jobs behave:

- Workers claim jobs atomically with `FOR UPDATE SKIP LOCKED`, so you can run several worker processes against one database.
- `LISTEN/NOTIFY` wakes workers as soon as a job is enqueued; polling is the fallback, and a lost listener reconnects on its own.
- A job whose task throws is retried with exponential backoff (2s, 4s, 8s, ... capped at one hour) until `maxAttempts` is reached, then marked `failed`. Validation errors are recorded readably in `last_error`.
- A job left `active` by a worker that crashed is claimed again once its lock is older than `JOB_LOCK_TIMEOUT_SECONDS` (default 10 minutes). Because of that, and because a worker that cannot record a completion lets the job run again, **tasks must be idempotent**.
- A stopping worker waits up to `WORKER_SHUTDOWN_TIMEOUT_MS` for running jobs before exiting.

### Adding a task

1. Create `src/workers/tasks/my-task.ts`:

```typescript
import { z } from 'zod';
import type { JobPayload } from '@/lib/queue/types';

const payloadSchema = z.object({ data: z.string() });

export default async function myTask(payload: JobPayload): Promise<void> {
  const { data } = payloadSchema.parse(payload);
  // Your task logic here. Throw to trigger a retry.
}
```

2. Register it in `src/workers/tasks/index.ts`:

```typescript
export const tasks: TaskRegistry = {
  // ...
  'my-task': myTask,
};
```

3. Enqueue it with `queue.enqueue('my-task', { data: 'example' })`.

The registry also feeds the task list on the dashboard and the validation in `POST /api/jobs`.

### Changing the schema

The schema is the ordered list of migrations in `src/lib/schema.ts`. Each runs once per database, in a transaction, and its name is recorded in `schema_migrations`.

1. Append a migration. Never edit one that may already have run somewhere.

```typescript
{
  name: '0002_items_archived',
  sql: `ALTER TABLE items ADD COLUMN archived_at TIMESTAMPTZ;`,
},
```

2. Mirror the result in `prisma/schema.prisma` (documentation only).
3. Restart `bun run dev` (the database process migrates on start) or run `bun run db:init`. In production, run `bun run db:init` as a release step.

Use `TIMESTAMPTZ`, never `TIMESTAMP`: a plain timestamp drops the offset on the way in and gains the client's time zone on the way out. The test suite checks every timestamp column.

`migrate()` refuses a database that has tables but no `schema_migrations` rows, since it cannot know what state those tables are in. Locally that means `rm -rf dev.db`.

### Swapping the queue backend

1. Implement the `IQueue` interface from `src/lib/queue/types.ts` in a new file.
2. Change the `queue` export in `src/lib/queue/index.ts` to your implementation.

API routes, the dashboard, the worker, and tasks do not change.

## Production

Set a normal PostgreSQL connection string, migrate, and run the web app and the worker as separate processes:

```bash
export DATABASE_URL=postgresql://user:password@host:5432/database

bun run db:init        # applies pending migrations; safe to run on every deploy
bun run build
bun run start          # web
bun run start:worker   # worker (one or more replicas)
```

Deploying the web app does not start the worker; provision it as its own service. Point your load balancer's health check at `GET /api/health`. The PGlite socket server refuses to start when `NODE_ENV=production`.

## Environment Variables

| Variable                      | Default                                         | Purpose                                              |
| ----------------------------- | ----------------------------------------------- | ---------------------------------------------------- |
| `DATABASE_URL`                | `postgresql://postgres@127.0.0.1:5440/postgres` | Database connection string                           |
| `DATABASE_POOL_SIZE`          | `5`                                             | `pg` pool size per process                           |
| `DATABASE_CONNECT_TIMEOUT_MS` | `10000`                                         | Fail a query instead of waiting longer for a connection |
| `JOB_LOCK_TIMEOUT_SECONDS`    | `600`                                           | An `active` job older than this is claimed again     |
| `WORKER_CONCURRENCY`          | `5`                                             | Jobs one worker process runs at once                 |
| `WORKER_POLL_INTERVAL_MS`     | `1000`                                          | Poll fallback when no NOTIFY arrives                 |
| `WORKER_SHUTDOWN_TIMEOUT_MS`  | `30000`                                         | How long a stopping worker waits for running jobs    |
| `PGLITE_DATA_DIR`             | `./dev.db`                                      | Local database directory                             |
| `PGLITE_HOST`                 | `127.0.0.1`                                     | Local socket bind host                               |
| `PGLITE_PORT`                 | `5440`                                          | Local socket port                                    |

## Troubleshooting

**`127.0.0.1:5440 is already in use`**: another process holds the port. Usually a previous `dev:db`; otherwise stop it or set `PGLITE_PORT`.

**`The database has tables but no migration history`**: the local database predates the migration runner. Reset it.

```bash
rm -rf dev.db
bun run db:init
```

**Jobs stay `pending`**: check that the worker is running (`[WORKER]` log lines), that it uses the same `DATABASE_URL` as the web app, and that the task is in the registry.

**`connection N sat in an open transaction ... while other connection(s) waited`** in the `[DB]` log: some code awaited another connection inside `withTransaction()`. Move that work outside the transaction.

**`Cannot find module` errors from `next dev` after moving the project**: delete `.next` and restart.

## License

MIT
