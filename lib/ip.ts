/**
 * The visitor's IP for rate limiting. Behind our reverse proxy (Caddy in production), the proxy
 * appends the real client address as the LAST x-forwarded-for entry; anything before it was sent
 * by the client and can be faked. docker-compose binds the app to 127.0.0.1 so only the proxy reaches it.
 */
export function clientIp(headers: Headers): string {
  const xff = headers.get('x-forwarded-for')?.split(',').map((s) => s.trim()).filter(Boolean) ?? [];
  return xff.at(-1) || headers.get('x-real-ip')?.trim() || 'local';
}
