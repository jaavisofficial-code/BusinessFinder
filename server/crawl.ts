import { lookup as dnsLookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { contactLinks, domainOf, extractEmails, isSocial } from '@/lib/emails';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;

type Lookup = (host: string) => Promise<{ address: string; family: number }[]>;

// Websites come from Maps listings (owner-controlled), so never let the crawler reach our own network.
const internal = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) {
  internal.addSubnet(net, bits, 'ipv4');
}
for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) internal.addSubnet(net, bits, 'ipv6');

function isInternalIp(ip: string): boolean {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  if (mapped) return internal.check(mapped, 'ipv4');
  return internal.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
}

const defaultLookup: Lookup = (host) => dnsLookup(host, { all: true });

/** True when the URL is http(s) on a standard port and every address it resolves to is public. */
async function isSafeUrl(url: URL, lookup: Lookup): Promise<boolean> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (url.port && url.port !== '80' && url.port !== '443') return false;
  const host = url.hostname.replace(/^\[|\]$/g, ''); // IPv6 literals come bracketed
  if (host === 'localhost' || host.endsWith('.localhost')) return false;
  try {
    const addrs = isIP(host) ? [{ address: host }] : await lookup(host);
    return addrs.length > 0 && addrs.every((a) => !isInternalIp(a.address));
  } catch {
    return false;
  }
}

export type CrawlResult = { emails: string[]; status: 'found' | 'none' | 'skipped' };
export type CrawlOptions = {
  timeoutMs?: number;
  maxPages?: number;
  fetchImpl?: typeof fetch;
  lookup?: Lookup;
  /** Tests only: allow loopback/private hosts. */
  allowPrivate?: boolean;
};

/** Fetch one HTML page (≤ 2 MB). Returns null for errors, timeouts and non-HTML. */
async function getHtml(url: string, timeoutMs: number, fetchImpl: typeof fetch, guard: (u: URL) => Promise<boolean>): Promise<{ html: string; finalUrl: string } | null> {
  try {
    const signal = AbortSignal.timeout(timeoutMs);
    let current = new URL(url);
    let res: Response | null = null;
    // Follow redirects by hand so every hop is checked against internal addresses.
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!(await guard(current))) return null;
      res = await fetchImpl(current.toString(), {
        redirect: 'manual',
        signal,
        headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' },
      });
      const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!location) break;
      await res.body?.cancel().catch(() => {});
      current = new URL(location, current);
      res = null;
    }
    if (!res) return null;
    if (!res.ok || !/text\/html|application\/xhtml/i.test(res.headers.get('content-type') ?? '') || !res.body) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
    }
    await reader.cancel().catch(() => {});
    return { html: Buffer.concat(chunks).toString('utf8'), finalUrl: current.toString() };
  } catch {
    return null;
  }
}

/** Visit the homepage, then likely contact pages, collecting emails. Never throws. */
export async function findEmails(website: string, opts: CrawlOptions = {}): Promise<CrawlResult> {
  const { timeoutMs = 8000, maxPages = 4, fetchImpl = fetch, lookup = defaultLookup, allowPrivate = false } = opts;
  const guard = async (u: URL) => (allowPrivate ? u.protocol === 'http:' || u.protocol === 'https:' : isSafeUrl(u, lookup));
  if (!website || !/^https?:\/\//i.test(website) || !domainOf(website) || isSocial(website)) {
    return { emails: [], status: 'skipped' };
  }

  const queue = [website];
  const visited = new Set<string>();
  const emails = new Set<string>();
  let site = domainOf(website);

  while (queue.length && visited.size < maxPages) {
    const url = queue.shift()!;
    if (visited.has(url)) continue;
    visited.add(url);
    const page = await getHtml(url, timeoutMs, fetchImpl, guard);
    if (!page) continue;

    if (visited.size === 1) {
      site = domainOf(page.finalUrl) || site; // follow redirects to the real domain
      const links = contactLinks(page.html, page.finalUrl);
      const origin = new URL(page.finalUrl).origin;
      queue.push(...(links.length ? links : [`${origin}/contact`, `${origin}/contact-us`]));
    }
    for (const e of extractEmails(page.html, site)) emails.add(e);
    if ([...emails].some((e) => e.endsWith('@' + site) || e.endsWith('.' + site))) break;
  }

  const list = extractEmails([...emails].join(' '), site); // re-sort: same-domain first
  return list.length ? { emails: list, status: 'found' } : { emails: [], status: 'none' };
}
