import { randomBytes } from 'node:crypto';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { redis } from './redis';
import { JOB_TTL_SECONDS, LIMIT_OPTIONS, type JobState } from './types';

export const QUEUE_NAME = 'searches';
export const RATE_LIMIT = 5;
export const RATE_WINDOW_SECONDS = 600;
/** A running job with no write for this long is treated as dead (its worker crashed). */
export const STALE_MS = 120_000;
/** A queued job that isn't in the queue anymore gets this long to show its first write. */
const START_GRACE_MS = 30_000;

type RedisLike = Pick<Redis, 'get' | 'set' | 'incr' | 'expire' | 'ttl' | 'del'>;
export type QueuePort = {
  add(name: string, data: { jobId: string }): Promise<unknown>;
  /** Ids of waiting jobs, next-to-run first. */
  waitingIds(): Promise<string[]>;
};
export type CreateResult =
  | { jobId: string; cached: boolean }
  | { error: 'RATE_LIMITED'; retryAfter: number }
  | { error: 'INVALID' };

export const normalizeQuery = (q: string) => q.trim().replace(/\s+/g, ' ').toLowerCase();
const jobKey = (id: string) => `job:${id}`;

export function makeJobs({ redis: r, queue, now = Date.now }: { redis: RedisLike; queue: QueuePort; now?: () => number }) {
  async function read(id: string): Promise<JobState | null> {
    const raw = await r.get(jobKey(id));
    return raw ? (JSON.parse(raw) as JobState) : null;
  }

  async function getJob(id: string): Promise<JobState | null> {
    const s = await read(id);
    if (!s) return null;
    if (s.status === 'queued') {
      const idx = (await queue.waitingIds()).indexOf(id);
      s.position = idx >= 0 ? idx + 1 : 1;
    } else {
      s.position = null;
    }
    return s;
  }

  /** Read-modify-write. Only the worker writes a running job, so no locking. */
  async function updateJob(id: string, patch: (s: JobState) => void): Promise<JobState> {
    const s = await read(id);
    if (!s) throw new Error(`job ${id} expired`);
    patch(s);
    s.version++;
    s.updatedAt = now();
    s.position = null;
    await r.set(jobKey(id), JSON.stringify(s), 'KEEPTTL');
    return s;
  }

  /** Done, or still genuinely in progress — never hand out a job whose worker died. */
  async function isAlive(s: JobState): Promise<boolean> {
    if (s.status === 'done') return true;
    if (s.status === 'failed') return false;
    if (s.status === 'running') return now() - s.updatedAt < STALE_MS;
    return now() - s.createdAt < START_GRACE_MS || (await queue.waitingIds()).includes(s.id);
  }

  async function createOrReuseJob(query: string, limit: number, ip: string): Promise<CreateResult> {
    const q = query.trim().replace(/\s+/g, ' ');
    if (q.length < 2 || q.length > 120 || !(LIMIT_OPTIONS as readonly number[]).includes(limit)) return { error: 'INVALID' };

    const cacheKey = `cache:${normalizeQuery(q)}:${limit}`;
    const cachedId = await r.get(cacheKey);
    if (cachedId) {
      const s = await read(cachedId);
      if (s && (await isAlive(s))) return { jobId: cachedId, cached: true };
    }

    const rlKey = `rl:${ip}`;
    const count = await r.incr(rlKey);
    if (count === 1) await r.expire(rlKey, RATE_WINDOW_SECONDS);
    if (count > RATE_LIMIT) {
      const ttl = await r.ttl(rlKey);
      return { error: 'RATE_LIMITED', retryAfter: ttl > 0 ? ttl : RATE_WINDOW_SECONDS };
    }

    const id = randomBytes(9).toString('base64url');
    const state: JobState = {
      id, query: q, limit, status: 'queued', position: null, phase: null, listed: 0,
      places: [], emailsChecked: 0, error: null, version: 0, createdAt: now(), updatedAt: now(),
    };
    await r.set(jobKey(id), JSON.stringify(state), 'EX', JOB_TTL_SECONDS);
    try {
      await queue.add('search', { jobId: id });
    } catch (err) {
      await r.del(jobKey(id)).catch(() => 0);
      throw err;
    }
    // Only cache a job that is really on the queue.
    await r.set(cacheKey, id, 'EX', JOB_TTL_SECONDS);
    return { jobId: id, cached: false };
  }

  return { createOrReuseJob, getJob, updateJob };
}

// ---- Real Redis + BullMQ wiring --------------------------------------------------------------
const g = globalThis as unknown as { __leadfinderQueue?: Queue; __leadfinderJobs?: ReturnType<typeof makeJobs> };

export function searchQueue(): Queue {
  g.__leadfinderQueue ??= new Queue(QUEUE_NAME, {
    connection: redis(),
    defaultJobOptions: { attempts: 1, removeOnComplete: { age: JOB_TTL_SECONDS }, removeOnFail: { age: JOB_TTL_SECONDS } },
  });
  return g.__leadfinderQueue;
}

function jobs() {
  g.__leadfinderJobs ??= makeJobs({
    redis: redis(),
    queue: {
      add: (name, data) => searchQueue().add(name, data, { jobId: data.jobId }),
      waitingIds: async () => (await searchQueue().getJobs(['waiting', 'prioritized'], 0, -1, true)).map((j) => j.id ?? ''),
    },
  });
  return g.__leadfinderJobs;
}

export const createOrReuseJob = (query: string, limit: number, ip: string) => jobs().createOrReuseJob(query, limit, ip);
export const getJob = (id: string) => jobs().getJob(id);
export const updateJob = (id: string, patch: (s: JobState) => void) => jobs().updateJob(id, patch);
