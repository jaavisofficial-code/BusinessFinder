'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthShell, Divider, Field, GoogleButton, NOT_CONFIGURED, Notice, PasswordField, SubmitButton, authErrorMessage } from '@/components/auth/ui';
import { browserTimezone, useAccount } from '@/hooks/useAccount';
import { getSupabase } from '@/lib/supabase/browser';
import { safeNext } from '@/lib/supabase/config';

const RESEND_WAIT_S = 60;

export default function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const account = useAccount();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (account.ready && account.user) router.replace(next);
  }, [account.ready, account.user, next, router]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}&welcome=1`;
  const withNext = (path: string) => (next === '/' ? path : `${path}?next=${encodeURIComponent(next)}`);

  if (sentTo) {
    return (
      <AuthShell title="Check your email" subtitle={<>We sent a confirmation link to <span className="text-text">{sentTo}</span>.</>}>
        <div className="space-y-4 text-sm text-muted">
          <p>Click the link in that email to activate your account. You&apos;ll come straight back here, signed in, with 100 free results for today.</p>
          <p>Can&apos;t find it? Check your spam or promotions folder.</p>
          <button
            type="button"
            disabled={resendIn > 0}
            onClick={async () => {
              setError(null);
              const { error: err } = (await getSupabase()?.auth.resend({ type: 'signup', email: sentTo, options: { emailRedirectTo: redirectTo() } })) ?? { error: null };
              if (err) setError(authErrorMessage(err));
              setResendIn(RESEND_WAIT_S);
            }}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-line text-sm font-medium text-text transition hover:border-line-strong disabled:text-muted disabled:cursor-not-allowed cursor-pointer"
          >
            {resendIn > 0 ? `Email sent. You can resend in ${resendIn}s` : 'Resend the email'}
          </button>
          {error && <Notice tone="error">{error}</Notice>}
          <button type="button" onClick={() => { setSentTo(null); setError(null); }} className="w-full text-center text-xs hover:text-text cursor-pointer">
            Used the wrong email? Start over
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create your free account"
      subtitle="100 results a day, free. Resets at midnight your time."
      footer={<>Already have an account? <Link href={withNext('/login')} className="font-medium text-accent-text hover:underline">Log in</Link></>}
    >
      <GoogleButton next={next} onError={setError} />
      <Divider />
      <form
        className="space-y-4"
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
            options: {
              data: { full_name: name.trim(), timezone: browserTimezone() },
              emailRedirectTo: redirectTo(),
            },
          });
          setBusy(false);
          if (err) return setError(authErrorMessage(err));
          // Email confirmation turned off in Supabase: already signed in.
          if (data.session) return router.replace(next);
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
        <Field label="Email" type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
        <PasswordField label="Password" name="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 8 characters." />
        <SubmitButton busy={busy}>{busy ? 'Creating account…' : 'Create free account'}</SubmitButton>
        <p className="text-center text-xs text-muted">We&apos;ll email you a link to confirm your address.</p>
      </form>
    </AuthShell>
  );
}
