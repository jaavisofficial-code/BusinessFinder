import { beforeEach, describe, expect, it } from 'vitest';
import { makeJobs, normalizeQuery } from '@/lib/jobs';
import { FakeRedis } from './fakeRedis';

let r: FakeRedis;
let added: string[];
let failAdd = false;
let jobs: ReturnType<typeof makeJobs>;
beforeEach(() => {
  r = new FakeRedis();
  added = [];
  const queue = {
    add: async (_n: string, data: { jobId: string }) => { if (failAdd) { failAdd = false; throw new Error('redis down'); } added.push(data.jobId); },
    waitingIds: async () => [...added],
  };
  jobs = makeJobs({ redis: r as never, queue, now: () => r.now() });
});

describe('normalizeQuery', () => {
  it('trims, collapses whitespace and lowercases', () => {
    expect(normalizeQuery('  Clinics   in USA ')).toBe('clinics in usa');
  });
});

describe('createOrReuseJob', () => {
  it('creates a queued job and enqueues it', async () => {
    const res = await jobs.createOrReuseJob('Dentists in Austin', 25, '1.1.1.1');
    if (!('jobId' in res)) throw new Error('expected job');
    expect(res.cached).toBe(false);
    expect(added).toEqual([res.jobId]);
    const s = await jobs.getJob(res.jobId);
    expect(s).toMatchObject({ status: 'queued', places: [], query: 'Dentists in Austin', limit: 25, position: 1, version: 0 });
    expect(await r.ttl(`job:${res.jobId}`)).toBe(3600);
  });

  it('reuses a job for the same normalised query and limit', async () => {
    const a = await jobs.createOrReuseJob('Dentists in Austin', 25, '1.1.1.1');
    const b = await jobs.createOrReuseJob('  dentists   IN austin ', 25, '2.2.2.2');
    expect(b).toEqual({ jobId: (a as { jobId: string }).jobId, cached: true });
    const c = await jobs.createOrReuseJob('Dentists in Austin', 50, '1.1.1.1');
    expect((c as { cached: boolean }).cached).toBe(false);
  });

  it('does not reuse a failed job', async () => {
    const a = (await jobs.createOrReuseJob('Dentists in Austin', 25, 'ip')) as { jobId: string };
    await jobs.updateJob(a.jobId, (s) => { s.status = 'failed'; });
    const b = (await jobs.createOrReuseJob('Dentists in Austin', 25, 'ip')) as { jobId: string; cached: boolean };
    expect(b.cached).toBe(false);
    expect(b.jobId).not.toBe(a.jobId);
  });

  it('rate-limits the 6th new search per IP, and cache hits are free', async () => {
    for (let i = 0; i < 5; i++) expect('jobId' in (await jobs.createOrReuseJob(`query number ${i}`, 10, 'ip'))).toBe(true);
    expect('jobId' in (await jobs.createOrReuseJob('query number 0', 10, 'ip'))).toBe(true); // cached
    const res = await jobs.createOrReuseJob('query number 6', 10, 'ip');
    expect(res).toMatchObject({ error: 'RATE_LIMITED' });
    expect((res as { retryAfter: number }).retryAfter).toBeGreaterThan(0);
    expect('jobId' in (await jobs.createOrReuseJob('query number 6', 10, 'other-ip'))).toBe(true);
  });

  it('rejects invalid input', async () => {
    expect(await jobs.createOrReuseJob('dentists', 37, 'ip')).toEqual({ error: 'INVALID' });
    expect(await jobs.createOrReuseJob(' a ', 10, 'ip')).toEqual({ error: 'INVALID' });
    expect(await jobs.createOrReuseJob('x'.repeat(121), 10, 'ip')).toEqual({ error: 'INVALID' });
  });
});

describe('getJob / updateJob', () => {
  it('returns null for unknown ids', async () => {
    expect(await jobs.getJob('nope')).toBeNull();
  });

  it('bumps version and keeps the original TTL', async () => {
    const { jobId } = (await jobs.createOrReuseJob('Dentists in Austin', 25, 'ip')) as { jobId: string };
    const base = r.now();
    r.now = () => base + 100_000;
    const s = await jobs.updateJob(jobId, (st) => { st.status = 'running'; });
    expect(s.version).toBe(1);
    expect(s.position).toBeNull();
    expect(await r.ttl(`job:${jobId}`)).toBeLessThanOrEqual(3500);
  });

  it('reports queue position only while queued', async () => {
    const a = (await jobs.createOrReuseJob('first query', 10, 'ip')) as { jobId: string };
    const b = (await jobs.createOrReuseJob('second query', 10, 'ip')) as { jobId: string };
    expect((await jobs.getJob(b.jobId))!.position).toBe(2);
    added.shift();
    await jobs.updateJob(a.jobId, (s) => { s.status = 'running'; });
    expect((await jobs.getJob(a.jobId))!.position).toBeNull();
    expect((await jobs.getJob(b.jobId))!.position).toBe(1);
  });
});

describe('never hands out a stuck job (review I4/I5)', () => {
  const create = async (q = 'Dentists in Austin') => (await jobs.createOrReuseJob(q, 25, 'ip')) as { jobId: string; cached: boolean };

  it('reuses a running job that is still making progress', async () => {
    const a = await create();
    await jobs.updateJob(a.jobId, (s) => { s.status = 'running'; });
    const base = r.now();
    r.now = () => base + 60_000;
    await jobs.updateJob(a.jobId, (s) => { s.listed = 3; });
    r.now = () => base + 100_000;
    expect(await create()).toEqual({ jobId: a.jobId, cached: true });
  });

  it('does not reuse a running job that stopped updating for 2 minutes', async () => {
    const a = await create();
    await jobs.updateJob(a.jobId, (s) => { s.status = 'running'; });
    const base = r.now();
    r.now = () => base + 121_000;
    const b = await create();
    expect(b.cached).toBe(false);
    expect(b.jobId).not.toBe(a.jobId);
  });

  it('does not reuse a queued job that left the queue without starting', async () => {
    await create();
    added.length = 0; // e.g. the worker crashed before writing any state
    const base = r.now();
    r.now = () => base + 60_000;
    expect((await create()).cached).toBe(false);
  });

  it('records updatedAt on every write', async () => {
    const a = await create();
    const base = r.now();
    r.now = () => base + 5_000;
    expect((await jobs.updateJob(a.jobId, () => {})).updatedAt).toBe(base + 5_000);
  });

  it('leaves no dead cache entry when enqueueing fails', async () => {
    failAdd = true;
    await expect(create()).rejects.toThrow('redis down');
    const b = await create();
    expect(b.cached).toBe(false);
    expect(added).toEqual([b.jobId]);
  });
});
