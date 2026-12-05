'use client';

import Image from 'next/image';
import { useMemo, useState } from 'react';
import { toCsv } from '@/lib/csv';
import { applyView, paginate, PAGE_SIZE, type ViewOptions } from '@/lib/view';
import { useSearchJob } from '@/hooks/useSearchJob';
import Pagination from './Pagination';
import ResultsTable from './ResultsTable';
import SearchBar from './SearchBar';
import StatusBar from './StatusBar';
import Toolbar from './Toolbar';

const EXAMPLES = ['Dental clinics in Austin, TX', 'Law firms in Chicago', 'Software houses in Islamabad', 'Coffee roasters in Seattle'];

function downloadCsv(csv: string, query: string) {
  const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'results';
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `businessfinder-${slug}-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function BusinessFinder() {
  const { state, error, expired, busy, start, reset } = useSearchJob();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(25);
  const [view, setView] = useState<ViewOptions>({ text: '', onlyEmail: false, onlyWebsite: false });
  const [page, setPage] = useState(1);

  // Restore the search box when following a shared/refreshed ?job= link.
  const [syncedJob, setSyncedJob] = useState<string | null>(null);
  if (state && state.id !== syncedJob) {
    setSyncedJob(state.id);
    setQuery((q) => q || state.query);
    setLimit(state.limit);
  }

  const filtered = useMemo(() => applyView(state?.places ?? [], view), [state?.places, view]);
  const current = paginate(filtered, page);
  const hasResults = !!state && state.places.length > 0;
  const showHero = !state;

  const search = (q: string, n: number) => {
    setQuery(q);
    setPage(1);
    setView({ text: '', onlyEmail: false, onlyWebsite: false });
    void start(q, n);
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 sm:px-6">
      <header className="flex items-center justify-between py-6">
        <button onClick={() => { reset(); setQuery(''); }} className="flex items-center gap-2.5 cursor-pointer" aria-label="BusinessFinder home">
          <Image src="/logo-mark.png" alt="" width={32} height={32} priority className="size-8 rounded-lg ring-1 ring-line" />
          <span className="text-[15px] font-semibold tracking-tight">BusinessFinder</span>
        </button>
      </header>

      <main className={`flex flex-1 flex-col ${showHero ? 'justify-center pb-24' : 'pt-4'}`}>
        {showHero && (
          <div className="mb-8 text-center">
            <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-5xl">
              Find businesses.<br /><span className="text-accent-text">Get their emails.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-md text-sm text-muted sm:text-base">
              Type what you&apos;re looking for and where. We&apos;ll list real businesses with their email, website and phone, up to 100 at a time.
            </p>
          </div>
        )}

        <div className={showHero ? 'mx-auto w-full max-w-3xl' : 'w-full'}>
          <SearchBar query={query} limit={limit} onQueryChange={setQuery} onLimitChange={setLimit} busy={busy} onSearch={search} />

          {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
          {expired && !error && (
            <p className="mt-3 text-sm text-muted">This search has expired — results are kept for one hour. Run it again to get fresh results.</p>
          )}

          {showHero && (
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => search(ex, limit)}
                  disabled={busy}
                  className="rounded-full border border-line px-3.5 py-1.5 text-sm text-muted transition hover:border-accent/60 hover:text-accent-text cursor-pointer disabled:opacity-40"
                >
                  {ex}
                </button>
              ))}
            </div>
          )}
        </div>

        {state && (
          <section className="mt-8 space-y-5 pb-16" aria-label="Results">
            <StatusBar state={state} />

            {hasResults && (
              <>
                <Toolbar
                  view={view}
                  onChange={(v) => { setView(v); setPage(1); }}
                  shown={filtered.length}
                  total={state.places.length}
                  canExport={filtered.length > 0}
                  onExport={() => downloadCsv(toCsv(filtered), state.query)}
                />
                {filtered.length ? (
                  <ResultsTable places={current.rows} offset={(current.page - 1) * PAGE_SIZE} />
                ) : (
                  <p className="rounded-2xl border border-line py-12 text-center text-sm text-muted">No results match these filters.</p>
                )}
                <Pagination page={current.page} pages={current.pages} onPage={(p) => { setPage(p); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
              </>
            )}

            {state.status === 'done' && !hasResults && (
              <div className="rounded-2xl border border-line py-16 text-center">
                <p className="font-medium">No businesses found</p>
                <p className="mt-1 text-sm text-muted">Try a broader search, or include a city — e.g. &ldquo;Plumbers in Denver&rdquo;.</p>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
