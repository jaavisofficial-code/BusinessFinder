'use client';

import type { SearchState } from '@/lib/types';

type StepState = 'done' | 'active' | 'waiting';
type Step = { title: string; detail: string; state: StepState };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : word.endsWith('s') ? 'es' : 's'}`;

function steps(s: SearchState): Step[] {
  const n = s.places.length;
  const phaseIndex = s.status === 'starting' ? -1 : s.phase === 'listing' ? 0 : s.phase === 'details' ? 1 : 2;
  const state = (i: number): StepState => (i < phaseIndex ? 'done' : i === phaseIndex ? 'active' : 'waiting');
  return [
    { title: 'Finding businesses', detail: phaseIndex <= 0 ? (s.listed ? `${s.listed} so far` : 'Looking…') : `${s.listed} found`, state: state(0) },
    { title: 'Collecting details', detail: phaseIndex < 1 ? 'Up next' : `${n} of ${s.listed}`, state: state(1) },
    { title: 'Finding emails', detail: n === 0 ? 'Up next' : `${s.emailsChecked} of ${n} websites checked`, state: state(2) },
  ];
}

function progressOf(s: SearchState): number {
  const n = s.places.length;
  if (s.phase === 'listing') return 0.05 + 0.2 * (s.listed / s.limit);
  if (s.phase === 'details') return 0.25 + 0.5 * (n / Math.max(1, s.listed));
  if (s.phase === 'emails') return 0.75 + 0.25 * (s.emailsChecked / Math.max(1, n));
  return 0.03;
}

function StepIcon({ state }: { state: StepState }) {
  if (state === 'done') {
    return (
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-accent-ink" aria-hidden>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5"><path d="M5 12.5 10 17 19 7" /></svg>
      </span>
    );
  }
  if (state === 'active') {
    return (
      <span className="relative grid size-6 shrink-0 place-items-center" aria-hidden>
        <span className="absolute inset-0 rounded-full border-2 border-line-strong" />
        <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-accent-text motion-reduce:animate-none" />
        <span className="size-1.5 rounded-full bg-accent-text" />
      </span>
    );
  }
  return <span className="size-6 shrink-0 rounded-full border-2 border-line" aria-hidden />;
}

function Progress({ state, onStop }: { state: SearchState; onStop?: () => void }) {
  const queued = state.status === 'starting';
  const heading = queued ? 'Starting your search…' : 'Searching';
  const p = progressOf(state);

  return (
    <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5" aria-live="polite">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 text-sm sm:text-base">
          <span className="font-medium">{heading}</span>
          {!queued && <span className="text-muted"> for “<span className="text-text">{state.query}</span>”</span>}
        </p>
        <div className="flex items-center gap-3">
          {!queued && (
            <p className="text-sm tabular-nums text-muted">
              <span className="text-text font-medium">{state.places.length}</span> / {state.limit} businesses
            </p>
          )}
          {onStop && (
            <button
              type="button"
              onClick={onStop}
              className="rounded-lg border border-line px-2.5 py-1 text-xs font-medium text-muted transition hover:border-line-strong hover:text-text cursor-pointer"
            >
              Stop
            </button>
          )}
        </div>
      </div>
      {queued && <p className="mt-1 text-xs text-muted">The first search after a quiet spell can take a few extra seconds to start.</p>}

      <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="Search progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={queued ? undefined : Math.round(p * 100)}>
        {queued ? (
          <div className="indeterminate h-full w-2/5 rounded-full bg-accent" />
        ) : (
          <div className="h-full rounded-full bg-linear-to-r from-accent to-accent-text transition-[width] duration-700 ease-out" style={{ width: `${Math.max(3, Math.min(100, p * 100))}%` }} />
        )}
      </div>

      <ol className="mt-5 grid gap-3 sm:grid-cols-3 sm:gap-4">
        {steps(state).map((step, i) => (
          <li key={step.title} className="flex items-center gap-3 sm:items-start">
            <StepIcon state={step.state} />
            <div className="min-w-0">
              <p className={`text-sm font-medium ${step.state === 'waiting' ? 'text-muted' : 'text-text'}`}>
                <span className="sr-only">Step {i + 1}: </span>{step.title}
              </p>
              <p className="truncate text-xs tabular-nums text-muted">{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Summary({ state }: { state: SearchState }) {
  const n = state.places.length;
  const withEmail = state.places.filter((p) => p.emails.length).length;
  const note = state.status === 'stopped'
    ? 'You stopped this search. Showing what was found so far.'
    : state.partial
      ? `Stopped at ${n} of ${state.limit} to stay within the time limit. Try a smaller number for complete results.`
      : null;
  return (
    <div aria-live="polite">
    <div className="flex items-start gap-3 text-sm">
      <span className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-accent text-accent-ink" aria-hidden>
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4"><path d="M5 12.5 10 17 19 7" /></svg>
      </span>
      {n === 0 ? (
        <span>{state.status === 'stopped' ? 'Search stopped' : 'Search complete'}</span>
      ) : (
        <span className="min-w-0">
          <span className="font-medium">{plural(n, 'business')}</span>
          <span className="text-muted"> · {withEmail} with email · for “{state.query}”</span>
        </span>
      )}
    </div>
    {note && <p className="mt-1.5 pl-8 text-xs text-muted">{note}</p>}
    </div>
  );
}

export default function StatusBar({ state, onStop }: { state: SearchState; onStop?: () => void }) {
  if (state.status === 'done' || state.status === 'stopped') return <Summary state={state} />;
  if (state.status === 'failed') {
    const n = state.places.length;
    return (
      <div role="alert" className="flex gap-3 rounded-2xl border border-danger/40 bg-danger/10 p-4 text-sm">
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mt-px shrink-0 text-danger">
          <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" />
        </svg>
        <div>
          <p className="text-text">{state.error?.message ?? 'The search stopped unexpectedly.'}</p>
          {n > 0 && <p className="mt-0.5 text-muted">Showing the {plural(n, 'business')} found before it stopped.</p>}
        </div>
      </div>
    );
  }
  return <Progress state={state} onStop={onStop} />;
}
