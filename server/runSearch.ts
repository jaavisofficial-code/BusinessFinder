import type { BrowserContext } from 'playwright-core';
import { createDeduper } from '@/lib/dedupe';
import type { Place, SearchEvent } from '@/lib/types';
import type { CrawlResult } from './crawl';
import { BlockedError, type ScrapedPlace } from './maps';

export const BLOCKED_MESSAGE = 'Our search service is busy right now. Please try again in a few minutes.';
export const FAILED_MESSAGE = 'Something went wrong while searching. Please try again.';

export type SearchDeps = {
  context: Pick<BrowserContext, 'newPage'>;
  maps: {
    listPlaces(page: never, query: string, limit: number, onProgress: (n: number) => void, shouldStop: () => boolean): Promise<string[]>;
    scrapePlaces(context: never, urls: string[], tabs: number, onPlace: (p: ScrapedPlace) => void, shouldStop: () => boolean): Promise<void>;
  };
  findEmails(website: string): Promise<CrawlResult>;
  now?: () => number;
};

export type SearchOptions = {
  /** Total time this search may take (Vercel kills the function at maxDuration). */
  budgetMs: number;
  /** Stop collecting details this long before the budget ends, so emails can still be checked. */
  emailReserveMs?: number;
  signal?: AbortSignal;
  detailTabs?: number;
  emailConcurrency?: number;
};

export type SearchOutcome = 'done' | 'blocked' | 'failed' | 'aborted';

function limiter(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  const all: Promise<void>[] = [];
  return {
    run(task: () => Promise<void>) {
      const p = (async () => {
        if (active >= max) await new Promise<void>((r) => waiting.push(r));
        else active++;
        try { await task(); } finally {
          const next = waiting.shift();
          if (next) next(); // hand the slot straight over
          else active--;
        }
      })();
      all.push(p);
    },
    drain: () => Promise.allSettled(all),
  };
}

/** Run one search end to end, streaming progress through `emit`. Never throws. */
export async function runSearch(query: string, limit: number, deps: SearchDeps, send: (e: SearchEvent) => void, opts: SearchOptions): Promise<SearchOutcome> {
  // After the final done/error event nothing else may be sent (email lookups may still be in flight).
  let finished = false;
  const emit = (e: SearchEvent) => {
    if (finished) return;
    if (e.type === 'done' || e.type === 'error') finished = true;
    send(e);
  };
  const now = deps.now ?? Date.now;
  const { budgetMs, emailReserveMs = 35_000, signal, detailTabs = 4, emailConcurrency = 10 } = opts;
  const deadline = now() + budgetMs;
  const detailsCutoff = deadline - emailReserveMs;
  const aborted = () => !!signal?.aborted;
  let partial = false;
  const stopDetails = () => {
    if (aborted()) return true;
    if (now() >= detailsCutoff) { partial = true; return true; }
    return false;
  };

  const dedupe = createDeduper();
  const emails = limiter(emailConcurrency);
  let pendingEmails = 0;

  try {
    emit({ type: 'phase', phase: 'listing' });
    const page = await deps.context.newPage();
    let urls: string[];
    try {
      urls = await deps.maps.listPlaces(page as never, query, limit, (n) => emit({ type: 'listed', count: n }), stopDetails);
    } finally {
      await page.close().catch(() => {});
    }
    if (aborted()) return 'aborted';
    emit({ type: 'listed', count: urls.length });

    if (urls.length) {
      emit({ type: 'phase', phase: 'details' });
      let scrapedCount = 0;
      await deps.maps.scrapePlaces(deps.context as never, urls, detailTabs, (p) => {
        scrapedCount++;
        if (!dedupe.isNew(p)) return;
        const place: Place = { ...p, emails: [], emailStatus: 'pending' };
        emit({ type: 'place', place });
        pendingEmails++;
        emails.run(async () => {
          const r = await deps.findEmails(place.website).catch((): CrawlResult => ({ emails: [], status: 'none' }));
          pendingEmails--;
          if (!aborted()) emit({ type: 'email', id: place.id, emails: r.emails, status: r.status });
        });
      }, stopDetails);
      if (scrapedCount < urls.length && !aborted()) partial = true;
    }
    if (aborted()) return 'aborted';

    if (pendingEmails > 0) {
      emit({ type: 'phase', phase: 'emails' });
      const timeLeft = Math.max(0, deadline - now());
      let timer: ReturnType<typeof setTimeout> | undefined;
      const outOfTime = new Promise<'timeout'>((r) => { timer = setTimeout(() => r('timeout'), timeLeft); });
      const onAbort = new Promise<'aborted'>((r) => signal?.addEventListener('abort', () => r('aborted'), { once: true }));
      const result = await Promise.race([emails.drain().then(() => 'drained' as const), outOfTime, onAbort]);
      clearTimeout(timer);
      if (result === 'aborted' || aborted()) return 'aborted';
      if (result === 'timeout') partial = true;
    }

    emit({ type: 'done', partial });
    return 'done';
  } catch (err) {
    if (aborted()) return 'aborted';
    if (err instanceof BlockedError) {
      emit({ type: 'error', code: 'BLOCKED', message: BLOCKED_MESSAGE });
      return 'blocked';
    }
    console.error('[search] failed:', err);
    emit({ type: 'error', code: 'FAILED', message: FAILED_MESSAGE });
    return 'failed';
  }
}
