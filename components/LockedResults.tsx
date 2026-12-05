'use client';

import type { ReactNode } from 'react';
import type { AuthView } from './auth/AuthModal';

type Props = {
  found: number;
  withEmail: number;
  searching: boolean;
  /** Logged in but still looking at the preview: it unlocks as soon as it can. */
  signedIn: boolean;
  unlocking: boolean;
  onOpen: (v: AuthView) => void;
  children: ReactNode;
};

/**
 * Signed-out preview. The rows underneath hold placeholder text from the server (the real
 * names, emails and phones are never sent), blurred so the page still shows what you'd get.
 */
export default function LockedResults({ found, withEmail, searching, signedIn, unlocking, onOpen, children }: Props) {
  const headline = searching
    ? `${found} ${found === 1 ? 'business' : 'businesses'} found so far`
    : `${found} ${found === 1 ? 'business' : 'businesses'} found`;

  return (
    <div className="relative">
      <div className="pointer-events-none select-none blur-[7px] saturate-50" aria-hidden inert>
        {children}
      </div>

      <div className="absolute inset-0 bg-linear-to-b from-bg/10 via-bg/40 to-bg/90" aria-hidden />

      <div className="absolute inset-x-0 top-0 flex justify-center px-3 pt-6 sm:pt-12">
        <div className="sticky top-6 w-full max-w-md rounded-2xl border border-line-strong bg-surface/95 p-5 text-center shadow-2xl shadow-black/60 backdrop-blur sm:p-7">
          <span className="mx-auto grid size-11 place-items-center rounded-full bg-accent/15 text-accent-text" aria-hidden>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
            </svg>
          </span>
          {signedIn ? (
            <>
              <h2 className="mt-4 text-lg font-semibold tracking-tight sm:text-xl">
                {unlocking || !searching ? 'Unlocking your results…' : 'You’re logged in'}
              </h2>
              <p className="mt-2 text-sm text-muted">
                {unlocking || !searching
                  ? 'Your preview is turning into full results. This takes a second.'
                  : 'Your results will unlock as soon as this search finishes.'}
              </p>
              <span className="mx-auto mt-4 block size-5 animate-spin rounded-full border-2 border-line-strong border-t-accent-text motion-reduce:animate-none" aria-hidden />
            </>
          ) : (
            <>
              <h2 className="mt-4 text-lg font-semibold tracking-tight sm:text-xl">Log in for free to see these results</h2>
              <p className="mt-2 text-sm text-muted">
                <span className="text-text">{headline}</span>
                {withEmail > 0 && <>, <span className="text-text">{withEmail} with email addresses</span></>}.
                {' '}A free account shows every name, email, website and phone number, with up to 100 results a day.
              </p>
              <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
                <button type="button" onClick={() => onOpen('signup')} className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-6 text-sm font-semibold text-accent-ink transition hover:brightness-110 cursor-pointer">
                  Sign up free
                </button>
                <button type="button" onClick={() => onOpen('login')} className="inline-flex h-11 items-center justify-center rounded-xl border border-line px-6 text-sm font-medium text-text transition hover:border-line-strong cursor-pointer">
                  Log in
                </button>
              </div>
              <p className="mt-3 text-xs text-muted">No credit card needed. Your results unlock right after you log in, with no new search.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
