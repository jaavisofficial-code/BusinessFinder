import type { NextRequest } from 'next/server';
import { getJob } from '@/lib/jobs';

export async function GET(_req: NextRequest, ctx: RouteContext<'/api/search/[id]'>) {
  const { id } = await ctx.params;
  const job = await getJob(id);
  if (!job) return Response.json({ error: 'NOT_FOUND' }, { status: 404 });
  return Response.json(job, { headers: { 'Cache-Control': 'no-store' } });
}
