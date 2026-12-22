import { NextRequest, NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api';
import { queue } from '@/lib/queue';

type Context = RouteContext<'/api/jobs/[id]'>;

function notFound() {
  return NextResponse.json({ error: 'Job not found' }, { status: 404 });
}

/**
 * GET /api/jobs/[id]
 * Get a single job, including its last error
 */
export async function GET(_request: NextRequest, context: Context) {
  try {
    const { id } = await context.params;
    const job = await queue.getJob(id);

    return job ? NextResponse.json({ job }) : notFound();
  } catch (error) {
    return errorResponse(error, 'Failed to fetch job');
  }
}

/**
 * DELETE /api/jobs/[id]
 * Remove a job. A running job finishes, but its result is discarded.
 */
export async function DELETE(_request: NextRequest, context: Context) {
  try {
    const { id } = await context.params;
    const deleted = await queue.deleteJob(id);

    return deleted ? NextResponse.json({ success: true }) : notFound();
  } catch (error) {
    return errorResponse(error, 'Failed to delete job');
  }
}
