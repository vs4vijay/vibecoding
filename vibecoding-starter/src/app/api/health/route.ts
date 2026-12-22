import { NextResponse } from 'next/server';
import { executeQuery } from '@/lib/db';

/**
 * GET /api/health
 * Liveness and readiness check for load balancers and uptime monitors: 200 when the
 * database answers, 503 when it does not.
 */
export async function GET() {
  try {
    await executeQuery('SELECT 1');
    return NextResponse.json({ status: 'ok', database: 'ok' });
  } catch (error) {
    console.error('Health check failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ status: 'error', database: 'unreachable' }, { status: 503 });
  }
}
