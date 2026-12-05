import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { SUPABASE_PUBLIC_KEY, SUPABASE_URL, authConfigured } from './config';

/** Supabase client acting as the signed-in visitor (reads/writes their session cookies). */
export async function createSupabaseServer() {
  if (!authConfigured) return null;
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a place that can't set cookies; proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

/** The verified id of the signed-in visitor, or null. */
export async function currentUserId(): Promise<string | null> {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  return data.claims.sub;
}
