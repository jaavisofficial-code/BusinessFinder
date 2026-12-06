'use client';

import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { getSupabase } from '@/lib/supabase/browser';

export function Field({ label, hint, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <input
        {...props}
        className="h-11 sm:h-10 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-base text-text placeholder:text-muted/60 outline-none transition focus:border-accent sm:text-sm"
      />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

const Eye = ({ off }: { off: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="3" />
    {off && <path d="M4 4l16 16" />}
  </svg>
);

/** Password input with an eye button to show or hide what's typed. */
export function PasswordField({ label, hint, aside, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; aside?: ReactNode }) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        {aside}
      </div>
      <span className="relative block">
        <input
          {...props}
          id={id}
          type={shown ? 'text' : 'password'}
          className="h-11 sm:h-10 w-full rounded-xl border border-line bg-surface-2 pl-3.5 pr-12 text-base text-text placeholder:text-muted/60 outline-none transition focus:border-accent sm:text-sm"
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          className="absolute inset-y-0 right-1 my-1 grid w-10 place-items-center rounded-lg text-muted transition hover:bg-white/5 hover:text-text cursor-pointer"
          aria-label={shown ? 'Hide password' : 'Show password'}
          aria-pressed={shown}
        >
          <Eye off={shown} />
        </button>
      </span>
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </div>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="inline-flex h-11 sm:h-10 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-ink transition hover:brightness-110 active:scale-[0.99] disabled:opacity-70 disabled:cursor-progress cursor-pointer"
    >
      {busy && <span className="size-3.5 animate-spin rounded-full border-2 border-accent-ink/30 border-t-accent-ink motion-reduce:animate-none" aria-hidden />}
      {children}
    </button>
  );
}

export function Notice({ tone, children }: { tone: 'error' | 'success' | 'info'; children: ReactNode }) {
  const styles = {
    error: 'border-danger/40 bg-danger/10',
    success: 'border-accent/40 bg-accent/10',
    info: 'border-line bg-surface-2',
  }[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-3 py-2.5 text-sm ${styles}`}>
      {children}
    </div>
  );
}

export function Divider() {
  return (
    <div className="my-3.5 flex items-center gap-3 text-xs text-muted" aria-hidden>
      <span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" />
    </div>
  );
}

/** "Continue with Google": Supabase sends the visitor to Google, then back to /auth/callback. */
export function GoogleButton({ next, onError }: { next: string; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        const supabase = getSupabase();
        if (!supabase) return onError(NOT_CONFIGURED);
        setBusy(true);
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
        });
        if (error) {
          setBusy(false);
          onError('Google sign-in isn’t available right now. Please use your email instead.');
        }
      }}
      className="inline-flex h-11 sm:h-10 w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-surface-2 text-sm font-medium text-text transition hover:border-line-strong disabled:opacity-70 cursor-pointer"
    >
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
      {busy ? 'Opening Google…' : 'Continue with Google'}
    </button>
  );
}

export const NOT_CONFIGURED = 'Accounts aren’t set up on this site yet. Please try again later.';

/** Friendly text for Supabase auth errors. */
export function authErrorMessage(err: { code?: string; message?: string; status?: number } | null): string {
  switch (err?.code) {
    case 'invalid_credentials': return 'That email and password don’t match. Please try again.';
    case 'email_not_confirmed': return 'Please confirm your email first. We sent you a link when you signed up.';
    case 'user_already_exists':
    case 'email_exists': return 'An account with this email already exists. Try logging in instead.';
    case 'weak_password': return 'Please choose a stronger password: at least 8 characters, mixing letters and numbers.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit': return 'Too many attempts. Please wait a minute and try again.';
    case 'same_password': return 'Your new password must be different from the old one.';
    case 'email_address_invalid': return 'Please enter a valid email address.';
    case 'signup_disabled': return 'New sign-ups are paused right now. Please try again later.';
  }
  if (err?.status === 429) return 'Too many attempts. Please wait a minute and try again.';
  const msg = err?.message?.toLowerCase() ?? '';
  // Supabase reports email-sending (SMTP) problems as a 500 with this wording.
  if (msg.includes('sending') && msg.includes('email')) {
    return 'We couldn’t send the confirmation email right now. Please try again in a few minutes.';
  }
  if (msg.includes('database error')) return 'We couldn’t create your account right now. Please try again in a few minutes.';
  return 'Something went wrong. Please try again.';
}
