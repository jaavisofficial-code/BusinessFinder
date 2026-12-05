// Per-instance safeguards. On Vercel each running copy of the function has its own memory, so these
// are best-effort: they protect one instance (and Google's patience), not the whole fleet.

export function createRateLimiter({ max, windowMs, now = Date.now }: { max: number; windowMs: number; now?: () => number }) {
  const hits = new Map<string, number[]>();
  return {
    check(key: string): { ok: true } | { ok: false; retryAfter: number } {
      const t = now();
      for (const [k, times] of hits) if (times[times.length - 1] <= t - windowMs) hits.delete(k); // forget idle keys
      const recent = (hits.get(key) ?? []).filter((x) => x > t - windowMs);
      if (recent.length >= max) return { ok: false, retryAfter: Math.ceil((recent[0] + windowMs - t) / 1000) };
      recent.push(t);
      hits.set(key, recent);
      return { ok: true };
    },
    size: () => hits.size,
  };
}

/** At most `max` searches at once in this instance (each one runs several browser tabs). */
export function createGate(max: number) {
  let active = 0;
  return {
    tryEnter(): (() => void) | null {
      if (active >= max) return null;
      active++;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        active--;
      };
    },
  };
}

/** After Google blocks us, give it a rest before trying again from this instance. */
export function createCooldown(ms: number, now: () => number = Date.now) {
  let until = 0;
  return {
    trigger: () => { until = now() + ms; },
    active: () => now() < until,
  };
}
