import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { Place } from '@/lib/types';

/** How long a signed-out preview can be unlocked after logging in. */
export const SEAL_TTL_MS = 60 * 60_000;

export type SealedResults = { query: string; requested: number; places: Place[] };

const keyFrom = (secret: string) => createHash('sha256').update(`businessfinder:preview-seal:v1:${secret}`).digest();

/** The server-only key used to seal previews (a dedicated one, or derived from the Supabase secret). */
export function sealSecret(): string | null {
  return process.env.PREVIEW_SEAL_SECRET || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || null;
}

/**
 * Encrypts a signed-out preview's real results (AES-256-GCM). The browser keeps the token but can't
 * read it; after logging in it hands it back to /api/unlock. Nothing is stored on the server.
 */
export function sealResults(data: SealedResults, secret: string, now = Date.now()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify({ ...data, exp: now + SEAL_TTL_MS }), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

/** The sealed results, or null if the token is forged, altered, expired or from another key. */
export function openResults(token: string, secret: string, now = Date.now()): SealedResults | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 29) return null;
    const decipher = createDecipheriv('aes-256-gcm', keyFrom(secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const json = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    const data = JSON.parse(json) as SealedResults & { exp: number };
    if (typeof data.exp !== 'number' || data.exp < now || !Array.isArray(data.places)) return null;
    return { query: data.query, requested: data.requested, places: data.places };
  } catch {
    return null;
  }
}
