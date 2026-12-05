// Public settings: safe in the browser. Supabase calls the public key "publishable" (new) or "anon" (legacy).
export const SUPABASE_URL = projectUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);

/**
 * Just "https://<ref>.supabase.co". The dashboard also shows longer addresses such as ".../rest/v1/";
 * pasting one of those makes every auth call fail with "No API key found in request".
 */
export function projectUrl(raw: string | undefined): string {
  const value = raw?.trim();
  if (!value) return '';
  try {
    return new URL(value).origin;
  } catch {
    return '';
  }
}
export const SUPABASE_PUBLIC_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

/** False until the Supabase environment variables are set; the app then runs in preview-only mode. */
export const authConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLIC_KEY);

/** Only allow redirects back into this site (blocks "?next=https://evil.example"). */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/')) return fallback;
  // Resolve it the way a browser would ("/\evil.com" and "/\t/evil.com" both become "//evil.com").
  const base = 'https://this.site';
  let url: URL;
  try {
    url = new URL(next, base);
  } catch {
    return fallback;
  }
  return url.origin === base ? url.pathname + url.search + url.hash : fallback;
}
