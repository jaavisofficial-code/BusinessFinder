import type { NextRequest } from 'next/server';
import { currentUserId } from '@/lib/supabase/server';
import { reserveResults, validTimezone } from '@/server/quota';

/** Today's allowance for the signed-in user. ?tz= fills in their timezone the first time. */
export async function GET(req: NextRequest) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  try {
    const { quota } = await reserveResults(userId, 0, validTimezone(req.nextUrl.searchParams.get('tz')));
    return Response.json(quota, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[usage]', err);
    return Response.json({ error: 'FAILED' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
