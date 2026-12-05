// Minimal in-memory stand-in for the ioredis commands lib/jobs.ts uses.
export class FakeRedis {
  private data = new Map<string, { v: string; exp: number | null }>();
  now = () => Date.now();
  private live(k: string) {
    const e = this.data.get(k);
    if (e && e.exp !== null && e.exp <= this.now()) { this.data.delete(k); return undefined; }
    return e;
  }
  async get(k: string) { return this.live(k)?.v ?? null; }
  async set(k: string, v: string, mode?: 'EX' | 'KEEPTTL', secs?: number) {
    const prev = this.live(k);
    const exp = mode === 'EX' ? this.now() + secs! * 1000 : mode === 'KEEPTTL' ? prev?.exp ?? null : null;
    this.data.set(k, { v, exp });
    return 'OK';
  }
  async incr(k: string) {
    const e = this.live(k);
    const n = Number(e?.v ?? 0) + 1;
    this.data.set(k, { v: String(n), exp: e?.exp ?? null });
    return n;
  }
  async expire(k: string, secs: number) { const e = this.live(k); if (!e) return 0; e.exp = this.now() + secs * 1000; return 1; }
  async ttl(k: string) { const e = this.live(k); if (!e) return -2; return e.exp === null ? -1 : Math.ceil((e.exp - this.now()) / 1000); }
  async exists(k: string) { return this.live(k) ? 1 : 0; }
  async del(...keys: string[]) { let n = 0; for (const k of keys) if (this.data.delete(k)) n++; return n; }
}
