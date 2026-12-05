import { expect, it } from 'vitest';
import { createDeduper } from '@/lib/dedupe';

it('dedupes by id, domain and normalised name; social domains never collide', () => {
  const d = createDeduper();
  expect(d.isNew({ id: 'A', website: 'https://www.acme.com/', name: 'Acme' })).toBe(true);
  expect(d.isNew({ id: 'A', website: '', name: 'Totally different' })).toBe(false);
  expect(d.isNew({ id: 'B', website: 'https://acme.com/about', name: 'Other' })).toBe(false);
  expect(d.isNew({ id: 'C', website: '', name: 'ACME!' })).toBe(false);
  expect(d.isNew({ id: 'D', website: 'https://facebook.com/x', name: 'X' })).toBe(true);
  expect(d.isNew({ id: 'E', website: 'https://facebook.com/y', name: 'Y' })).toBe(true);
  expect(d.isNew({ id: '', website: '', name: 'Fresh Co' })).toBe(true);
});
