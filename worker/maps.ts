// Google Maps scraping with a real browser. Ported from the CLI's maps.js, tuned for speed:
// shorter scroll pauses, several detail tabs in parallel, images/fonts/media not downloaded.
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import type { Place } from '@/lib/types';

export type ScrapedPlace = Omit<Place, 'emails' | 'emailStatus'>;
export class BlockedError extends Error {
  constructor(message = 'Google showed a CAPTCHA / unusual-traffic page.') {
    super(message);
    this.name = 'BlockedError';
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jitter = (min: number, max: number) => sleep(min + Math.random() * (max - min));

export function launchBrowser(): Promise<Browser> {
  return chromium.launch({
    headless: process.env.HEADLESS !== 'false',
    args: ['--disable-blink-features=AutomationControlled', '--disable-dev-shm-usage'],
  });
}

export async function newMapsContext(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
  await context.route('**/*', (route) =>
    ['image', 'font', 'media'].includes(route.request().resourceType()) ? route.abort() : route.continue(),
  );
  return context;
}

async function checkBlocked(page: Page) {
  if (page.url().includes('/sorry/') || (await page.locator('form#captcha-form, iframe[src*="recaptcha"]').count())) {
    throw new BlockedError();
  }
}

// Cookie consent page ("Before you continue") appears in some regions.
async function acceptConsent(page: Page) {
  if (!page.url().includes('consent.google')) return;
  await page.getByRole('button', { name: /accept all/i }).first().click().catch(() => {});
  await page.waitForURL(/google\.[a-z.]+\/maps/, { timeout: 15000 }).catch(() => {});
}

/** Place URLs for one search, at most `limit`. */
export async function listPlaces(page: Page, query: string, limit: number, onProgress: (listed: number) => void): Promise<string[]> {
  await page.goto(`https://www.google.com/maps/search/${encodeURIComponent(query)}?hl=en`, { waitUntil: 'domcontentloaded' });
  await acceptConsent(page);
  await checkBlocked(page);

  const feed = page.locator('div[role="feed"]');
  const outcome = await Promise.race([
    feed.waitFor({ timeout: 20000 }).then(() => 'feed' as const),
    page.waitForURL(/\/maps\/place\//, { timeout: 20000 }).then(() => 'place' as const),
  ]).catch(() => 'none' as const);
  await checkBlocked(page);
  if (outcome === 'place' || (outcome === 'none' && page.url().includes('/maps/place/'))) {
    onProgress(1);
    return [page.url()];
  }
  if (outcome !== 'feed') return [];

  const anchors = feed.locator('a[href*="/maps/place/"]');
  let last = 0;
  let stuck = 0;
  while (true) {
    const count = await anchors.count();
    if (count !== last) onProgress(Math.min(count, limit));
    if (count >= limit || (await page.getByText("You've reached the end of the list").count())) break;
    stuck = count === last ? stuck + 1 : 0;
    if (stuck >= 5) break;
    last = count;
    await feed.evaluate((el) => el.scrollBy(0, el.scrollHeight));
    await jitter(800, 1500);
    await checkBlocked(page);
  }

  const links = await anchors.evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  const unique = [...new Set(links)].slice(0, limit);
  onProgress(unique.length);
  return unique;
}

const toNumber = (s: string) => {
  const n = Number(s.replace(/,/g, ''));
  return s && Number.isFinite(n) ? n : null;
};

// Plain-JS string on purpose: tsx/esbuild injects a `__name` helper into compiled functions,
// which doesn't exist inside the browser page. A string is sent to the page untouched.
const EXTRACT_PLACE_JS = String.raw`(() => {
  const text = (sel) => (document.querySelector(sel)?.textContent || '').trim();
  const attr = (sel, name) => document.querySelector(sel)?.getAttribute(name) || '';
  const ratingLabel = attr('span[role="img"][aria-label*="star"]', 'aria-label');
  const reviewsLabel = [...document.querySelectorAll('[aria-label]')]
    .map((e) => e.getAttribute('aria-label') || '')
    .find((l) => /^[\d,]+ reviews?$/i.test(l.trim())) || '';
  return {
    name: text('h1'),
    category: text('button[jsaction*="category"]'),
    address: attr('button[data-item-id="address"]', 'aria-label').replace(/^Address:\s*/, '').trim(),
    phone: attr('button[data-item-id^="phone:tel:"]', 'data-item-id').replace('phone:tel:', ''),
    website: attr('a[data-item-id="authority"]', 'href'),
    rating: (ratingLabel.match(/[\d.]+/) || [''])[0],
    reviews: (reviewsLabel.match(/[\d,]+/) || [''])[0],
  };
})()`;

type RawPlace = { name: string; category: string; address: string; phone: string; website: string; rating: string; reviews: string };

export function extractPlaceData(page: Page): Promise<RawPlace> {
  return page.evaluate(EXTRACT_PLACE_JS) as Promise<RawPlace>;
}

async function scrapeOne(page: Page, url: string): Promise<ScrapedPlace> {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await checkBlocked(page);
  await page.locator('h1').first().waitFor({ timeout: 15000 });
  await sleep(500);

  const data = await extractPlaceData(page);

  const finalUrl = page.url();
  const id =
    (finalUrl.match(/!19s(ChIJ[^!?]+)/) || url.match(/!19s(ChIJ[^!?]+)/) ||
      finalUrl.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/) || url.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/) || [])[1] || '';

  let website = data.website;
  if (website.includes('/url?')) {
    try { website = new URL(website, 'https://www.google.com').searchParams.get('q') || website; } catch { /* keep */ }
  }
  const mapsUrl = id.startsWith('ChIJ') ? `https://www.google.com/maps/place/?q=place_id:${id}` : url.split('?')[0];

  return {
    id: id || mapsUrl,
    name: data.name,
    category: data.category,
    address: data.address,
    phone: data.phone,
    website,
    mapsUrl,
    rating: toNumber(data.rating),
    reviews: toNumber(data.reviews),
  };
}

/** Scrape details with `tabs` pages in parallel. One bad place is skipped; BlockedError stops everything. */
export async function scrapePlaces(context: BrowserContext, urls: string[], tabs: number, onPlace: (p: ScrapedPlace) => void): Promise<void> {
  let next = 0;
  let blocked: BlockedError | null = null;
  const worker = async () => {
    const page = await context.newPage();
    try {
      while (!blocked && next < urls.length) {
        const url = urls[next++];
        try {
          onPlace(await scrapeOne(page, url));
        } catch (err) {
          if (err instanceof BlockedError) { blocked = err; break; }
          console.warn(`[maps] skipped place: ${(err as Error).message.split('\n')[0]}`);
        }
        await jitter(400, 1200);
      }
    } finally {
      await page.close().catch(() => {});
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(tabs, urls.length)) }, worker));
  if (blocked) throw blocked;
}
