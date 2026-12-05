import type { NextRequest } from 'next/server';
import { clientIp } from '@/lib/ip';
import { createOrReuseJob } from '@/lib/jobs';

export async function POST(req: NextRequest) {
  let body: { query?: unknown; limit?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'INVALID' }, { status: 400 });
  }
  const query = typeof body.query === 'string' ? body.query : '';
  const limit = Number(body.limit);
  try {
    const res = await createOrReuseJob(query, limit, clientIp(req.headers));
    if ('jobId' in res) return Response.json(res);
    if (res.error === 'RATE_LIMITED') {
      return Response.json(res, { status: 429, headers: { 'Retry-After': String(res.retryAfter) } });
    }
    return Response.json(res, { status: 400 });
  } catch (err) {
    console.error('[api] create search failed:', err);
    return Response.json({ error: 'UNAVAILABLE' }, { status: 503 });
  }
}
