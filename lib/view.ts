import type { Place } from './types';

export const PAGE_SIZE = 20;
export type ViewOptions = { text: string; onlyEmail: boolean; onlyWebsite: boolean };

export function applyView(places: Place[], v: ViewOptions): Place[] {
  const q = v.text.trim().toLowerCase();
  return places.filter((p) => {
    if (v.onlyEmail && !p.emails.length) return false;
    if (v.onlyWebsite && !p.website) return false;
    if (!q) return true;
    return [p.name, p.address, p.category, p.website, p.phone, ...p.emails].some((s) => s.toLowerCase().includes(q));
  });
}

export function paginate<T>(rows: T[], page: number, size = PAGE_SIZE): { rows: T[]; pages: number; page: number } {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { rows: rows.slice((p - 1) * size, p * size), pages, page: p };
}
