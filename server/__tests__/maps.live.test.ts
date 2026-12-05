// Hits real Google Maps. Run with: LIVE=1 npx vitest run server/__tests__/maps.live.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Browser, BrowserContext } from 'playwright-core';
import { getBrowser } from '@/server/browser';
import { listPlaces, newMapsContext, scrapePlaces } from '@/server/maps';

describe.skipIf(!process.env.LIVE)('google maps (live)', () => {
  let browser: Browser;
  let context: BrowserContext;
  beforeAll(async () => { browser = await getBrowser(); context = await newMapsContext(browser); });
  afterAll(async () => { await browser?.close(); });

  let urls: string[] = [];
  it('lists up to `limit` unique place urls', async () => {
    const page = await context.newPage();
    let progress = 0;
    urls = await listPlaces(page, 'dentists in Austin TX', 15, (n) => { progress = n; });
    await page.close();
    expect(urls.length).toBe(15);
    expect(new Set(urls).size).toBe(15);
    expect(urls.every((u) => u.includes('/maps/place/'))).toBe(true);
    expect(progress).toBeGreaterThan(0);
  }, 90_000);

  it('scrapes details for each url', async () => {
    const places: { name: string; mapsUrl: string; website: string; id: string }[] = [];
    await scrapePlaces(context, urls.slice(0, 3), 3, (p) => places.push(p));
    expect(places.length).toBe(3);
    for (const p of places) {
      expect(p.name).not.toBe('');
      expect(p.mapsUrl).toMatch(/^https:\/\/www\.google\.com\/maps/);
    }
    console.log(places);
  }, 90_000);

  it('returns [] for a query with no results', async () => {
    const page = await context.newPage();
    const r = await listPlaces(page, 'zzqxqzzqx nonexistent place 9831', 10, () => {});
    await page.close();
    expect(r).toEqual([]);
  }, 90_000);
});
