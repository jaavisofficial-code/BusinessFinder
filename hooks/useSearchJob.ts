'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { JobState } from '@/lib/types';

const finished = (s: JobState | null) => s?.status === 'done' || s?.status === 'failed';

function setJobInUrl(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('job', id);
  else url.searchParams.delete('job');
  window.history.replaceState(null, '', url);
}

/** Starts searches and follows a job live (SSE, with polling as fallback). The job id lives in ?job=. */
export function useSearchJob() {
  const [state, setState] = useState<JobState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [starting, setStarting] = useState(false);
  const stopRef = useRef<() => void>(() => {});

  const markExpired = useCallback(() => {
    setExpired(true);
    setState(null);
    setJobInUrl(null);
  }, []);

  const poll = useCallback((id: string) => {
    let alive = true;
    const loop = async () => {
      while (alive) {
        try {
          const res = await fetch(`/api/search/${id}`, { cache: 'no-store' });
          if (res.status === 404) return markExpired();
          if (res.ok) {
            const s = (await res.json()) as JobState;
            setState(s);
            if (finished(s)) return;
          }
        } catch { /* network hiccup: keep trying */ }
        await new Promise((r) => setTimeout(r, 2000));
      }
    };
    void loop();
    return () => { alive = false; };
  }, [markExpired]);

  const follow = useCallback((id: string) => {
    stopRef.current();
    let stopPolling: (() => void) | null = null;
    let done = false;
    const es = new EventSource(`/api/search/${id}/events`);
    es.onmessage = (e) => setState(JSON.parse(e.data) as JobState);
    es.addEventListener('end', () => { done = true; es.close(); });
    es.addEventListener('gone', () => { done = true; es.close(); markExpired(); });
    es.onerror = () => {
      es.close();
      if (!done && !stopPolling) stopPolling = poll(id);
    };
    stopRef.current = () => { es.close(); stopPolling?.(); };
  }, [markExpired, poll]);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('job');
    if (id) follow(id);
    return () => stopRef.current();
  }, [follow]);

  const start = useCallback(async (query: string, limit: number) => {
    setError(null);
    setExpired(false);
    setStarting(true);
    try {
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, limit }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 429) {
        const mins = Math.max(1, Math.ceil((body.retryAfter ?? 600) / 60));
        setError(`You've reached the limit of 5 new searches per 10 minutes. Try again in about ${mins} minute${mins > 1 ? 's' : ''}.`);
        return;
      }
      if (res.status === 400) { setError('Type between 2 and 120 characters, e.g. "Dentists in Austin, TX".'); return; }
      if (!res.ok) { setError('The search service is unavailable right now. Please try again shortly.'); return; }
      setState(null);
      setJobInUrl(body.jobId);
      follow(body.jobId);
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setStarting(false);
    }
  }, [follow]);

  const reset = useCallback(() => {
    stopRef.current();
    setState(null);
    setExpired(false);
    setError(null);
    setJobInUrl(null);
  }, []);

  return { state, error, expired, starting, start, reset, busy: starting || (!!state && !finished(state)) };
}
