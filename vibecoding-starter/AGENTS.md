# Agent Instructions for Postgres-for-Everything Starter

This file provides guidance for AI coding agents working on this codebase.

## Project Architecture

This is a **Postgres-for-Everything** full-stack starter that uses PostgreSQL for all persistence needs:
- Application data storage
- Background job queue (via PostgreSQL LISTEN/NOTIFY + SKIP LOCKED)
- Local development uses **PGlite** (in-process Postgres)
- Production uses standard **PostgreSQL**

### Critical Design Principle
**Single abstraction layer**: The same code must work with both PGlite (local) and PostgreSQL (production). All database operations use raw SQL queries via the `executeQuery` helper function, which always connects over the Postgres wire protocol with `pg`. Locally, one PGlite process serves that protocol on `127.0.0.1:5440`; application code never imports PGlite.

## Tech Stack

- **Runtime**: Bun (not npm/yarn/pnpm); `bun test` for tests
- **Framework**: Next.js 16 with App Router
- **Language**: TypeScript
- **Database**: PostgreSQL (prod) / PGlite (local)
- **ORM**: Prisma (for schema documentation and Prisma Studio only, NOT for queries)
- **Validation**: Zod (request bodies and job payloads)
- **Job Queue**: PostgreSQL LISTEN/NOTIFY + SKIP LOCKED (swappable)
- **Styling**: Tailwind CSS

## Key Files and Their Roles

### Database Layer
- `src/lib/db.ts` - Database abstraction layer
  - `executeQuery(sql, params)` for all DB operations
  - `withTransaction(fn)`: every `executeQuery()` inside `fn` (including inside awaited functions such as `queue.enqueue()`) shares one connection and commits together; nested calls join the outer transaction
  - `closePool()` for scripts and tests
  - **NEVER use Prisma client methods** (findMany, create, etc.)
  - **ALWAYS use executeQuery()** with raw SQL
- `src/lib/schema.ts` - Ordered list of migrations: the single source of truth for the schema
- `src/lib/migrate.ts` - `migrate()`: applies pending migrations in a transaction under an advisory lock, tracked in `schema_migrations`

### Job Queue (Generic Interface)
- `src/lib/queue/types.ts` - `IQueue` interface and Job types
- `src/lib/queue/postgres-queue.ts` - Default implementation using LISTEN/NOTIFY + SKIP LOCKED; reclaims stale `active` jobs; reconnects a lost LISTEN connection
- `src/lib/queue/worker.ts` - `Worker` class; depends only on `IQueue` and a task registry
- `src/lib/queue/index.ts` - Exports the `queue` instance used everywhere
  - `queue.enqueue()` - Add jobs to queue (idempotent per `jobKey`: a duplicate returns the existing job)
  - `queue.getJobs()` / `queue.countJobs()` / `queue.getJob()` - Query job status
  - `queue.retryJob()` / `queue.deleteJob()` - Dashboard actions
- `src/workers/main.ts` - Worker process entrypoint (runs as a separate process)

### Scripts
- `scripts/local-database.ts` - local database helpers (`startLocalDatabase`, `withDatabase`, `pgliteDatabase` adapter for `migrate()`)
- `scripts/pglite-wire-server.ts` - serves one PGlite session to many Postgres clients, one query cycle or transaction at a time, relaying NOTIFY. Do not swap it for `@electric-sql/pglite-socket`: that package serves one connection at a time, or with `maxConnections` interleaves concurrent clients' messages and returns wrong rows.
- `scripts/start-database.ts` - `dev:db`: the single owner of `./dev.db`; sets the session to UTC and migrates before serving
- `scripts/start-development.ts` - `dev`: runs database, Next.js, and worker together
- `scripts/initialize-database.ts` - `db:init`: runs `migrate()` through `executeQuery()`
- `scripts/seed-database.ts` - `db:seed`: resets and inserts local sample data
- PGlite may only be imported in `scripts/` and `tests/`

### Tests
- `tests/helpers.ts` - `startTestDatabase()`: in-memory PGlite behind the real wire server on a free port; points `DATABASE_URL` at it
- `tests/wire-server.test.ts`, `tests/queue.test.ts`, `tests/migrate.test.ts`
- Run with `bun test`; `bun run check` runs lint, typecheck, and tests

### API Routes
- `src/app/api/health/route.ts` - `GET`: 200 when `SELECT 1` works, 503 otherwise
- `src/app/api/items/route.ts`, `src/app/api/items/[id]/route.ts` - Item CRUD endpoints
- `src/app/api/jobs/route.ts` - List (filter by `status`, `queue`) and enqueue jobs
- `src/app/api/jobs/[id]/route.ts`, `src/app/api/jobs/[id]/retry/route.ts` - Inspect, delete, retry a job
- `src/lib/api.ts` - `parsePagination()` and `errorResponse()` shared by all routes
- **Pattern**: Use `executeQuery()` for all database operations

