import type { Place, SearchEvent, SearchState } from './types';

export function initialState(query: string, limit: number): SearchState {
  return { query, requested: limit, limit, access: null, quota: null, status: 'starting', phase: null, listed: 0, places: [], emailsChecked: 0, error: null, partial: false, sealed: null };
}

/** Pending emails can't change once the search has ended: show them as "none found". */
const settle = (places: Place[]) => places.map((p) => (p.emailStatus === 'pending' ? { ...p, emailStatus: 'none' as const } : p));

/** Pure reducer: the browser rebuilds the search from the server's event stream. */
export function applyEvent(s: SearchState, e: SearchEvent): SearchState {
  switch (e.type) {
    case 'sealed':
      return { ...s, sealed: e.token };
    case 'access':
      return { ...s, access: e.access, limit: e.limit, quota: e.quota };
    case 'phase':
      return { ...s, status: 'running', phase: e.phase };
    case 'listed':
      return { ...s, status: 'running', listed: e.count };
    case 'place':
      return { ...s, status: 'running', places: [...s.places, e.place] };
    case 'email': {
      if (!s.places.some((p) => p.id === e.id)) return s;
      return {
        ...s,
        emailsChecked: s.emailsChecked + 1,
        places: s.places.map((p) => (p.id === e.id ? { ...p, emails: e.emails, emailStatus: e.status } : p)),
      };
    }
    case 'done':
      return { ...s, status: 'done', phase: null, partial: e.partial, places: settle(s.places) };
    case 'error':
      return { ...s, status: 'failed', phase: null, error: { code: e.code, message: e.message }, places: settle(s.places) };
    default:
      return s;
  }
}

/** Split an NDJSON buffer into parsed events plus the unfinished last line. */
export function splitLines(buffer: string): { events: SearchEvent[]; rest: string } {
  const lines = buffer.split('\n');
  const rest = lines.pop() ?? '';
  const events: SearchEvent[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try { events.push(JSON.parse(line) as SearchEvent); } catch { /* skip a corrupt line */ }
  }
  return { events, rest };
}

/** The visitor pressed Stop: keep what was found, end the search. */
export function stopSearch(s: SearchState): SearchState {
  if (s.status !== 'starting' && s.status !== 'running') return s;
  return { ...s, status: 'stopped', phase: null, places: settle(s.places) };
}
