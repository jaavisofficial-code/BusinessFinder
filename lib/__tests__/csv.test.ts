import { expect, it } from 'vitest';
import { toCsv } from '@/lib/csv';
import type { Place } from '@/lib/types';

const place: Place = {
  id: '1', name: 'Acme', category: 'Clinic', address: 'x', phone: '+1 555', website: 'https://acme.com',
  mapsUrl: 'https://maps', rating: 4.5, reviews: 12, emails: [], emailStatus: 'none',
};

it('writes a BOM + header and escapes quotes, commas, newlines and formulas', () => {
  const csv = toCsv([{ ...place, name: '=HYPERLINK("x")', address: '1 Main St, "Suite" 2\nTX', emails: ['a@x.com', 'b@x.com'] }]);
  expect(csv.startsWith('\uFEFFName,Email,Website,Phone,Address,Category,Rating,Reviews,Map link\r\n')).toBe(true);
  expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  expect(csv).toContain('"1 Main St, ""Suite"" 2\nTX"');
  expect(csv).toContain('"a@x.com; b@x.com"');
});

it('keeps a leading + on phone numbers', () => {
  const csv = toCsv([place]);
  expect(csv).toContain('"+1 555"');
  expect(csv).toContain('"4.5","12"');
});

it('writes empty strings for null rating/reviews', () => {
  const csv = toCsv([{ ...place, rating: null, reviews: null }]);
  expect(csv).toContain('"",""');
});

it('keeps phone numbers as text so Excel shows the + and leading zeros (review I3)', () => {
  const csv = toCsv([{ ...place, phone: '+17135550100' }, { ...place, phone: '02075550100' }]);
  expect(csv).toContain('"=""+17135550100"""');
  expect(csv).toContain('"=""02075550100"""');
});

it('neutralises +/- formula payloads but leaves plain numbers alone (review I3)', () => {
  const csv = toCsv([{ ...place, name: '-1+1+cmd|\' /C calc\'!A0', category: '+1+HYPERLINK("x")', rating: -1 }]);
  expect(csv).toContain(`"'-1+1+cmd|' /C calc'!A0"`);
  expect(csv).toContain(`"'+1+HYPERLINK(""x"")"`);
  expect(csv).toContain('"-1"');
});
