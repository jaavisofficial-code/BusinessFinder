import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { findEmails } from '@/server/crawl';

let base = '';
let hits: string[] = [];
const server = http.createServer((req, res) => {
  hits.push(req.url ?? '');
  const html = (body: string) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(body); };
  switch (req.url) {
    case '/': return html('<a href="/contact">Contact</a><a href="/about">About</a>');
    case '/contact': return html('<a href="mailto:hi@127.0.0.1.test">Mail</a> write to hi@127.0.0.1.test');
    case '/slow': return; // never responds
    case '/pdf': res.writeHead(200, { 'content-type': 'application/pdf' }); return res.end('%PDF-1.4 a@b.com');
    case '/many': return html('<a href="/about">a</a><a href="/team">t</a><a href="/contact">c</a><a href="/reach-us">r</a>');
    case '/about': case '/team': case '/reach-us': return html('nothing here');
    case '/gmail': return html('reach us: owner@gmail.com');
    case '/redirect': res.writeHead(302, { location: '/gmail' }); return res.end();
    default: res.writeHead(404); return res.end();
  }
});

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });

describe('findEmails', () => {
  it('follows contact links from the homepage', async () => {
    hits = [];
    const r = await findEmails(base + '/', { allowPrivate: true });
    expect(r).toEqual({ status: 'found', emails: ['hi@127.0.0.1.test'] });
  });

  it('gives up on a slow site within the timeout', async () => {
    const t0 = Date.now();
    const r = await findEmails(base + '/slow', { timeoutMs: 500, maxPages: 1, allowPrivate: true });
    expect(r).toEqual({ status: 'none', emails: [] });
    expect(Date.now() - t0).toBeLessThan(800);
  });

  it('does not read non-html responses', async () => {
    expect(await findEmails(base + '/pdf', { maxPages: 1, allowPrivate: true })).toEqual({ status: 'none', emails: [] });
  });

  it('skips social profiles and empty websites without fetching', async () => {
    const fetchImpl = vi.fn();
    expect(await findEmails('https://facebook.com/acme', { fetchImpl })).toEqual({ status: 'skipped', emails: [] });
    expect(await findEmails('', { fetchImpl })).toEqual({ status: 'skipped', emails: [] });
    expect(await findEmails('not a url', { fetchImpl })).toEqual({ status: 'skipped', emails: [] });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('visits at most maxPages pages', async () => {
    hits = [];
    const r = await findEmails(base + '/many', { maxPages: 3, allowPrivate: true });
    expect(r.status).toBe('none');
    expect(hits.length).toBe(3);
  });

  it('follows redirects and keeps off-domain emails', async () => {
    expect(await findEmails(base + '/redirect', { maxPages: 1, allowPrivate: true })).toEqual({ status: 'found', emails: ['owner@gmail.com'] });
  });

  it('never throws on unreachable hosts', async () => {
    const r = await findEmails('http://127.0.0.1:1/', { timeoutMs: 1000, allowPrivate: true });
    expect(r).toEqual({ status: 'none', emails: [] });
  });
});

describe('findEmails blocks internal addresses (review I1, SSRF)', () => {
  const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];

  it('refuses loopback, private, link-local and metadata hosts without fetching', async () => {
    const fetchImpl = vi.fn();
    for (const url of ['http://127.0.0.1/', 'http://10.0.0.5/', 'http://169.254.169.254/latest/meta-data/', 'http://192.168.1.1/', 'http://[::1]/', 'http://localhost/']) {
      expect(await findEmails(url, { fetchImpl, maxPages: 1 })).toEqual({ status: 'none', emails: [] });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses a public host whose DNS points inside the network', async () => {
    const fetchImpl = vi.fn();
    const lookup = async () => [{ address: '172.17.0.2', family: 4 }];
    expect(await findEmails('http://web.internal.example/', { fetchImpl, lookup, maxPages: 1 })).toEqual({ status: 'none', emails: [] });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('does not follow a redirect into the internal network', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/secret' } }));
    expect(await findEmails('http://evil.example/', { fetchImpl: fetchImpl as never, lookup: publicLookup, maxPages: 1 })).toEqual({ status: 'none', emails: [] });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('follows a redirect to another public host', async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      url.startsWith('http://old.example')
        ? new Response(null, { status: 301, headers: { location: 'https://new.example/' } })
        : new Response('mail hi@new.example', { headers: { 'content-type': 'text/html' } }));
    expect(await findEmails('http://old.example/', { fetchImpl: fetchImpl as never, lookup: publicLookup, maxPages: 1 }))
      .toEqual({ status: 'found', emails: ['hi@new.example'] });
  });
});

describe('findEmails blocks IPv6 tricks (review I1)', () => {
  it('refuses IPv4-mapped IPv6 literals and DNS answers', async () => {
    const fetchImpl = vi.fn();
    expect((await findEmails('http://[::ffff:127.0.0.1]/', { fetchImpl, maxPages: 1 })).status).toBe('none');
    const lookup = async () => [{ address: '::ffff:10.0.0.1', family: 6 }];
    expect((await findEmails('http://mapped.example/', { fetchImpl, lookup, maxPages: 1 })).status).toBe('none');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('allows a public IPv6 literal', async () => {
    const fetchImpl = vi.fn(async () => new Response('x@y.example', { headers: { 'content-type': 'text/html' } }));
    expect((await findEmails('http://[2606:4700::1111]/', { fetchImpl: fetchImpl as never, maxPages: 1 })).status).toBe('found');
  });
});
