import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { errorResponse, parsePagination } from '@/lib/api';
import { JOB_STATUSES, queue } from '@/lib/queue';
import { tasks } from '@/workers/tasks';

const listJobsSchema = z.object({
  status: z.enum(JOB_STATUSES).optional(),
  queue: z.string().min(1).optional(),
});

const enqueueJobSchema = z.object({
  taskName: z.string().refine((name) => Object.hasOwn(tasks, name), 'Unknown task'),
  payload: z.record(z.string(), z.unknown()).default({}),
  runAt: z.iso.datetime().optional(),
  maxAttempts: z.number().int().min(1).max(100).optional(),
  priority: z.number().int().min(-1000).max(1000).optional(),
  jobKey: z.string().min(1).max(255).optional(),
  queue: z.string().min(1).max(255).optional(),
});

/**
 * GET /api/jobs?status=failed&queue=emails
 * List jobs, newest first, optionally filtered by status and queue
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const pagination = parsePagination(searchParams);
    const filters = listJobsSchema.parse({
      status: searchParams.get('status') ?? undefined,
      queue: searchParams.get('queue') ?? undefined,
    });
    const jobs = await queue.getJobs({ ...filters, ...pagination });

    return NextResponse.json({ jobs, pagination, filters });
  } catch (error) {
    return errorResponse(error, 'Failed to fetch jobs');
  }
}

/**
 * POST /api/jobs
 * Enqueue a job by hand (the dashboard's "Enqueue Test Job" uses this)
 */
export async function POST(request: NextRequest) {
  try {
    const data = enqueueJobSchema.parse(await request.json());

    const job = await queue.enqueue(data.taskName, data.payload, {
      runAt: data.runAt ? new Date(data.runAt) : undefined,
      maxAttempts: data.maxAttempts,
      priority: data.priority,
      jobKey: data.jobKey,
      queue: data.queue,
    });

    return NextResponse.json({ success: true, job }, { status: 201 });
  } catch (error) {
    return errorResponse(error, 'Failed to enqueue job');
  }
}
