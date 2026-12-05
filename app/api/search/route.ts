import type { NextRequest } from 'next/server';
import { clientIp } from '@/lib/ip';
import { createRedactor } from '@/lib/redact';
import { currentUserId } from '@/lib/supabase/server';
import { LIMIT_OPTIONS, PREVIEW_LIMIT, type Place, type SearchEvent } from '@/lib/types';
import { getBrowser } from '@/server/browser';
import { findEmails } from '@/server/crawl';
import { createCooldown, createGate, createRateLimiter } from '@/server/limits';
import { listPlaces, newMapsContext, scrapePlaces } from '@/server/maps';
import { refundResults, reserveResults, validTimezone, type Reservation } from '@/server/quota';
import { BLOCKED_MESSAGE, FAILED_MESSAGE, runSearch } from '@/server/runSearch';
import { sealResults, sealSecret } from '@/server/seal';

// Vercel stops a function after this many seconds (Hobby allows up to 300).
export const maxDuration = 300;

// The search wraps up (with whatever it has) a bit before Vercel's hard stop.
const BUDGET_MS = Number(process.env.SEARCH_BUDGET_MS) || 270_000;
const PING_MS = 10_000;

// Signed-out previews are limited per IP; signed-in users mostly by their daily allowance.
const previewLimiter = createRateLimiter({ max: Number(process.env.SEARCH_RATE_LIMIT) || 5, windowMs: 10 * 60_000 });
const accountLimiter = createRateLimiter({ max: 20, windowMs: 10 * 60_000 });
const gate = createGate(Number(process.env.SEARCH_CONCURRENCY) || 2);
const cooldown = createCooldown(5 * 60_000);

const json = (status: number, body: Record<string, unknown>, headers?: HeadersInit) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

/**
 * Runs one search and streams it back as newline-delimited JSON (one SearchEvent per line).
 * Signed in: real results, taken from the daily allowance. Signed out: a blurred preview whose
 * identifying fields are replaced on the server, so the real data never reaches the browser.
 */
export async function POST(req: NextRequest) {
  let body: { query?: unknown; limit?: unknown; timezone?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'INVALID' });
  }
  const query = typeof body.query === 'string' ? body.query.trim().replace(/\s+/g, ' ') : '';
  const limit = Number(body.limit);
  if (query.length < 2 || query.length > 120 || !(LIMIT_OPTIONS as readonly number[]).includes(limit)) {
    return json(400, { error: 'INVALID' });
  }

  if (cooldown.active()) return json(503, { error: 'BLOCKED', message: BLOCKED_MESSAGE });

  const release = gate.tryEnter();
  if (!release) return json(503, { error: 'BUSY' });

  const userId = await currentUserId().catch(() => null);
  const limited = userId ? accountLimiter.check(userId) : previewLimiter.check(clientIp(req.headers));
  if (!limited.ok) {
    release();
    return json(429, { error: 'RATE_LIMITED', retryAfter: limited.retryAfter }, { 'Retry-After': String(limited.retryAfter) });
  }

  // Signed in: take results from today's allowance up front and give back what isn't delivered.
  let reservation: Reservation | null = null;
  if (userId) {
    try {
      reservation = await reserveResults(userId, limit, validTimezone(body.timezone));
    } catch (err) {
      release();
      console.error('[search] allowance check failed:', err);
      return json(503, { error: 'FAILED', message: 'We couldn’t check your daily allowance. Please try again in a moment.' });
    }
    if (reservation.granted === 0) {
      release();
      return json(429, { error: 'QUOTA', quota: reservation.quota });
    }
  }
  const runLimit = reservation ? reservation.granted : Math.min(limit, PREVIEW_LIMIT);
  const redact = reservation ? null : createRedactor();
  // Previews keep the real results so they can be sealed and unlocked after logging in.
  const realPlaces = redact ? new Map<string, Place>() : null;
  let delivered = 0;

  const abort = new AbortController();
  req.signal.addEventListener('abort', () => abort.abort(), { once: true });
  const enc = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      const write = (real: SearchEvent) => {
        if (!open) return;
        if (realPlaces) {
          if (real.type === 'place') realPlaces.set(real.place.id, real.place);
          else if (real.type === 'email') {
            const p = realPlaces.get(real.id);
            if (p) realPlaces.set(real.id, { ...p, emails: real.emails, emailStatus: real.status });
          }
        }
        const e = redact ? redact(real) : real;
        try {
          controller.enqueue(enc.encode(JSON.stringify(e) + '\n'));
          if (e.type === 'place') delivered++;
        } catch {
          open = false; // the visitor went away
          abort.abort();
        }
      };
      // Keeps proxies from closing a quiet connection while a slow page loads.
      const ping = setInterval(() => write({ type: 'ping' }), PING_MS);
      write({ type: 'access', access: reservation ? 'full' : 'preview', limit: runLimit, quota: reservation?.quota ?? null });

      void (async () => {
        let context: Awaited<ReturnType<typeof newMapsContext>> | null = null;
        try {
          context = await newMapsContext(await getBrowser());
          const outcome = await runSearch(
            query,
            runLimit,
            { context, maps: { listPlaces, scrapePlaces } as never, findEmails },
            write,
            { budgetMs: BUDGET_MS, signal: abort.signal, detailTabs: 3, emailConcurrency: 10 },
          );
          if (outcome === 'blocked') cooldown.trigger();
          const secret = sealSecret();
          if (realPlaces?.size && secret) {
            const places = [...realPlaces.values()].map((p) => (p.emailStatus === 'pending' ? { ...p, emailStatus: 'none' as const } : p));
            write({ type: 'sealed', token: sealResults({ query, requested: limit, places }, secret) });
          }
        } catch (err) {
          // e.g. the browser failed to start
          console.error('[search] could not start:', err);
          write({ type: 'error', code: 'FAILED', message: FAILED_MESSAGE });
        } finally {
          clearInterval(ping);
          await context?.close().catch(() => {});
          release();
          if (reservation && userId) {
            await refundResults(userId, reservation.day, reservation.granted - delivered).catch((err) =>
              console.error('[search] refund failed:', err),
            );
          }
          if (open) {
            open = false;
            try { controller.close(); } catch { /* already closed */ }
          }
        }
      })();
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
