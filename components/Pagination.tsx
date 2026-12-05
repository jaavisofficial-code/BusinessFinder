type Props = { page: number; pages: number; onPage: (p: number) => void };

function pageList(page: number, pages: number): (number | '…')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const sorted = [...set].sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  sorted.forEach((p, i) => { if (i && p - sorted[i - 1] > 1) out.push('…'); out.push(p); });
  return out;
}

export default function Pagination({ page, pages, onPage }: Props) {
  if (pages <= 1) return null;
  const btn = 'h-9 min-w-8 sm:min-w-9 rounded-lg px-2 sm:px-3 text-sm transition cursor-pointer disabled:opacity-30 disabled:pointer-events-none';
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-center gap-0.5 sm:gap-1">
      <button className={`${btn} text-muted hover:text-text`} disabled={page === 1} onClick={() => onPage(page - 1)} aria-label="Previous page">‹</button>
      {pageList(page, pages).map((p, i) =>
        p === '…' ? <span key={`e${i}`} className="px-2 text-muted">…</span> : (
          <button
            key={p}
            onClick={() => onPage(p)}
            aria-current={p === page ? 'page' : undefined}
            className={`${btn} ${p === page ? 'bg-accent text-accent-ink font-semibold' : 'text-muted hover:text-text hover:bg-surface-2'}`}
          >
            {p}
          </button>
        ),
      )}
      <button className={`${btn} text-muted hover:text-text`} disabled={page === pages} onClick={() => onPage(page + 1)} aria-label="Next page">›</button>
    </nav>
  );
}
