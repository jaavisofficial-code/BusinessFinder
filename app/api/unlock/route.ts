import type { NextRequest } from 'next/server';
import { currentUserId } from '@/lib/supabase/server';
import { reserveResults, validTimezone } from '@/server/quota';
import { openResults, sealSecret } from '@/server/seal';

const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * Turns a signed-out preview into real results after logging in, without searching again.
 * Body: { token, timezone }. The results count toward today's allowance like a normal search.
 */
export async function POST(req: NextRequest) {
  const userId = await currentUserId().catch(() => null);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  let body: { token?: unknown; timezone?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'INVALID' });
  }
  const secret = sealSecret();
  const sealed = typeof body.token === 'string' && body.token.length < 200_000 && secret ? openResults(body.token, secret) : null;
  if (!sealed) return json(410, { error: 'EXPIRED' });

  try {
    const { granted, quota } = await reserveResults(userId, sealed.places.length, validTimezone(body.timezone));
    if (granted === 0) return json(429, { error: 'QUOTA', quota });
    return json(200, { query: sealed.query, requested: sealed.requested, places: sealed.places.slice(0, granted), quota });
  } catch (err) {
    console.error('[unlock]', err);
    return json(503, { error: 'FAILED' });
  }
}
