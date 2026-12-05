import { expect, it } from 'vitest';
import { clientIp } from '@/lib/ip';

const h = (o: Record<string, string>) => new Headers(o);

it('uses the address added by our own reverse proxy, not one the client sent (review I6)', () => {
  expect(clientIp(h({ 'x-forwarded-for': '6.6.6.6, 203.0.113.9' }))).toBe('203.0.113.9');
  expect(clientIp(h({ 'x-forwarded-for': '203.0.113.9' }))).toBe('203.0.113.9');
});

it('falls back to x-real-ip, then a shared bucket', () => {
  expect(clientIp(h({ 'x-real-ip': '198.51.100.4' }))).toBe('198.51.100.4');
  expect(clientIp(h({}))).toBe('local');
});
