'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthShell, Divider, Field, GoogleButton, NOT_CONFIGURED, Notice, PasswordField, SubmitButton, authErrorMessage } from '@/components/auth/ui';
import { useAccount } from '@/hooks/useAccount';
import { getSupabase } from '@/lib/supabase/browser';
import { safeNext } from '@/lib/supabase/config';

const LINK_ERRORS: Record<string, string> = {
  link: 'That link is invalid or has expired. Please log in, or request a new link.',
  provider: 'Google sign-in was cancelled or didn’t complete. Please try again.',
};

export default function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const account = useAccount();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(LINK_ERRORS[params.get('error') ?? ''] ?? null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [resent, setResent] = useState(false);

  // Already signed in: nothing to do here.
  useEffect(() => {
    if (account.ready && account.user) router.replace(next);
  }, [account.ready, account.user, next, router]);

  const withNext = (path: string) => (next === '/' ? path : `${path}?next=${encodeURIComponent(next)}`);

  return (
    <AuthShell
      title="Log in"
      subtitle="Welcome back. Your free results are waiting."
      footer={<>New here? <Link href={withNext('/signup')} className="font-medium text-accent-text hover:underline">Create a free account</Link></>}
    >
      <GoogleButton next={next} onError={setError} />
      <Divider />
      <form
        className="space-y-4"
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
            return setError(authErrorMessage(err));
          }
          router.replace(next);
        }}
      >
        {error && (
          <Notice tone="error">
            {error}
            {unconfirmed && (
              resent ? <span className="mt-1 block text-muted">We’ve sent a new confirmation link. Check your inbox and spam folder.</span> : (
                <button
                  type="button"
                  className="mt-1 block font-medium text-accent-text hover:underline cursor-pointer"
                  onClick={async () => {
                    await getSupabase()?.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
                    setResent(true);
                  }}
                >
                  Send the confirmation email again
                </button>
              )
            )}
          </Notice>
        )}
        <Field label="Email" type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
        <div>
          <PasswordField label="Password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="mt-2 text-right">
            <Link href="/forgot-password" className="text-xs text-muted hover:text-accent-text">Forgot password?</Link>
          </div>
        </div>
        <SubmitButton busy={busy}>{busy ? 'Logging in…' : 'Log in'}</SubmitButton>
      </form>
    </AuthShell>
  );
}
