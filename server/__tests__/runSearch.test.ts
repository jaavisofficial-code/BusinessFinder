import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runSearch, type SearchDeps } from '@/server/runSearch';
import { BlockedError, type ScrapedPlace } from '@/server/maps';
import type { SearchEvent } from '@/lib/types';

const sp = (id: string, name: string, website = ''): ScrapedPlace => ({
  id, name, website, category: 'Clinic', address: 'addr', phone: '1', mapsUrl: 'https://maps/' + id, rating: 4, reviews: 3,
});

let events: SearchEvent[];
let deps: SearchDeps;
let listed: string[];
let scraped: ScrapedPlace[];
const emit = (e: SearchEvent) => events.push(e);
const types = () => events.map((e) => e.type + ('phase' in e ? ':' + e.phase : ''));

beforeEach(() => {
  events = [];
  listed = ['u1', 'u2', 'u3'];
  scraped = [sp('A', 'Acme', 'https://acme.com'), sp('B', 'ACME', ''), sp('C', 'Beta', 'https://beta.com')];
  deps = {
    context: { newPage: async () => ({ close: async () => {} }) } as never,
    maps: {
      listPlaces: vi.fn(async (_p, _q, _l, onProgress) => { onProgress(listed.length); return listed; }),
      scrapePlaces: vi.fn(async (_c, urls: string[], _t, onPlace, shouldStop: () => boolean) => {
        for (let i = 0; i < urls.length && !shouldStop(); i++) onPlace(scraped[i]);
      }),
    },
    findEmails: vi.fn(async (site: string) => (site.includes('acme') ? { status: 'found' as const, emails: ['hi@acme.com'] } : { status: 'none' as const, emails: [] })),
  };
});

describe('runSearch', () => {
  it('streams phases, deduped places and emails, then done', async () => {
    expect(await runSearch('clinics', 10, deps, emit, { budgetMs: 60_000 })).toBe('done');
    expect(types()[0]).toBe('phase:listing');
    expect(events.filter((e) => e.type === 'place').map((e) => (e as { place: { name: string } }).place.name)).toEqual(['Acme', 'Beta']);
    expect(events.filter((e) => e.type === 'email')).toHaveLength(2);
    expect(events.find((e) => e.type === 'email' && e.id === 'A')).toMatchObject({ emails: ['hi@acme.com'], status: 'found' });
    expect(events.at(-1)).toEqual({ type: 'done', partial: false });
    expect(types()).toContain('phase:details');
  });

  it('places start with emailStatus pending', async () => {
    await runSearch('clinics', 10, deps, emit, { budgetMs: 60_000 });
    expect(events.find((e) => e.type === 'place')).toMatchObject({ place: { emailStatus: 'pending', emails: [] } });
  });

  it('reports BLOCKED and keeps what was already streamed', async () => {
    deps.maps.scrapePlaces = vi.fn(async (_c, _u, _t, onPlace) => { onPlace(scraped[0]); throw new BlockedError(); });
    expect(await runSearch('clinics', 10, deps, emit, { budgetMs: 60_000 })).toBe('blocked');
    expect(events.filter((e) => e.type === 'place')).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ type: 'error', code: 'BLOCKED' });
  });

  it('reports other failures as FAILED', async () => {
    deps.maps.listPlaces = vi.fn(async () => { throw new Error('boom'); });
    expect(await runSearch('clinics', 10, deps, emit, { budgetMs: 60_000 })).toBe('failed');
    expect(events.at(-1)).toMatchObject({ type: 'error', code: 'FAILED' });
  });

  it('finishes with no places when nothing is found', async () => {
    listed = [];
    await runSearch('clinics', 10, deps, emit, { budgetMs: 60_000 });
    expect(deps.maps.scrapePlaces).not.toHaveBeenCalled();
    expect(events.at(-1)).toEqual({ type: 'done', partial: false });
  });

  it('stops collecting details when its time is up and says the result is partial', async () => {
    let t = 0;
    deps.now = () => t;
    deps.maps.scrapePlaces = vi.fn(async (_c, urls: string[], _t, onPlace, shouldStop: () => boolean) => {
      for (let i = 0; i < urls.length && !shouldStop(); i++) { onPlace(scraped[i]); t += 30_000; }
    });
    await runSearch('clinics', 10, deps, emit, { budgetMs: 60_000, emailReserveMs: 20_000 });
    // cutoff = 60s - 20s = 40s: A at t=0, B (duplicate) at t=30s, then time is up before C
    expect(events.filter((e) => e.type === 'place')).toHaveLength(1);
    expect(events.at(-1)).toEqual({ type: 'done', partial: true });
  });

  it('does not wait past the deadline for slow email lookups', async () => {
    deps.findEmails = vi.fn(() => new Promise<never>(() => {}));
    const t0 = Date.now();
    await runSearch('clinics', 10, deps, emit, { budgetMs: 150, emailReserveMs: 100 });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(events.at(-1)).toEqual({ type: 'done', partial: true });
  });

  it('stops quietly when the visitor disconnects', async () => {
    const ac = new AbortController();
    deps.maps.scrapePlaces = vi.fn(async (_c, urls: string[], _t, onPlace, shouldStop: () => boolean) => {
      onPlace(scraped[0]); ac.abort();
      for (let i = 1; i < urls.length && !shouldStop(); i++) onPlace(scraped[i]);
    });
    expect(await runSearch('clinics', 10, deps, emit, { budgetMs: 60_000, signal: ac.signal })).toBe('aborted');
    expect(events.filter((e) => e.type === 'place')).toHaveLength(1);
    expect(events.some((e) => e.type === 'done' || e.type === 'error')).toBe(false);
  });
});