### Background Tasks
- `src/workers/tasks/*.ts` - Job task definitions
- `src/workers/tasks/index.ts` - Task registry (must register all tasks)
- Tasks receive (payload, job) and return Promise<void>; throwing triggers a retry with backoff
- Tasks must be idempotent: a job is re-run if its worker dies or cannot record completion

## Important Patterns

### Database Queries
```typescript
// ✅ CORRECT - Use executeQuery()
import { executeQuery } from '@/lib/db';

const items = await executeQuery('SELECT * FROM items WHERE id = $1', [itemId]);
const count = await executeQuery<{ count: number }>('SELECT COUNT(*)::int AS count FROM items');

// ❌ WRONG - Don't use Prisma client methods
const items = await prisma.item.findMany(); // This won't work with PGlite
```

### Transactions
```typescript
import { executeQuery, withTransaction } from '@/lib/db';
import { queue } from '@/lib/queue';

await withTransaction(async () => {
  await executeQuery('UPDATE items SET name = $1 WHERE id = $2', [name, id]);
  await queue.enqueue('process-item', { itemId: id }); // delivered only if the transaction commits
});
```
Never await another database connection, or an HTTP request into this app, inside `withTransaction()`. PGlite is one session: the transaction blocks every other connection until it ends (the wire server evicts it after 30s and logs why). In production the same code exhausts the pool.

### Changing the Database Schema
1. Append a migration to `src/lib/schema.ts` (`{ name: '000N_description', sql: '...' }`). Never edit a migration that may have run anywhere; add a new one with `ALTER` statements
2. Mirror the result in `prisma/schema.prisma` (documentation)
3. Restart `bun run dev` (the database process migrates on start) or run `bun run db:init`
4. Use `executeQuery()` to interact with the new table or column

### Creating Background Jobs
1. Create task file in `src/workers/tasks/my-task.ts`:
```typescript
import { z } from 'zod';
import type { JobPayload } from '@/lib/queue/types';

const payloadSchema = z.object({ itemId: z.string() });

export default async function myTask(payload: JobPayload): Promise<void> {
  const { itemId } = payloadSchema.parse(payload);
  // Your task logic
}
```
2. Register task in `src/workers/tasks/index.ts`:
```typescript
export const tasks: TaskRegistry = {
  'my-task': myTask,
};
```
3. Use `executeQuery()` for database access
4. Enqueue with `queue.enqueue('my-task', payload)`

### Swapping Queue Implementation
The queue is designed to be swappable. To use a different queue:
1. Implement the `IQueue` interface in `src/lib/queue/`
2. Change the `queue` export in `src/lib/queue/index.ts`
3. API routes, worker, and tasks remain unchanged

Never import `PostgresQueue` outside `src/lib/queue/index.ts` and `tests/`, and never cast `queue` to a concrete class. If the worker or app needs a new capability, add it to `IQueue`.

### API Route Pattern
```typescript
import { randomUUID } from 'node:crypto';
import { errorResponse, parsePagination } from '@/lib/api';
import { executeQuery, withTransaction } from '@/lib/db';
import { queue } from '@/lib/queue';

export async function GET(request: NextRequest) {
  try {
    const { limit, offset } = parsePagination(request.nextUrl.searchParams);
    const items = await executeQuery('SELECT * FROM items LIMIT $1 OFFSET $2', [limit, offset]);
    return NextResponse.json({ items });
  } catch (error) {
    return errorResponse(error, 'Failed to fetch items');
  }
}

export async function POST(request: NextRequest) {
  try {
    const data = createItemSchema.parse(await request.json());
    const item = await withTransaction(async () => {
      const [item] = await executeQuery<{ id: string }>(
        'INSERT INTO items (id, name) VALUES ($1, $2) RETURNING *',
        [randomUUID(), data.name]
      );
      await queue.enqueue('process-item', { itemId: item.id });
      return item;
    });
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return errorResponse(error, 'Failed to create item');
  }
}
```

## Development Commands

```bash
# Install dependencies
bun install

# Start the full local stack (PGlite socket + Next.js + worker); migrates on start
bun run dev

# Apply pending migrations / load sample data (work with or without the dev stack running)
bun run db:init
bun run db:seed

# Run the pieces separately (set DATABASE_URL for dev:app and dev:worker)
bun run dev:db
bun run dev:app
bun run dev:worker

# Verify changes
bun run lint
bun run typecheck
bun test
bun run check          # all three
```

