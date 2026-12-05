'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { browserTimezone, type Account } from '@/hooks/useAccount';
import { getSupabase } from '@/lib/supabase/browser';
import { Divider, Field, GoogleButton, NOT_CONFIGURED, Notice, PasswordField, SubmitButton, authErrorMessage } from './ui';

export type AuthView = 'login' | 'signup' | 'forgot' | 'reset';

type Props = {
  view: AuthView | null;
  onView: (v: AuthView | null) => void;
  account: Account;
  /** Where to land after Google sign-in or an email link (e.g. the current search). */
  returnTo: string;
  /** Message from a failed email link or Google sign-in. */
  initialError?: string | null;
};

const RESEND_WAIT_S = 60;
const callbackUrl = (next: string, extra = '') =>
  `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}${extra}`;

/** Popup for log in / sign up / password reset. A centered dialog on desktop, a bottom sheet on phones. */
export default function AuthModal({ view, onView, account, returnTo, initialError }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const close = () => onView(null);

  // Escape closes; keep Tab inside the popup; lock page scroll while open.
  useEffect(() => {
    if (!view) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const restoreFocus = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onView(null);
      if (e.key !== 'Tab' || !panel.current) return;
      const items = panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled])');
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
      restoreFocus?.focus?.();
    };
  }, [view, onView]);

  // Focus the first field whenever the view changes.
  useEffect(() => {
    if (!view) return;
    const t = setTimeout(() => panel.current?.querySelector<HTMLElement>('input, button[type=submit]')?.focus(), 60);
    return () => clearTimeout(t);
  }, [view]);

  // Signed in from this popup (or another tab): nothing left to do here.
  const signedIn = !!account.user;
  useEffect(() => {
    if (signedIn && (view === 'login' || view === 'signup')) onView(null);
  }, [signedIn, view, onView]);

  if (!view) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain">
      <div className="modal-backdrop fixed inset-0 bg-black/60 backdrop-blur-sm" aria-hidden />
      {/* Clicking the empty area around the popup closes it */}
      <div className="relative flex min-h-full items-end justify-center pt-10 sm:items-center sm:p-6" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
        className="modal-panel relative w-full rounded-t-3xl border border-white/10 bg-surface shadow-2xl shadow-black/70 sm:max-w-[24rem] sm:rounded-2xl"
      >
        {/* Grab handle: a familiar "this is a sheet" cue on phones */}
        <div className="flex justify-center pt-2 sm:hidden" aria-hidden>
          <span className="h-1 w-10 rounded-full bg-white/15" />
        </div>
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute right-2.5 top-2.5 grid size-9 place-items-center rounded-full text-muted transition hover:bg-white/5 hover:text-text cursor-pointer sm:right-3 sm:top-3"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        <div className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-6 sm:pt-6">
          {view === 'login' && <LoginView key="login" onView={onView} returnTo={returnTo} initialError={initialError} />}
          {view === 'signup' && <SignupView key="signup" onView={onView} returnTo={returnTo} />}
          {view === 'forgot' && <ForgotView key="forgot" onView={onView} />}
          {view === 'reset' && <ResetView key="reset" onView={onView} account={account} />}
        </div>
      </div>
      </div>
    </div>,
    document.body,
  );
}

function Heading({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
  return (
    <div className="mb-4 pr-10">
      <h2 id="auth-title" className="text-xl font-semibold tracking-tight">{title}</h2>
      {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
    </div>
  );
}

function SwitchLine({ children }: { children: ReactNode }) {
  return <p className="mt-4 text-center text-sm text-muted">{children}</p>;
}

function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="font-medium text-accent-text hover:underline cursor-pointer">
      {children}
    </button>
  );
}

