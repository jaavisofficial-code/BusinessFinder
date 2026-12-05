/**
 * The visitor's IP for rate limiting. Vercel sets x-forwarded-for itself (a client-sent value is
 * replaced), and generic proxies append the real address last, so the LAST entry is the one to trust.
 */
export function clientIp(headers: Headers): string {
  const xff = headers.get('x-forwarded-for')?.split(',').map((s) => s.trim()).filter(Boolean) ?? [];
  return xff.at(-1) || headers.get('x-real-ip')?.trim() || 'local';
}
