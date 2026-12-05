import { Redis } from 'ioredis';

const url = () => process.env.REDIS_URL || 'redis://localhost:6379';

/**
 * web: fail fast when Redis is down, so the page shows an error instead of hanging.
 * worker: BullMQ workers need maxRetriesPerRequest = null and should wait for Redis to come back.
 */
export function createRedis(redisUrl: string, role: 'web' | 'worker'): Redis {
  if (role === 'worker') return new Redis(redisUrl, { maxRetriesPerRequest: null });
  return new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy: (times) => Math.min(times * 300, 3000),
  });
}

const g = globalThis as unknown as { __leadfinderRedis?: Redis };

/** Shared fail-fast connection (survives Next.js dev hot reloads). */
export function redis(): Redis {
  if (!g.__leadfinderRedis) {
    g.__leadfinderRedis = createRedis(url(), 'web');
    g.__leadfinderRedis.on('error', (err) => console.error(`[redis] ${err.message || err}`));
  }
  return g.__leadfinderRedis;
}

export const redisUrl = url;
