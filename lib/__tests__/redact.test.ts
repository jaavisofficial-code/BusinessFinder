import { describe, expect, it } from 'vitest';
import { createRedactor } from '@/lib/redact';
import type { Place, SearchEvent } from '@/lib/types';

const place: Place = {
  id: 'ChIJ_real_id', name: 'Austin Smile Dental', category: 'Dentist', address: '123 Congress Ave, Austin, TX',
  phone: '+1 512-555-0100', website: 'https://austinsmile.com/', mapsUrl: 'https://www.google.com/maps/place/x',
  rating: 4.8, reviews: 210, emails: [], emailStatus: 'pending',
};

describe('createRedactor', () => {
  it('replaces every identifying field and keeps the shape', () => {
    const r = createRedactor();
    const e = r({ type: 'place', place }) as Extract<SearchEvent, { type: 'place' }>;
    const json = JSON.stringify(e);
    for (const secret of ['Austin Smile', 'Congress', '555', 'austinsmile', 'google.com', 'ChIJ']) expect(json).not.toContain(secret);
    expect(e.place).toMatchObject({ category: 'Dentist', rating: 4.8, reviews: 210, emailStatus: 'pending', mapsUrl: '' });
    expect(e.place.name).toHaveLength(place.name.length);
    expect(e.place.website).not.toBe('');
    expect(e.place.phone).not.toBe('');
  });

  it('keeps empty fields empty, so "no website" still shows', () => {
    const e = createRedactor()({ type: 'place', place: { ...place, website: '', phone: '' } }) as Extract<SearchEvent, { type: 'place' }>;
    expect(e.place.website).toBe('');
    expect(e.place.phone).toBe('');
  });

  it('maps email events to the same stand-in id and hides the addresses, keeping the count', () => {
    const r = createRedactor();
    const p = r({ type: 'place', place }) as Extract<SearchEvent, { type: 'place' }>;
    const e = r({ type: 'email', id: place.id, emails: ['info@austinsmile.com', 'hi@austinsmile.com'], status: 'found' }) as Extract<SearchEvent, { type: 'email' }>;
    expect(e.id).toBe(p.place.id);
    expect(e.emails).toHaveLength(2);
    expect(JSON.stringify(e)).not.toContain('austinsmile');
  });

  it('passes other events through untouched', () => {
    const ev: SearchEvent = { type: 'listed', count: 4 };
    expect(createRedactor()(ev)).toBe(ev);
  });
});