function LoginView({ onView, returnTo, initialError }: { onView: (v: AuthView) => void; returnTo: string; initialError?: string | null }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [resent, setResent] = useState(false);

  return (
    <>
      <Heading title="Log in" subtitle="Welcome back. Your free results are waiting." />
      <GoogleButton next={returnTo} onError={setError} />
      <Divider />
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const supabase = getSupabase();
          if (!supabase) return setError(NOT_CONFIGURED);
          setBusy(true);
          setError(null);
          setUnconfirmed(false);
          const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
          setBusy(false);
          if (err) {
            setUnconfirmed(err.code === 'email_not_confirmed');
            setError(authErrorMessage(err));
          }
          // On success the popup closes itself once the session arrives.
        }}
      >
        {error && (
          <Notice tone="error">
            {error}
            {unconfirmed && (resent ? (
              <span className="mt-1 block text-muted">We’ve sent a new confirmation link. Check your inbox and spam folder.</span>
            ) : (
              <button
                type="button"
                className="mt-1 block font-medium text-accent-text hover:underline cursor-pointer"
                onClick={async () => {
                  await getSupabase()?.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: callbackUrl(returnTo, '&welcome=1') } });
                  setResent(true);
                }}
              >
                Send the confirmation email again
              </button>
            ))}
          </Notice>
        )}
        <Field label="Email" type="email" name="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
        <PasswordField
          label="Password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)}
          aside={<button type="button" onClick={() => onView('forgot')} className="text-xs text-muted hover:text-accent-text cursor-pointer">Forgot password?</button>}
        />
        <SubmitButton busy={busy}>{busy ? 'Logging in…' : 'Log in'}</SubmitButton>
      </form>
      <SwitchLine>New here? <LinkButton onClick={() => onView('signup')}>Create a free account</LinkButton></SwitchLine>
    </>
  );
}

function SignupView({ onView, returnTo }: { onView: (v: AuthView) => void; returnTo: string }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const redirectTo = () => callbackUrl(returnTo, '&welcome=1');

  if (sentTo) {
    return (
      <>
        <div className="mb-3 grid size-11 place-items-center rounded-full bg-accent/15 text-accent-text" aria-hidden>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></svg>
        </div>
        <Heading title="Check your email" subtitle={<>We sent a confirmation link to <span className="text-text">{sentTo}</span>.</>} />
        <div className="space-y-3 text-sm text-muted">
          <p>Click the link to activate your account. You&apos;ll come straight back, signed in, with 100 free results for today.</p>
          <p>Can&apos;t find it? Check your spam or promotions folder.</p>
          <button
            type="button"
            disabled={resendIn > 0}
            onClick={async () => {
              setError(null);
              const res = await getSupabase()?.auth.resend({ type: 'signup', email: sentTo, options: { emailRedirectTo: redirectTo() } });
              if (res?.error) setError(authErrorMessage(res.error));
              setResendIn(RESEND_WAIT_S);
            }}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-line text-sm font-medium text-text transition hover:border-line-strong disabled:text-muted disabled:cursor-not-allowed cursor-pointer"
          >
            {resendIn > 0 ? `Email sent. Resend in ${resendIn}s` : 'Resend the email'}
          </button>
          {error && <Notice tone="error">{error}</Notice>}
          <button type="button" onClick={() => { setSentTo(null); setError(null); }} className="w-full text-center text-xs hover:text-text cursor-pointer">
            Used the wrong email? Start over
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <Heading title="Create your free account" subtitle="100 results a day, free. Resets at midnight your time." />
      <GoogleButton next={returnTo} onError={setError} />
      <Divider />
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const supabase = getSupabase();
          if (!supabase) return setError(NOT_CONFIGURED);
          if (password.length < 8) return setError('Please use at least 8 characters for your password.');
          setBusy(true);
          setError(null);
          const cleanEmail = email.trim();
          const { data, error: err } = await supabase.auth.signUp({
            email: cleanEmail,
            password,
            options: { data: { full_name: name.trim(), timezone: browserTimezone() }, emailRedirectTo: redirectTo() },
          });
          setBusy(false);
          if (err) return setError(authErrorMessage(err));
          if (data.session) return; // email confirmation is off: already signed in, popup closes
          // Supabase hides whether an email is registered; an empty identity list means it already was.
          if (data.user && data.user.identities?.length === 0) {
            return setError('An account with this email already exists. Try logging in instead.');
          }
          setSentTo(cleanEmail);
          setResendIn(RESEND_WAIT_S);
        }}
      >
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Full name" name="name" autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Smith" />
        <Field label="Email" type="email" name="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
        <PasswordField label="Password" name="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
        <SubmitButton busy={busy}>{busy ? 'Creating account…' : 'Create free account'}</SubmitButton>
      </form>
      <SwitchLine>Already have an account? <LinkButton onClick={() => onView('login')}>Log in</LinkButton></SwitchLine>
    </>
  );
}

