import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL } from '@/lib/supabase/config';
import type { Quota } from '@/lib/types';

/** Results a signed-in user may get per day (resets at midnight in their timezone). */
export const DAILY_LIMIT = Number(process.env.DAILY_RESULT_LIMIT) || 100;

// The secret key bypasses row-level security, so it is only ever used here, on the server.
const SECRET_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

let admin: SupabaseClient | null = null;
export function adminClient(): SupabaseClient {
  if (!SUPABASE_URL || !SECRET_KEY) throw new Error('SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) is not set');
  admin ??= createClient(SUPABASE_URL, SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

/** An IANA timezone the runtime understands, or null. */
export function validTimezone(tz: unknown): string | null {
  if (typeof tz !== 'string' || tz.length > 64) return null;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

export type Reservation = { granted: number; day: string; quota: Quota };

type Row = { granted: number; used: number; usage_day: string; timezone: string; resets_at: string };

/**
 * Takes up to `requested` results from today's allowance. `requested = 0` just reads it.
 * `timezone` is only stored if the account doesn't have one yet.
 */
export async function reserveResults(userId: string, requested: number, timezone: string | null): Promise<Reservation> {
  const { data, error } = await adminClient().rpc('reserve_results', {
    p_user: userId,
    p_requested: requested,
    p_daily_limit: DAILY_LIMIT,
    p_timezone: timezone ?? '',
  });
  if (error) throw new Error(`reserve_results failed: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as Row | undefined;
  if (!row) throw new Error('reserve_results returned nothing');
  return {
    granted: row.granted,
    day: row.usage_day,
    quota: { used: row.used, limit: DAILY_LIMIT, resetsAt: new Date(row.resets_at).toISOString(), timezone: row.timezone },
  };
}

/** Gives back reserved results that were never delivered. */
export async function refundResults(userId: string, day: string, count: number): Promise<void> {
  if (count <= 0) return;
  const { error } = await adminClient().rpc('refund_results', { p_user: userId, p_day: day, p_count: count });
  if (error) throw new Error(`refund_results failed: ${error.message}`);
}
