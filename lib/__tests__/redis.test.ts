import { expect, it } from 'vitest';
import { createRedis } from '@/lib/redis';

it('web connections fail fast when Redis is down instead of hanging', async () => {
  const r = createRedis('redis://127.0.0.1:1', 'web');
  r.on('error', () => {});
  const t0 = Date.now();
  await expect(r.get('x')).rejects.toThrow();
  expect(Date.now() - t0).toBeLessThan(3000);
  r.disconnect();
}, 10_000);
