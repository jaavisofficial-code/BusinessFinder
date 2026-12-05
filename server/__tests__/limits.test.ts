import { describe, expect, it } from 'vitest';
import { createCooldown, createGate, createRateLimiter } from '@/server/limits';

describe('createRateLimiter', () => {
  it('allows max requests per window per key, then reports when to retry', () => {
    let t = 0;
    const rl = createRateLimiter({ max: 2, windowMs: 60_000, now: () => t });
    expect(rl.check('a')).toEqual({ ok: true });
    expect(rl.check('a')).toEqual({ ok: true });
    t = 15_000;
    expect(rl.check('a')).toEqual({ ok: false, retryAfter: 45 });
    expect(rl.check('b')).toEqual({ ok: true });
    t = 60_001;
    expect(rl.check('a')).toEqual({ ok: true });
  });

  it('forgets old keys so memory does not grow forever', () => {
    let t = 0;
    const rl = createRateLimiter({ max: 1, windowMs: 1000, now: () => t });
    for (let i = 0; i < 100; i++) rl.check('ip' + i);
    t = 5000;
    rl.check('new');
    expect(rl.size()).toBe(1);
  });
});

describe('createGate', () => {
  it('lets in at most max at once and frees a slot on release', () => {
    const gate = createGate(2);
    const a = gate.tryEnter();
    const b = gate.tryEnter();
    expect(a && b).toBeTruthy();
    expect(gate.tryEnter()).toBeNull();
    a!();
    a!(); // releasing twice must not free two slots
    const c = gate.tryEnter();
    expect(c).toBeTruthy();
    expect(gate.tryEnter()).toBeNull();
  });
});

describe('createCooldown', () => {
  it('is active for the given time after being triggered', () => {
    let t = 0;
    const cd = createCooldown(300_000, () => t);
    expect(cd.active()).toBe(false);
    cd.trigger();
    t = 299_999;
    expect(cd.active()).toBe(true);
    t = 300_000;
    expect(cd.active()).toBe(false);
  });
});
