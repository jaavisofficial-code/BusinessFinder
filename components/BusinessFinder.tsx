'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { toCsv } from '@/lib/csv';
import { LIMIT_OPTIONS, type SearchState } from '@/lib/types';
import { applyView, paginate, PAGE_SIZE, type ViewOptions } from '@/lib/view';
import { timeUntil, useAccount } from '@/hooks/useAccount';
import { useNow } from '@/hooks/useNow';
import { useSearch } from '@/hooks/useSearch';
import AccountArea from './AccountArea';
import AuthModal, { type AuthView } from './auth/AuthModal';
import LockedResults from './LockedResults';
import Pagination from './Pagination';
import ResultsTable from './ResultsTable';
import SearchBar from './SearchBar';
import SiteHeader from './SiteHeader';
import StatusBar from './StatusBar';
import Toolbar from './Toolbar';

const EXAMPLES = ['Dental clinics in Austin, TX', 'Law firms in Chicago', 'Software houses in Islamabad', 'Coffee roasters in Seattle'];

const PERKS = [
  { title: '100 free results a day', body: 'Create a free account. No credit card, no trial that runs out.' },
  { title: 'Resets at your midnight', body: 'Your daily allowance renews at midnight wherever you are in the world.' },
  { title: 'Export to CSV', body: 'Download names, emails, websites and phones for your sheet or CRM.' },
];

