import type { Place, SearchEvent } from './types';

// Stand-in text for signed-out previews. The real values never leave the server,
// so the blur can't be undone with the browser's developer tools.
const FILLER = 'loremipsumdolorsitametconsecteturadipiscingelitseddoeiusmodtemporincididunt';

/** Same length and word shape as the original, different letters. */
function filler(text: string, seed: number): string {
  let i = seed;
  return text.replace(/[^\s,.-]/g, (ch) => {
    const c = FILLER[i++ % FILLER.length];
    return /[A-Z]/.test(ch) ? c.toUpperCase() : /\d/.test(ch) ? String(i % 10) : c;
  });
}

/** Returns a function that turns real search events into preview events. One per search. */
export function createRedactor() {
  const ids = new Map<string, string>();
  const idFor = (real: string) => {
    let id = ids.get(real);
    if (!id) ids.set(real, (id = `preview-${ids.size + 1}`));
    return id;
  };
  const fakeEmail = (n: number) => `${filler('contact', n)}@${filler('example', n + 3)}.com`;

  const place = (p: Place, n: number): Place => ({
    ...p,
    id: idFor(p.id),
    name: filler(p.name, n * 7),
    address: filler(p.address, n * 11),
    phone: p.phone ? '+1 000-000-0000' : '',
    website: p.website ? `https://${filler('website', n * 5)}.com` : '',
    mapsUrl: '',
    emails: p.emails.map((_, i) => fakeEmail(n + i)),
  });

  return (e: SearchEvent): SearchEvent => {
    if (e.type === 'place') return { type: 'place', place: place(e.place, ids.size + 1) };
    if (e.type === 'email') return { ...e, id: idFor(e.id), emails: e.emails.map((_, i) => fakeEmail(ids.size + i)) };
    return e;
  };
}
