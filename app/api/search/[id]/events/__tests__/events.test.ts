import { afterEach, expect, it, vi } from 'vitest';

const getJob = vi.fn();
vi.mock('@/lib/jobs', () => ({ getJob: (...a: unknown[]) => getJob(...a) }));

afterEach(() => { vi.useRealTimers(); getJob.mockReset(); });

it('stops polling Redis when the client cancels the stream (review I7)', async () => {
  vi.useFakeTimers();
  getJob.mockResolvedValue({ id: 'j', status: 'running', version: 1, position: null, places: [] });
  const { GET } = await import('../route');
  const res = await GET(new Request('http://x/api/search/j/events') as never, { params: Promise.resolve({ id: 'j' }) } as never);
  const reader = res.body!.getReader();
  const first = await reader.read();
  expect(new TextDecoder().decode(first.value)).toContain('"status":"running"');
  await reader.cancel();
  const calls = getJob.mock.calls.length;
  await vi.advanceTimersByTimeAsync(30_000); // several polls + a ping
  expect(getJob.mock.calls.length).toBe(calls);
});
