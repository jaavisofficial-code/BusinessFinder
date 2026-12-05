import { beforeEach, describe, expect, it, vi } from 'vitest';
import { markJobFailed, runJob, type RunDeps } from '@/worker/runJob';
import { BlockedError, type ScrapedPlace } from '@/worker/maps';
import type { JobState } from '@/lib/types';
import { FakeRedis } from '@/lib/__tests__/fakeRedis';

const sp = (id: string, name: string, website = ''): ScrapedPlace => ({
  id, name, website, category: 'Clinic', address: 'addr', phone: '1', mapsUrl: `https://www.google.com/maps/place/?q=place_id:${id}`, rating: 4, reviews: 3,
});

let store: Map<string, JobState>;
let redis: FakeRedis;
let deps: RunDeps;
let listed: string[];
let scraped: ScrapedPlace[];
let blockAfter: number | null;

beforeEach(() => {
  store = new Map();
  store.set('j1', { id: 'j1', query: 'clinics', limit: 10, status: 'queued', position: null, phase: null, listed: 0, places: [], emailsChecked: 0, error: null, version: 0, createdAt: 0, updatedAt: 0 });
  redis = new FakeRedis();
  listed = ['u1', 'u2', 'u3'];
  scraped = [sp('A', 'Acme', 'https://acme.com'), sp('B', 'ACME', ''), sp('C', 'Beta', 'https://beta.com')];
  blockAfter = null;
  deps = {
    context: { newPage: async () => ({ close: async () => {} }) } as never,
    redis: redis as never,
    maps: {
      listPlaces: vi.fn(async (_p, _q, _l, onProgress) => { onProgress(listed.length); return listed; }),
      scrapePlaces: vi.fn(async (_c, urls: string[], _t, onPlace) => {
        for (let i = 0; i < urls.length; i++) {
          if (blockAfter !== null && i >= blockAfter) throw new BlockedError();
          onPlace(scraped[i]);
        }
      }),
    },
    findEmails: vi.fn(async (site: string) => (site.includes('acme') ? { status: 'found' as const, emails: ['hi@acme.com'] } : site ? { status: 'none' as const, emails: [] } : { status: 'skipped' as const, emails: [] })),
    getJob: async (id) => structuredClone(store.get(id) ?? null),
    updateJob: async (id, patch) => { if (!store.has(id)) throw new Error('expired'); const s = structuredClone(store.get(id)!); patch(s); s.version++; store.set(id, s); return s; },
  };
});

describe('runJob', () => {
  it('lists, scrapes, dedupes and finds emails', async () => {
    await runJob('j1', deps);
    const s = store.get('j1')!;
    expect(s.status).toBe('done');
    expect(s.phase).toBeNull();
    expect(s.listed).toBe(3);
    expect(s.places.map((p) => p.name)).toEqual(['Acme', 'Beta']);
    expect(s.places[0]).toMatchObject({ emails: ['hi@acme.com'], emailStatus: 'found' });
    expect(s.places[1]).toMatchObject({ emails: [], emailStatus: 'none' });
    expect(s.emailsChecked).toBe(2);
    expect(s.places.every((p) => p.emailStatus !== 'pending')).toBe(true);
  });

  it('keeps found places and sets a cooldown when Google blocks', async () => {
    blockAfter = 1;
    await runJob('j1', deps);
    const s = store.get('j1')!;
    expect(s.status).toBe('failed');
    expect(s.error?.code).toBe('BLOCKED');
    expect(s.places).toHaveLength(1);
    expect(s.places[0].emailStatus).toBe('found'); // email work in flight still completes
    expect(await redis.ttl('maps:cooldown')).toBe(600);
  });

  it('fails fast during a cooldown without touching Maps', async () => {
    await redis.set('maps:cooldown', '1', 'EX', 600);
    await runJob('j1', deps);
    expect(store.get('j1')!).toMatchObject({ status: 'failed', error: { code: 'BLOCKED' } });
    expect(deps.maps.listPlaces).not.toHaveBeenCalled();
  });

  it('finishes done with no places when Maps finds nothing', async () => {
    listed = [];
    await runJob('j1', deps);
    expect(store.get('j1')!).toMatchObject({ status: 'done', places: [], listed: 0 });
    expect(deps.maps.scrapePlaces).not.toHaveBeenCalled();
  });

  it('reports other errors as FAILED and keeps partial results', async () => {
    deps.maps.scrapePlaces = vi.fn(async (_c, _u, _t, onPlace) => { onPlace(scraped[0]); throw new Error('boom'); });
    await runJob('j1', deps);
    expect(store.get('j1')!).toMatchObject({ status: 'failed', error: { code: 'FAILED' } });
    expect(store.get('j1')!.places).toHaveLength(1);
  });

  it('does nothing if the job already expired', async () => {
    store.delete('j1');
    await expect(runJob('j1', deps)).resolves.toBeUndefined();
    expect(deps.maps.listPlaces).not.toHaveBeenCalled();
  });
});

describe('recovering from crashes (review I4)', () => {
  it('starts fresh when a stalled job is re-run, without duplicating places', async () => {
    const s = store.get('j1')!;
    store.set('j1', { ...s, status: 'running', listed: 3, emailsChecked: 1, places: [{ ...sp('A', 'Acme', 'https://acme.com'), emails: [], emailStatus: 'pending' }] });
    await runJob('j1', deps);
    expect(store.get('j1')!.places.map((p) => p.name)).toEqual(['Acme', 'Beta']);
    expect(store.get('j1')!.emailsChecked).toBe(2);
  });

  it('leaves finished jobs alone', async () => {
    store.set('j1', { ...store.get('j1')!, status: 'done' });
    await runJob('j1', deps);
    expect(deps.maps.listPlaces).not.toHaveBeenCalled();
  });

  it('markJobFailed fails an unfinished job but never a done one', async () => {
    await markJobFailed('j1', deps.updateJob);
    expect(store.get('j1')!).toMatchObject({ status: 'failed', error: { code: 'FAILED' } });
    store.set('j1', { ...store.get('j1')!, status: 'done', error: null });
    await markJobFailed('j1', deps.updateJob);
    expect(store.get('j1')!.status).toBe('done');
  });

  it('markJobFailed ignores expired jobs', async () => {
    store.delete('j1');
    await expect(markJobFailed('j1', deps.updateJob)).resolves.toBeUndefined();
  });
});
