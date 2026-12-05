// Search worker: `npm run worker`. Run several (docker compose --scale worker=N) to handle more users.
import { Worker } from 'bullmq';
import type { Browser } from 'playwright';
import { getJob, QUEUE_NAME, updateJob } from '@/lib/jobs';
import { createRedis, redisUrl } from '@/lib/redis';
import { findEmails } from './crawl';
import { launchBrowser, listPlaces, newMapsContext, scrapePlaces } from './maps';
import { markJobFailed, runJob } from './runJob';

const concurrency = Number(process.env.WORKER_CONCURRENCY) || 2;
const connection = createRedis(redisUrl(), 'worker');
connection.on('error', (err) => console.error(`[worker] redis: ${err.message || err}`));
let browser: Promise<Browser> | null = null;

/** One browser per worker process, relaunched if it crashes. */
function getBrowser(): Promise<Browser> {
  if (!browser) {
    browser = launchBrowser().then((b) => {
      b.on('disconnected', () => { browser = null; });
      return b;
    });
    browser.catch(() => { browser = null; });
  }
  return browser;
}

const worker = new Worker<{ jobId: string }>(
  QUEUE_NAME,
  async (job) => {
    const { jobId } = job.data;
    const started = Date.now();
    console.log(`[worker] start ${jobId}`);
    let context: Awaited<ReturnType<typeof newMapsContext>> | null = null;
    try {
      context = await newMapsContext(await getBrowser());
      await runJob(jobId, { context, redis: connection, maps: { listPlaces, scrapePlaces } as never, findEmails, getJob, updateJob });
    } catch (err) {
      // Browser wouldn't start, Redis hiccup, etc.: tell the user instead of leaving them on "Starting…".
      console.error(`[worker] job ${jobId} crashed:`, err);
      await markJobFailed(jobId, updateJob);
    } finally {
      await context?.close().catch(() => {});
      console.log(`[worker] end ${jobId} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
    }
  },
  { connection, concurrency, lockDuration: 120_000 },
);

worker.on('ready', () => console.log(`[worker] ready (concurrency ${concurrency})`));
// Also fires when BullMQ gives up on a stalled job (its worker died twice): make sure the user sees it.
worker.on('failed', (job, err) => {
  console.error(`[worker] job ${job?.id} failed:`, err.message);
  if (job?.data.jobId) void markJobFailed(job.data.jobId, updateJob);
});

async function shutdown() {
  console.log('[worker] shutting down…');
  await worker.close();
  await (await browser?.catch(() => null))?.close();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
