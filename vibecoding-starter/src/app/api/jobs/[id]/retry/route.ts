import { NextRequest, NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api';
import { queue } from '@/lib/queue';

type Context = RouteContext<'/api/jobs/[id]/retry'>;

/**
 * POST /api/jobs/[id]/retry
 * Put a failed job back in the queue with a fresh attempt budget
 */
export async function POST(_request: NextRequest, context: Context) {
  try {
    const { id } = await context.params;
    const job = await queue.retryJob(id);

    if (job) return NextResponse.json({ success: true, job });

    const exists = await queue.getJob(id);
    return exists
      ? NextResponse.json({ error: `Only failed jobs can be retried; this job is ${exists.status}` }, { status: 409 })
      : NextResponse.json({ error: 'Job not found' }, { status: 404 });
  } catch (error) {
    return errorResponse(error, 'Failed to retry job');
  }
}
