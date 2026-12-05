import { describe, expect, it } from 'vitest';
import { applyView, paginate } from '@/lib/view';
import type { Place } from '@/lib/types';

const mk = (name: string, emails: string[] = [], website = '', address = ''): Place => ({
  id: name, name, emails, website, address, category: '', phone: '', mapsUrl: '', rating: null, reviews: null, emailStatus: 'none',
});

describe('paginate', () => {
  const rows = Array.from({ length: 45 }, (_, i) => i);
  it('slices pages of 20', () => {
    expect(paginate(rows, 3)).toEqual({ rows: [40, 41, 42, 43, 44], pages: 3, page: 3 });
    expect(paginate(rows, 1).rows).toHaveLength(20);
  });
  it('clamps the page number', () => {
    expect(paginate(rows, 9).page).toBe(3);
    expect(paginate(rows, 0).page).toBe(1);
  });
  it('handles empty lists', () => {
    expect(paginate([], 1)).toEqual({ rows: [], pages: 1, page: 1 });
  });
});

describe('applyView', () => {
  const places = [mk('Sunrise Clinic', ['info@sunrise.com'], 'https://sunrise.com', '1 Main St'), mk('Blue Dental', [], '', '9 Elm Rd'), mk('Core Care', [], 'https://core.com')];
  it('filters by text across name, email and address, case-insensitively', () => {
    expect(applyView(places, { text: 'SUNRISE', onlyEmail: false, onlyWebsite: false }).map((p) => p.name)).toEqual(['Sunrise Clinic']);
    expect(applyView(places, { text: 'elm rd', onlyEmail: false, onlyWebsite: false }).map((p) => p.name)).toEqual(['Blue Dental']);
  });
  it('can require an email or a website', () => {
    expect(applyView(places, { text: '', onlyEmail: true, onlyWebsite: false }).map((p) => p.name)).toEqual(['Sunrise Clinic']);
    expect(applyView(places, { text: '', onlyEmail: false, onlyWebsite: true }).map((p) => p.name)).toEqual(['Sunrise Clinic', 'Core Care']);
  });
});
