'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_PUBLIC_KEY, SUPABASE_URL, authConfigured } from './config';

let client: SupabaseClient | null = null;

/** The browser's Supabase client (one per tab). Null when Supabase isn't configured. */
export function getSupabase(): SupabaseClient | null {
  if (!authConfigured) return null;
  client ??= createBrowserClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY);
  return client;
}