## Critical Rules

1. **Never use Prisma client query methods** - Only `executeQuery()`
2. **Use parameterized queries** - Always use `$1, $2` placeholders
3. **Use Bun commands** - Not npm/yarn/pnpm
4. **Raw SQL only** - `src/lib/schema.ts` holds the migrations; do not use Prisma migrations
5. **Keep PGlite/Postgres compatible** - Test SQL works with both (`bun test` runs on PGlite)
6. **Register all tasks** - Add new tasks to task registry
7. **Use `TIMESTAMPTZ`** - Never plain `TIMESTAMP`; it shifts times between JavaScript and Postgres (a test enforces this)
8. **Depend on `IQueue`** - Only `src/lib/queue/index.ts` names the concrete queue
9. **Append migrations, never edit them** - A migration that has run anywhere is frozen
10. **Tasks are idempotent** - They may run more than once
11. **No awaits on other connections inside `withTransaction()`**

## Next.js Specifics

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
### Additional Next.js Notes
- Type route handler context with the global `RouteContext<'/api/items/[id]'>` helper (run `bunx next typegen` after adding a dynamic route, or the type will not exist yet)
- Pages that query the database export `dynamic = 'force-dynamic'`; route handlers are dynamic by default
- Using **App Router** (not Pages Router)
- Server Components by default
- Client Components need `'use client'` directive
- Route handlers in `route.ts` files

## Database Schema

Defined by migration `0001_items_and_jobs` in `src/lib/schema.ts`.

### Items Table
```sql
CREATE TABLE items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

### Jobs Table (Custom Queue)
```sql
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  task_identifier TEXT NOT NULL,
  payload JSONB DEFAULT '{}'::JSONB NOT NULL,
  status TEXT DEFAULT 'pending' NOT NULL,
  priority INTEGER DEFAULT 0 NOT NULL,
  run_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  attempts INTEGER DEFAULT 0 NOT NULL,
  max_attempts INTEGER DEFAULT 25 NOT NULL,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  locked_at TIMESTAMPTZ,
  locked_by TEXT,
  completed_at TIMESTAMPTZ,
  key TEXT UNIQUE,
  queue TEXT
);
```

### Schema Migrations Table
```sql
CREATE TABLE schema_migrations (
  name TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

## Troubleshooting for Agents

**Error: Prisma client method doesn't work**
- Solution: Replace with `executeQuery()` and raw SQL

**Error: Schema change not applied locally**
- Solution: Add a migration to `src/lib/schema.ts`, then restart `bun run dev` or run `bun run db:init`

**Error: `The database has tables but no migration history`**
- Solution: The local `dev.db` predates the migration runner. Stop the dev stack, `rm -rf dev.db`, start again

**Error: Worker not processing jobs**
- Solution: Ensure task is registered in `src/workers/tasks/index.ts` and the worker uses the same `DATABASE_URL`

**Error: `127.0.0.1:5440 is already in use`**
- Solution: Another process holds the port. Set `PGLITE_PORT` to a free port

**Error: connection refused on port 5440**
- Solution: The local database is not running. Start `bun run dev` or `bun run dev:db`

**`[DB]` log: `connection N sat in an open transaction ... while other connection(s) waited`**
- Solution: Code awaited another connection inside `withTransaction()`. Move it outside the transaction

**Error: `Type '"/api/..."' does not satisfy the constraint 'AppRouteHandlerRoutes'`**
- Solution: Run `bunx next typegen` to regenerate route types for the new route

## Environment Variables

- `DATABASE_URL` - Database connection string
  - Local: `postgresql://postgres@127.0.0.1:5440/postgres` (PGlite socket; the default)
  - Production: `postgresql://...` (PostgreSQL)
- `DATABASE_POOL_SIZE`, `DATABASE_CONNECT_TIMEOUT_MS` - Pool tuning
- `JOB_LOCK_TIMEOUT_SECONDS` - When an `active` job counts as abandoned (default 600)
- `WORKER_CONCURRENCY`, `WORKER_POLL_INTERVAL_MS`, `WORKER_SHUTDOWN_TIMEOUT_MS` - Worker tuning
- `PGLITE_PORT`, `PGLITE_HOST`, `PGLITE_DATA_DIR` - Local socket server settings

## Philosophy Reminders

This starter embraces **simplicity through PostgreSQL**:
- One database for everything
- No Redis, RabbitMQ, or additional services
- PGlite makes local development seamless
- Same code works in development and production
- Queue system is swappable - easy to replace with production-grade system

When making changes, preserve this philosophy and the PGlite/PostgreSQL dual compatibility.
