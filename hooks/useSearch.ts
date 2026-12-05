'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { applyEvent, initialState, splitLines, stopSearch } from '@/lib/searchState';
import type { Place, Quota, SearchErrorCode, SearchState } from '@/lib/types';
import { browserTimezone, timeUntil } from './useAccount';

const BUSY_RETRIES = 4;

const MESSAGES = {
  INVALID: 'Please type at least 2 characters and pick how many results you want.',
  BUSY: 'All search slots are taken right now. Please try again in a minute.',
  NETWORK: 'The connection was interrupted. The results found so far are shown below.',
  OFFLINE: 'Could not reach the server. Check your connection and try again.',
} as const;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason); }, { once: true });
  });

function rateLimitMessage(seconds: number) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `You've run a lot of searches. Please wait ${minutes} minute${minutes === 1 ? '' : 's'} and try again.`;
}

export function quotaMessage(q: Quota) {
  return `You've used all ${q.limit} of today's free results. More unlock at midnight your time (${timeUntil(q.resetsAt)}).`;
}

/** Runs one search at a time and rebuilds its state from the server's live NDJSON stream. */
export function useSearch({ onQuota }: { onQuota?: (q: Quota) => void } = {}) {
  const onQuotaRef = useRef(onQuota);
  useEffect(() => { onQuotaRef.current = onQuota; });
  const [state, setState] = useState<SearchState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  const busy = state?.status === 'starting' || state?.status === 'running';

  const start = useCallback(async (query: string, limit: number) => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setError(null);
    setState(initialState(query, limit));

    // Ends the search with an error but keeps whatever was found.
    const fail = (code: SearchErrorCode, message: string) =>
      setState((s) => (s && (s.status === 'starting' || s.status === 'running') ? applyEvent(s, { type: 'error', code, message }) : s));
    // The search never started: show the reason under the search box instead.
    const reject = (message: string) => {
      setState(null);
      setError(message);
    };

    let streaming = false;
    try {
      let res: Response;
      for (let attempt = 0; ; attempt++) {
        res = await fetch('/api/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, limit, timezone: browserTimezone() }),
          signal: c.signal,
          cache: 'no-store',
        });
        if (res.ok) break;
        const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string; retryAfter?: number; quota?: Quota };
        if (res.status === 503 && body.error === 'BUSY' && attempt < BUSY_RETRIES) {
          await wait(2000 * (attempt + 1) + Math.random() * 1000, c.signal);
          continue;
        }
        if (res.status === 429 && body.error === 'QUOTA' && body.quota) {
          onQuotaRef.current?.(body.quota);
          return reject(quotaMessage(body.quota));
        }
        if (res.status === 429) return reject(rateLimitMessage(body.retryAfter || Number(res.headers.get('Retry-After')) || 60));
        if (res.status === 400) return reject(MESSAGES.INVALID);
        if (body.error === 'BUSY') return reject(MESSAGES.BUSY);
        return reject(body.message ?? MESSAGES.OFFLINE);
      }

      streaming = true;
      if (!res.body) return fail('NETWORK', MESSAGES.NETWORK);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const { events, rest } = splitLines(buffer);
        buffer = rest;
        if (events.length) setState((s) => (s ? events.reduce(applyEvent, s) : s));
      }
      const { events } = splitLines(buffer + '\n');
      if (events.length) setState((s) => (s ? events.reduce(applyEvent, s) : s));
      // The stream ended without a "done" or "error" line: the connection dropped.
      fail('NETWORK', MESSAGES.NETWORK);
    } catch {
      if (c.signal.aborted) return; // Stop, reset or a newer search: already handled
      if (streaming) fail('NETWORK', MESSAGES.NETWORK);
      else reject(MESSAGES.OFFLINE);
    } finally {
      if (ctrl.current === c) ctrl.current = null;
    }
  }, []);

  /** Ends the search now and keeps the results found so far. */
  const stop = useCallback(() => {
    ctrl.current?.abort();
    ctrl.current = null;
    setState((s) => (s ? stopSearch(s) : s));
  }, []);

  /**
   * After logging in: swap a blurred preview for its real results (sealed by the server), without
   * searching again. Returns false if the preview can't be unlocked (expired), so the caller can re-search.
   */
  const [unlocking, setUnlocking] = useState(false);
  const unlock = useCallback(async (token: string): Promise<boolean> => {
    setUnlocking(true);
    setError(null);
    try {
      const res = await fetch('/api/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, timezone: browserTimezone() }),
        cache: 'no-store',
      });
      const body = (await res.json().catch(() => ({}))) as { places?: Place[]; quota?: Quota; error?: string };
      if (body.quota) onQuotaRef.current?.(body.quota);
      if (res.ok && body.places) {
        const places = body.places;
        setState((s) => s && { ...s, status: 'done', phase: null, access: 'full', limit: places.length, places, quota: body.quota ?? null, sealed: null, unlocked: true });
        return true;
      }
      if (res.status === 429 && body.quota) setError(quotaMessage(body.quota));
      else if (res.status !== 410) setError('We couldn’t unlock these results. Please search again.');
      return res.status === 410 ? false : true;
    } catch {
      setError(MESSAGES.OFFLINE);
      return true;
    } finally {
      setUnlocking(false);
    }
  }, []);

  /** Puts back a saved preview (e.g. after the round trip to Google sign-in). */
  const restore = useCallback((saved: SearchState) => {
    ctrl.current?.abort();
    setError(null);
    setState(saved);
  }, []);

  const reset = useCallback(() => {
    ctrl.current?.abort();
    ctrl.current = null;
    setState(null);
    setError(null);
  }, []);

  // Cancel the server-side search if the component goes away.
  useEffect(() => () => ctrl.current?.abort(), []);

  // Leaving the page mid-search would throw the results away: ask first.
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  return { state, error, busy, unlocking, start, stop, reset, unlock, restore };
}
