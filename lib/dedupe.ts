import { domainOf, isSocial } from './emails';
import type { Place } from './types';

const normName = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Same rules as the CLI scraper: id, non-social website domain, or normalised name. */
export function createDeduper() {
  const ids = new Set<string>();
  const domains = new Set<string>();
  const names = new Set<string>();
  return {
    isNew(p: Pick<Place, 'id' | 'website' | 'name'>): boolean {
      const d = p.website && !isSocial(p.website) ? domainOf(p.website) : '';
      const n = normName(p.name);
      if ((p.id && ids.has(p.id)) || (d && domains.has(d)) || (n && names.has(n))) return false;
      if (p.id) ids.add(p.id);
      if (d) domains.add(d);
      if (n) names.add(n);
      return true;
    },
  };
}