function downloadCsv(csv: string, query: string) {
  const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'results';
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `businessfinder-${slug}-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// The address bar's query string, read without a render/hydration mismatch.
const noSubscribe = () => () => {};
const useLocationSearch = () => useSyncExternalStore(noSubscribe, () => window.location.search, () => '');

function clearUrlParams(...names: string[]) {
  const url = new URL(window.location.href);
  names.forEach((n) => url.searchParams.delete(n));
  window.history.replaceState(null, '', url);
}

/** A link back to this exact search, used to re-run it after logging in. */
const searchPath = (q: string, n: number) => `/?${new URLSearchParams({ q, n: String(n) })}`;

// A signed-out preview (with its sealed real results) is kept in this browser for a while, so it
// survives leaving the page to sign in with Google or to click the confirmation email.
const PREVIEW_KEY = 'businessfinder:preview';
const PREVIEW_MAX_AGE_MS = 55 * 60_000; // the server accepts sealed results for 60 minutes
function savePreview(state: SearchState) {
  try { localStorage.setItem(PREVIEW_KEY, JSON.stringify({ savedAt: Date.now(), state })); } catch { /* storage full or blocked */ }
}
function loadPreview(): SearchState | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PREVIEW_KEY) ?? 'null') as { savedAt: number; state: SearchState } | null;
    if (saved && Date.now() - saved.savedAt < PREVIEW_MAX_AGE_MS && saved.state?.sealed) return saved.state;
  } catch { /* ignore */ }
  clearPreview();
  return null;
}
function clearPreview() {
  try { localStorage.removeItem(PREVIEW_KEY); } catch { /* ignore */ }
}

export default function BusinessFinder() {
  const account = useAccount();
  const { state, error, busy, unlocking, start, stop, reset, unlock, restore } = useSearch({ onQuota: account.setQuota });
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(25);
  const [view, setView] = useState<ViewOptions>({ text: '', onlyEmail: false, onlyWebsite: false });
  const [page, setPage] = useState(1);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [authView, setAuthView] = useState<AuthView | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const now = useNow(60_000);

  const locationSearch = useLocationSearch();
  const params = useMemo(() => new URLSearchParams(locationSearch), [locationSearch]);
  const welcome = params.get('welcome') === '1' && !welcomeDismissed;

  // ?auth=login|signup|reset opens the popup (email links, failed Google sign-in, old /login links).
  const authParam = params.get('auth');
  const [handledAuthParam, setHandledAuthParam] = useState<string | null>(null);
  if (authParam && authParam !== handledAuthParam && ['login', 'signup', 'forgot', 'reset'].includes(authParam)) {
    setHandledAuthParam(authParam);
    setAuthView(authParam as AuthView);
    const err = params.get('error');
    setAuthError(err === 'provider' ? 'Google sign-in was cancelled or didn’t complete. Please try again.' : err ? 'That link is invalid or has expired. Please log in, or request a new link.' : null);
  }
  const openAuth = (v: AuthView | null) => {
    setAuthView(v);
    setAuthError(null);
    if (v === null && authParam) clearUrlParams('auth', 'error');
  };

  const search = (q: string, n: number) => {
    setQuery(q);
    setLimit(n);
    setPage(1);
    setView({ text: '', onlyEmail: false, onlyWebsite: false });
    clearPreview();
    void start(q, n);
  };

  // Back from Google sign-in or the confirmation email: put the saved preview back (it unlocks
  // below), or, if there's none, run the search from ?q=…&n=… again.
  const resumed = useRef(false);
  const searchRef = useRef(search);
  const showSaved = (saved: SearchState) => {
    setQuery(saved.query);
    setLimit(saved.requested);
    restore(saved);
  };
  const showSavedRef = useRef(showSaved);
  useEffect(() => { searchRef.current = search; showSavedRef.current = showSaved; });
  useEffect(() => {
    if (resumed.current || !account.ready) return;
    resumed.current = true;
    const q = params.get('q')?.trim();
    const n = Number(params.get('n'));
    if (q) clearUrlParams('q', 'n');
    if (!account.user) return;
    const saved = loadPreview();
    if (saved) {
      showSavedRef.current(saved);
    } else if (q) {
      searchRef.current(q, (LIMIT_OPTIONS as readonly number[]).includes(n) ? n : 25);
    }
  }, [account.ready, account.user, params]);

  // Keep the latest finished preview, in case the visitor leaves to sign in.
  useEffect(() => {
    if (state?.access === 'preview' && state.sealed && !busy) savePreview(state);
  }, [state, busy]);

  // Signed in while a blurred preview is on screen: unlock its real results, no new search.
  // (If the preview is still running, this waits for it to finish.)
  const userId = account.user?.id ?? null;
  const handledPreview = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || !state || state.access !== 'preview' || busy) return;
    const key = state.sealed ?? `rerun:${state.query}:${state.requested}`;
    if (handledPreview.current === key) return;
    handledPreview.current = key;
    if (state.sealed) {
      const { query: q, requested } = state;
      void unlock(state.sealed).then((ok) => {
        clearPreview();
        if (!ok) searchRef.current(q, requested); // expired: search again
      });
    } else {
      searchRef.current(state.query, state.requested); // nothing sealed (e.g. no results): search again
    }
  }, [userId, state, busy, unlock]);

  // A finished search changes what's left today.
  const { refreshQuota } = account;
  const finished = !!state && state.access === 'full' && !busy;
  useEffect(() => { if (finished) refreshQuota(); }, [finished, refreshQuota]);

  const filtered = useMemo(() => applyView(state?.places ?? [], view), [state?.places, view]);
  const current = paginate(filtered, page);
  const hasResults = !!state && state.places.length > 0;
  const locked = state?.access === 'preview';
  const showHero = !state;
  const returnTo = state ? searchPath(state.query, state.requested) : query.trim().length >= 2 ? searchPath(query.trim(), limit) : '/';
  const ended = state && (state.status === 'done' || state.status === 'stopped');

  const q = account.quota;
  const left = q ? Math.max(0, q.limit - q.used) : null;

  return (
    <>
      <SiteHeader onHome={() => { reset(); setQuery(''); }} right={<AccountArea account={account} onOpen={openAuth} />} />
      <AuthModal view={authView} onView={openAuth} account={account} returnTo={returnTo} initialError={authError} />
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 sm:px-6">

      {welcome && (
        <div role="status" className="mt-2 flex items-center justify-between gap-3 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm">
          <span>Your email is confirmed. Welcome to BusinessFinder: you have {q?.limit ?? 100} free results to use today.</span>
          <button type="button" onClick={() => { setWelcomeDismissed(true); clearUrlParams('welcome'); }} className="shrink-0 text-muted hover:text-text cursor-pointer" aria-label="Dismiss">✕</button>
        </div>
      )}

      <main className={`flex flex-1 flex-col ${showHero ? 'justify-center pb-16 pt-6 sm:pb-24' : 'pt-4'}`}>
        {showHero && (
          <div className="mb-8 text-center">
            <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted">
              <span className="size-1.5 rounded-full bg-accent-text" aria-hidden />
              Free to use: 100 results a day with a free account
            </span>
            <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-5xl">
              Find businesses.<br /><span className="text-accent-text">Get their emails.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-md text-sm text-muted sm:text-base">
              Type what you&apos;re looking for and where. We&apos;ll list real businesses with their email, website and phone.
            </p>
          </div>
        )}

        <div className={showHero ? 'mx-auto w-full max-w-3xl' : 'w-full'}>
          <SearchBar query={query} limit={limit} onQueryChange={setQuery} onLimitChange={setLimit} busy={busy} onSearch={search} />

          {error ? (
            <p role="alert" className="mt-3 text-sm text-danger">{error}</p>
          ) : account.user && left !== null && q && (
            <p className="mt-3 text-xs text-muted sm:text-sm">
              <span className="text-text font-medium tabular-nums">{left}</span> of {q.limit} free results left today · resets at midnight your time ({timeUntil(q.resetsAt, now)})
            </p>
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

        {showHero && (
          <ul className="mx-auto mt-14 grid w-full max-w-4xl gap-3 sm:grid-cols-3 sm:gap-4">
            {PERKS.map((p) => (
              <li key={p.title} className="rounded-2xl border border-line bg-surface/60 p-4 sm:p-5">
                <p className="text-sm font-medium">{p.title}</p>
                <p className="mt-1 text-sm text-muted">{p.body}</p>
              </li>
            ))}
          </ul>
        )}

        {state && (
          <section className="mt-8 space-y-5 pb-16" aria-label="Results">
            <StatusBar state={state} onStop={busy ? stop : undefined} />

            {state.unlocked && state.places.length < state.requested && (
              <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span className="text-muted">
                  These are the <span className="text-text">{state.places.length}</span> businesses from your preview. You asked for {state.requested}.
                </span>
                <button type="button" onClick={() => search(state.query, state.requested)} disabled={busy} className="shrink-0 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:brightness-110 cursor-pointer disabled:opacity-60">
                  Get all {state.requested}
                </button>
              </div>
            )}

            {state.access === 'full' && !state.unlocked && state.limit < state.requested && (
              <p className="text-sm text-muted">
                You had {state.limit} free {state.limit === 1 ? 'result' : 'results'} left today, so this search is capped at {state.limit}.
              </p>
            )}

            {hasResults && locked && (
              <LockedResults
                found={state.places.length}
                withEmail={state.places.filter((p) => p.emails.length).length}
                searching={busy}
                signedIn={!!account.user}
                unlocking={unlocking}
                onOpen={openAuth}
              >
                <ResultsTable places={state.places} offset={0} />
              </LockedResults>
            )}

            {hasResults && !locked && (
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

            {ended && !hasResults && (
              <div className="rounded-2xl border border-line py-16 text-center">
                <p className="font-medium">No businesses found</p>
                <p className="mt-1 text-sm text-muted">Try a broader search, or include a city, e.g. &ldquo;Plumbers in Denver&rdquo;.</p>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
    </>
  );
}
