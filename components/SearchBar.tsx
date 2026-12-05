'use client';

import { LIMIT_OPTIONS } from '@/lib/types';
import Select from './Select';

const LIMITS = LIMIT_OPTIONS.map((n) => ({ value: n as number, label: `${n} results`, hint: ({ 10: 'About 15 seconds', 25: 'Under a minute', 50: 'About a minute', 100: '2–3 minutes' } as Record<number, string>)[n] }));

type Props = {
  query: string;
  limit: number;
  onQueryChange: (q: string) => void;
  onLimitChange: (n: number) => void;
  busy: boolean;
  onSearch: (query: string, limit: number) => void;
};

export default function SearchBar({ query, limit, onQueryChange: setQuery, onLimitChange: setLimit, busy, onSearch }: Props) {
  return (
    <form
      className="flex flex-col gap-2 sm:flex-row sm:items-stretch rounded-2xl border border-line bg-surface p-2 focus-within:border-accent transition-colors"
      onSubmit={(e) => {
        e.preventDefault();
        if (query.trim().length >= 2 && !busy) onSearch(query.trim(), limit);
      }}
    >
      <label className="sr-only" htmlFor="q">What businesses are you looking for?</label>
      <div className="flex flex-1 items-center gap-3 px-3">
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-muted">
          <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
        </svg>
        <input
          id="q"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. Dental clinics in Austin, TX"
          maxLength={120}
          autoComplete="off"
          autoFocus
          className="h-12 w-full min-w-0 bg-transparent text-base text-text placeholder:text-muted/70 outline-none focus-visible:outline-none"
        />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Select label="Number of results" value={limit} options={LIMITS} onChange={setLimit} className="sm:w-40" />
        <button
          type="submit"
          disabled={busy}
          className="h-12 rounded-xl bg-accent px-6 sm:px-7 text-sm font-semibold text-accent-ink transition hover:brightness-110 active:scale-[0.98] inline-flex items-center justify-center gap-2 disabled:opacity-80 disabled:cursor-progress cursor-pointer"
        >
          {busy && <span className="size-3.5 animate-spin rounded-full border-2 border-accent-ink/30 border-t-accent-ink motion-reduce:animate-none" aria-hidden />}
          {busy ? 'Searching…' : 'Search'}
        </button>
      </div>
    </form>
  );
}
