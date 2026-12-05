const SOCIAL = /(^|\.)(facebook\.com|fb\.com|instagram\.com|linkedin\.com|twitter\.com|x\.com|wa\.me|whatsapp\.com|linktr\.ee|tiktok\.com|youtube\.com|youtu\.be|pinterest\.com|yelp\.com|google\.com|goo\.gl)$/;
const BLOCKED_DOMAINS = /(^|\.)(example\.(com|org|net)|sentry\.io|wixpress\.com|domain\.com|email\.com|yourdomain\.com|yoursite\.com|godaddy\.com|sentry-next\.wixpress\.com|mysite\.com|test\.com)$/;
const ASSET_TLD = /^(png|jpe?g|gif|svg|webp|avif|ico|css|js|mjs|json|woff2?|ttf|mp4|webm|pdf)$/;
const EMAIL_RE = /[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+/gi;
const CONTACT_RE = /contact|about|team|impressum|reach|get-in-touch|get in touch/i;

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export function isSocial(url: string): boolean {
  return SOCIAL.test(domainOf(url));
}

/** Turn escaped characters (HTML entities, JS/JSON > and \x3e, %20 URL escapes) into real ones. */
function decodeEntities(s: string): string {
  return s
    .replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/%([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&gt;/gi, '>')
    .replace(/&lt;/gi, '<')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&commat;/gi, '@')
    .replace(/&period;/gi, '.')
    .replace(/&amp;/gi, '&');
}

function clean(raw: string): string | null {
  const e = raw.toLowerCase();
  const [local, domain] = e.split('@');
  if (!local || !domain) return null;
  const tld = domain.split('.').pop() ?? '';
  if (!/^[a-z]{2,24}$/.test(tld) || ASSET_TLD.test(tld)) return null;
  if (BLOCKED_DOMAINS.test(domain)) return null;
  if (/^[0-9a-f]{16,}$/.test(local)) return null; // tracking hashes, e.g. sentry keys
  return e;
}

/** Emails found in a page: lowercase, unique, same-domain (incl. subdomains) first. */
export function extractEmails(html: string, siteDomain: string): string[] {
  const text = decodeEntities(html).replace(/mailto:/gi, ' ');
  const found = new Set<string>();
  for (const m of text.matchAll(EMAIL_RE)) {
    const e = clean(m[0]);
    if (e) found.add(e);
  }
  const site = siteDomain.toLowerCase().replace(/^www\./, '');
  const own = (e: string) => {
    const d = e.split('@')[1];
    return !!site && (d === site || d.endsWith('.' + site));
  };
  const all = [...found];
  return [...all.filter(own), ...all.filter((e) => !own(e))];
}

/** Up to 3 same-origin links that look like contact/about pages. */
export function contactLinks(html: string, baseUrl: string): string[] {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const [, href, inner] = m;
    if (/^(mailto|tel|javascript):/i.test(href)) continue;
    const label = inner.replace(/<[^>]+>/g, ' ');
    if (!CONTACT_RE.test(href) && !CONTACT_RE.test(label)) continue;
    let u: URL;
    try {
      u = new URL(href, base);
    } catch {
      continue;
    }
    if (u.hostname.replace(/^www\./, '') !== base.hostname.replace(/^www\./, '')) continue;
    u.hash = '';
    const s = u.toString();
    if (!out.includes(s) && s !== base.toString()) out.push(s);
    if (out.length === 3) break;
  }
  return out;
}
