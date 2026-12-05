import type { BrowserContext } from 'playwright';
import { createDeduper } from '@/lib/dedupe';
import type { JobState, Place } from '@/lib/types';
import type { CrawlResult } from './crawl';
import { BlockedError, type ScrapedPlace } from './maps';

export const COOLDOWN_KEY = 'maps:cooldown';
export const COOLDOWN_SECONDS = 600;
const DETAIL_TABS = 3;
const EMAIL_CONCURRENCY = 8;
const FLUSH_MS = 300;

const BLOCKED_MESSAGE = 'Our search service is busy right now. Please try again in a few minutes.';
const FAILED_MESSAGE = 'Something went wrong while searching. Please try again.';

export type RunDeps = {
  context: Pick<BrowserContext, 'newPage'>;
  redis: { exists(key: string): Promise<number>; set(key: string, v: string, mode: 'EX', secs: number): Promise<unknown> };
  maps: {
    listPlaces(page: never, query: string, limit: number, onProgress: (n: number) => void): Promise<string[]>;
    scrapePlaces(context: never, urls: string[], tabs: number, onPlace: (p: ScrapedPlace) => void): Promise<void>;
  };
  findEmails(website: string): Promise<CrawlResult>;
  getJob(id: string): Promise<JobState | null>;
  updateJob(id: string, patch: (s: JobState) => void): Promise<JobState>;
};

/**
 * The worker owns the job while it runs: state lives here in memory and is written to Redis
 * through one serialized, throttled flusher, so concurrent email results never overwrite each other.
 */
function makeFlusher(id: string, state: JobState, updateJob: RunDeps['updateJob']) {
  let chain: Promise<unknown> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = 0;
  const write = () => {
    const snapshot = structuredClone(state);
    chain = chain
      .then(() => updateJob(id, (s) => {
        s.status = snapshot.status; s.phase = snapshot.phase; s.listed = snapshot.listed;
        s.places = snapshot.places; s.emailsChecked = snapshot.emailsChecked; s.error = snapshot.error;
      }))
      .catch((err) => console.warn(`[worker] could not save job ${id}: ${(err as Error).message}`))
      .finally(() => { last = Date.now(); });
    return chain;
  };
  return {
    soon() {
      if (timer) return;
      timer = setTimeout(() => { timer = null; write(); }, Math.max(0, FLUSH_MS - (Date.now() - last)));
    },
    async now() {
      if (timer) { clearTimeout(timer); timer = null; }
      await write();
    },
  };
}

function emailPool(limit: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  const all: Promise<void>[] = [];
  return {
    run(task: () => Promise<void>) {
      const p = (async () => {
        if (active >= limit) await new Promise<void>((r) => waiting.push(r));
        active++;
        try { await task(); } finally { active--; waiting.shift()?.(); }
      })();
      all.push(p);
    },
    drain: () => Promise.allSettled(all),
  };
}

/** Mark a job failed (e.g. the worker crashed or the browser wouldn't start). Never overrides a finished job. */
export async function markJobFailed(jobId: string, updateJob: RunDeps['updateJob']): Promise<void> {
  await updateJob(jobId, (s) => {
    if (s.status === 'done' || s.status === 'failed') return;
    s.status = 'failed';
    s.phase = null;
    s.error = { code: 'FAILED', message: FAILED_MESSAGE };
  }).catch(() => {}); // expired: nothing to mark
}

export async function runJob(jobId: string, deps: RunDeps): Promise<void> {
  const initial = await deps.getJob(jobId);
  if (!initial || initial.status === 'done' || initial.status === 'failed') return;
  const state: JobState = { ...initial, position: null };
  if (initial.status !== 'queued') {
    // A re-run after the previous worker died mid-job: start over rather than duplicate places.
    Object.assign(state, { places: [], listed: 0, emailsChecked: 0, phase: null, error: null });
  }
  const flush = makeFlusher(jobId, state, deps.updateJob);

  const fail = async (code: 'BLOCKED' | 'FAILED') => {
    state.status = 'failed';
    state.phase = null;
    state.error = { code, message: code === 'BLOCKED' ? BLOCKED_MESSAGE : FAILED_MESSAGE };
    await flush.now();
  };

  if (await deps.redis.exists(COOLDOWN_KEY)) return fail('BLOCKED');

  state.status = 'running';
  state.phase = 'listing';
  await flush.now();

  const dedupe = createDeduper();
  const pool = emailPool(EMAIL_CONCURRENCY);
  const lookupEmails = (place: Place) =>
    pool.run(async () => {
      const r = await deps.findEmails(place.website).catch((): CrawlResult => ({ emails: [], status: 'none' }));
      place.emails = r.emails;
      place.emailStatus = r.status;
      state.emailsChecked++;
      flush.soon();
    });

  let outcome: 'done' | 'BLOCKED' | 'FAILED' = 'done';
  try {
    const page = await deps.context.newPage();
    let urls: string[];
    try {
      urls = await deps.maps.listPlaces(page as never, state.query, state.limit, (n) => { state.listed = n; flush.soon(); });
    } finally {
      await page.close().catch(() => {});
    }
    state.listed = urls.length;

    if (urls.length) {
      state.phase = 'details';
      await flush.now();
      await deps.maps.scrapePlaces(deps.context as never, urls, DETAIL_TABS, (p) => {
        if (!dedupe.isNew(p)) return;
        const place: Place = { ...p, emails: [], emailStatus: 'pending' };
        state.places.push(place);
        flush.soon();
        lookupEmails(place);
      });
    }
  } catch (err) {
    if (err instanceof BlockedError) {
      outcome = 'BLOCKED';
      await deps.redis.set(COOLDOWN_KEY, '1', 'EX', COOLDOWN_SECONDS);
    } else {
      outcome = 'FAILED';
      console.error(`[worker] job ${jobId} failed:`, err);
    }
  }

  if (state.places.some((p) => p.emailStatus === 'pending')) {
    state.phase = 'emails';
    await flush.now();
  }
  await pool.drain();

  if (outcome !== 'done') return fail(outcome);
  state.status = 'done';
  state.phase = null;
  await flush.now();
}