function ForgotView({ onView }: { onView: (v: AuthView) => void }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  return (
    <>
      <Heading title="Reset your password" subtitle="Enter the email you signed up with and we’ll send you a link to choose a new password." />
      {sentTo ? (
        <Notice tone="success">
          If an account exists for <span className="font-medium">{sentTo}</span>, a reset link is on its way. Check your inbox and spam folder.
        </Notice>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const supabase = getSupabase();
            if (!supabase) return setError(NOT_CONFIGURED);
            setBusy(true);
            setError(null);
            const clean = email.trim();
            const { error: err } = await supabase.auth.resetPasswordForEmail(clean, { redirectTo: callbackUrl('/?auth=reset') });
            setBusy(false);
            // Don't reveal whether the email is registered: only show real failures like rate limits.
            if (err && err.status === 429) return setError(authErrorMessage(err));
            setSentTo(clean);
          }}
        >
          {error && <Notice tone="error">{error}</Notice>}
          <Field label="Email" type="email" name="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
          <SubmitButton busy={busy}>{busy ? 'Sending…' : 'Send reset link'}</SubmitButton>
        </form>
      )}
      <SwitchLine>Remembered it? <LinkButton onClick={() => onView('login')}>Back to log in</LinkButton></SwitchLine>
    </>
  );
}

/** Opened by the reset email: /auth/callback has already signed the visitor in. */
function ResetView({ onView, account }: { onView: (v: AuthView | null) => void; account: Account }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (account.ready && !account.user && !done) {
    return (
      <>
        <Heading title="This link has expired" subtitle="Password reset links work once and expire after a while." />
        <button type="button" onClick={() => onView('forgot')} className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-accent text-sm font-semibold text-accent-ink transition hover:brightness-110 cursor-pointer">
          Send me a new link
        </button>
      </>
    );
  }

  if (done) {
    return (
      <>
        <Heading title="Password changed" />
        <Notice tone="success">Your new password is saved and you&apos;re signed in.</Notice>
        <button type="button" onClick={() => onView(null)} className="mt-3 inline-flex h-11 sm:h-10 w-full items-center justify-center rounded-xl bg-accent text-sm font-semibold text-accent-ink transition hover:brightness-110 cursor-pointer">
          Start searching
        </button>
      </>
    );
  }

  return (
    <>
      <Heading title="Choose a new password" subtitle={account.user?.email ? <>For {account.user.email}</> : undefined} />
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const supabase = getSupabase();
          if (!supabase) return setError(NOT_CONFIGURED);
          if (password.length < 8) return setError('Please use at least 8 characters for your password.');
          if (password !== confirm) return setError('The two passwords don’t match.');
          setBusy(true);
          setError(null);
          const { error: err } = await supabase.auth.updateUser({ password });
          setBusy(false);
          if (err) return setError(authErrorMessage(err));
          setDone(true);
        }}
      >
        {error && <Notice tone="error">{error}</Notice>}
        <PasswordField label="New password" name="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 8 characters." />
        <PasswordField label="Confirm new password" name="confirm" autoComplete="new-password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <SubmitButton busy={busy || !account.ready}>{busy ? 'Saving…' : 'Save new password'}</SubmitButton>
      </form>
    </>
  );
}
