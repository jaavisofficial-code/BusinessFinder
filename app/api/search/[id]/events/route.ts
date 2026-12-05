import type { NextRequest } from 'next/server';
import { getJob } from '@/lib/jobs';

const POLL_MS = 1000;
const PING_MS = 15000;

/** Server-sent events: pushes the job state whenever it changes, then `end` once finished. */
export async function GET(req: NextRequest, ctx: RouteContext<'/api/search/[id]/events'>) {
  const { id } = await ctx.params;
  const enc = new TextEncoder();
  let stop = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let busy = false;
      let lastKey = '';
      const send = (chunk: string) => {
        if (closed) return;
        try { controller.enqueue(enc.encode(chunk)); } catch { close(); } // client went away
      };
      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(poll);
        clearInterval(ping);
        try { controller.close(); } catch { /* already closed */ }
      };

      const tick = async () => {
        if (closed || busy) return;
        busy = true;
        try {
          const job = await getJob(id);
          if (!job) { send('event: gone\ndata: {}\n\n'); return close(); }
          const key = `${job.version}:${job.position}`;
          if (key !== lastKey) { lastKey = key; send(`data: ${JSON.stringify(job)}\n\n`); }
          if (job.status === 'done' || job.status === 'failed') { send('event: end\ndata: {}\n\n'); close(); }
        } catch (err) {
          console.error('[api] events poll failed:', err);
        } finally {
          busy = false;
        }
      };

      const poll = setInterval(tick, POLL_MS);
      const ping = setInterval(() => send(': ping\n\n'), PING_MS);
      req.signal.addEventListener('abort', close);
      stop = close;
      void tick();
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
