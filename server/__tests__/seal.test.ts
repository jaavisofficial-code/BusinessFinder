import { describe, expect, it } from 'vitest';
import { openResults, sealResults } from '@/server/seal';
import type { Place } from '@/lib/types';

const place = (id: string): Place => ({
  id, name: `Biz ${id}`, category: 'Cafe', address: '1 Main St', phone: '+1 555', website: 'https://biz.example',
  mapsUrl: 'https://maps.example/' + id, rating: 4.5, reviews: 10, emails: ['hi@biz.example'], emailStatus: 'found',
});
const SECRET = 'test-secret-key';

describe('sealResults / openResults', () => {
  it('round-trips the results and query', () => {
    const token = sealResults({ query: 'cafes in Lahore', requested: 25, places: [place('a'), place('b')] }, SECRET, 1_000);
    expect(openResults(token, SECRET, 2_000)).toEqual({ query: 'cafes in Lahore', requested: 25, places: [place('a'), place('b')] });
  });

  it('does not reveal anything readable', () => {
    const token = sealResults({ query: 'q', requested: 10, places: [place('a')] }, SECRET);
    expect(token).not.toMatch(/Biz|biz\.example|Main St/);
  });

  it('rejects a tampered token, the wrong key, and an expired token', () => {
    const token = sealResults({ query: 'q', requested: 10, places: [place('a')] }, SECRET, 0);
    const flipped = token.slice(0, -3) + (token.at(-3) === 'A' ? 'B' : 'A') + token.slice(-2);
    expect(openResults(flipped, SECRET, 1)).toBeNull();
    expect(openResults(token, 'other-secret', 1)).toBeNull();
    expect(openResults(token, SECRET, 2 * 60 * 60_000)).toBeNull();
    expect(openResults('garbage', SECRET, 1)).toBeNull();
  });
});
