'use client';

import type { User } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase/browser';
import type { Quota } from '@/lib/types';

export const browserTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export type Account = {
  /** False until we know whether someone is signed in (avoids flashing "Log in"). */
  ready: boolean;
  /** False when Supabase isn't configured: everyone gets previews and the auth buttons are hidden. */
  enabled: boolean;
  user: User | null;
  quota: Quota | null;
  refreshQuota: () => void;
  setQuota: (q: Quota) => void;
  signOut: () => Promise<void>;
};

// Google refreshes full_name / avatar_url on every Google sign-in, so names and pictures the user
// chose themselves live under their own keys and take priority.
export function displayName(user: User): string {
  const m = user.user_metadata ?? {};
  return (m.display_name || m.full_name || m.name || user.email?.split('@')[0] || 'Account') as string;
}

/** The user's picture: one they uploaded, else their Google picture, else none. */
export function avatarUrl(user: User): string | null {
  const m = user.user_metadata ?? {};
  if (m.custom_avatar_url === '') return null; // removed on purpose: don't fall back to Google's
  return (m.custom_avatar_url || m.avatar_url || m.picture || null) as string | null;
}

/** Signed in with Google only (no password yet)? */
export function hasPassword(user: User): boolean {
  return !!user.user_metadata?.has_password || !!user.identities?.some((i) => i.provider === 'email');
}

export function signInMethods(user: User): string[] {
  const list = new Set((user.identities ?? []).map((i) => i.provider));
  return [...list];
}

export function useAccount(): Account {
  const supabase = getSupabase();
  const [ready, setReady] = useState(!supabase);
  const [user, setUser] = useState<User | null>(null);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [quotaVersion, setQuotaVersion] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!alive) return;
      setUser(data.user ?? null);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setReady(true);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    fetch(`/api/usage?tz=${encodeURIComponent(browserTimezone())}`, { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<Quota>) : null))
      .then((q) => { if (alive && q) setQuota(q); })
      .catch(() => {});
    return () => { alive = false; };
  }, [userId, quotaVersion]);

  const refreshQuota = useCallback(() => setQuotaVersion((v) => v + 1), []);

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
    setUser(null);
    setQuota(null);
  }, [supabase]);

  return { ready, enabled: !!supabase, user, quota: userId ? quota : null, refreshQuota, setQuota, signOut };
}

/** "in 5h 12m" / "in 14m" until the allowance resets. */
export function timeUntil(iso: string, now = Date.now()): string {
  const mins = Math.max(1, Math.round((new Date(iso).getTime() - now) / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `in ${h}h${m ? ` ${m}m` : ''}` : `in ${m}m`;
}
