#!/usr/bin/env bun

import { migrate } from '../src/lib/migrate';
import { withDatabase } from './local-database';

await withDatabase(async () => {
  const applied = await migrate();
  if (applied.length === 0) {
    console.log('✅ Database schema is up to date');
  } else {
    for (const name of applied) console.log(`Applied migration ${name}`);
    console.log(`✅ Applied ${applied.length} migration(s)`);
  }
}).catch((error) => {
  console.error('❌ Database initialization failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
