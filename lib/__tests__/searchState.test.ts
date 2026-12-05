import { describe, expect, it } from 'vitest';
import { applyEvent, initialState, splitLines, stopSearch } from '@/lib/searchState';
import type { Place, SearchEvent } from '@/lib/types';

const place = (id: string): Place => ({
  id, name: id, category: '', address: '', phone: '', website: '', mapsUrl: '', rating: null, reviews: null, emails: [], emailStatus: 'pending',
});
const run = (events: SearchEvent[]) => events.reduce(applyEvent, initialState('clinics', 25));

describe('applyEvent', () => {
  it('starts in "starting" with nothing found', () => {
    expect(initialState('clinics', 25)).toMatchObject({ query: 'clinics', limit: 25, status: 'starting', places: [], listed: 0, partial: false });
  });

  it('tracks phases, list count, places and emails', () => {
    const s = run([
      { type: 'phase', phase: 'listing' }, { type: 'listed', count: 2 },
      { type: 'phase', phase: 'details' }, { type: 'place', place: place('a') }, { type: 'place', place: place('b') },
      { type: 'email', id: 'a', emails: ['x@a.com'], status: 'found' },
      { type: 'phase', phase: 'emails' },
      { type: 'email', id: 'b', emails: [], status: 'none' },
    ]);
    expect(s).toMatchObject({ status: 'running', phase: 'emails', listed: 2, emailsChecked: 2 });
    expect(s.places.map((p) => [p.id, p.emailStatus, p.emails])).toEqual([['a', 'found', ['x@a.com']], ['b', 'none', []]]);
  });

  it('finishes, keeping the partial flag', () => {
    expect(run([{ type: 'place', place: place('a') }, { type: 'done', partial: true }])).toMatchObject({ status: 'done', phase: null, partial: true });
  });

  it('marks emails still pending at the end as not found', () => {
    const s = run([{ type: 'place', place: place('a') }, { type: 'done', partial: true }]);
    expect(s.places[0].emailStatus).toBe('none');
  });

  it('records errors and keeps places found so far', () => {
    const s = run([{ type: 'place', place: place('a') }, { type: 'error', code: 'BLOCKED', message: 'busy' }]);
    expect(s).toMatchObject({ status: 'failed', error: { code: 'BLOCKED', message: 'busy' } });
    expect(s.places).toHaveLength(1);
  });

  it('ignores pings and emails for unknown places, and does not mutate the previous state', () => {
    const before = run([{ type: 'place', place: place('a') }]);
    const events: SearchEvent[] = [{ type: 'ping' }, { type: 'email', id: 'zzz', emails: ['q@q.com'], status: 'found' }];
    const after = events.reduce(applyEvent, before);
    expect(after.places).toEqual(before.places);
    applyEvent(before, { type: 'email', id: 'a', emails: ['y@a.com'], status: 'found' });
    expect(before.places[0].emails).toEqual([]);
  });
});

describe('splitLines', () => {
  it('returns complete JSON lines and keeps the unfinished tail', () => {
    const { events, rest } = splitLines('{"type":"ping"}\n{"type":"listed","count":3}\n{"type":"pha');
    expect(events).toEqual([{ type: 'ping' }, { type: 'listed', count: 3 }]);
    expect(rest).toBe('{"type":"pha');
  });
  it('skips blank and malformed lines', () => {
    expect(splitLines('\n\nnot json\n{"type":"ping"}\n').events).toEqual([{ type: 'ping' }]);
  });
});

describe('stopSearch', () => {
  it('marks a running search stopped and settles pending emails', () => {
    const s = stopSearch(run([{ type: 'phase', phase: 'details' }, { type: 'place', place: place('a') }]));
    expect(s).toMatchObject({ status: 'stopped', phase: null });
    expect(s.places[0].emailStatus).toBe('none');
  });
  it('leaves a finished search alone', () => {
    const done = run([{ type: 'done', partial: false }]);
    expect(stopSearch(done)).toBe(done);
  });
});

describe('access', () => {
  it('records preview/full mode, the capped limit and the quota', () => {
    const quota = { used: 30, limit: 100, resetsAt: '2026-12-06T00:00:00Z', timezone: 'UTC' };
    const s = applyEvent(initialState('q', 50), { type: 'access', access: 'full', limit: 30, quota });
    expect(s).toMatchObject({ requested: 50, limit: 30, access: 'full', quota, status: 'starting' });
  });
});
