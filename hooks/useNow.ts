'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * The current time, rounded down to `everyMs` and updated on that interval, for countdowns.
 * Reads 0 while prerendering, so only use it for UI that appears after data loads in the browser.
 */
export function useNow(everyMs: number): number {
  const subscribe = useCallback((tick: () => void) => {
    const t = setInterval(tick, everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return useSyncExternalStore(subscribe, () => Math.floor(Date.now() / everyMs) * everyMs, () => 0);
}
