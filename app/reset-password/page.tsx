'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AuthShell, NOT_CONFIGURED, Notice, PasswordField, SubmitButton, authErrorMessage } from '@/components/auth/ui';
import { useAccount } from '@/hooks/useAccount';
import { getSupabase } from '@/lib/supabase/browser';

/** Reached from the reset email: /auth/callback has already signed the visitor in. */
export default function Page() {
  const router = useRouter();
  const account = useAccount();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (account.ready && !account.user && !done) {
    return (
      <AuthShell title="This link has expired" subtitle="Password reset links work once and expire after a while.">
        <Link href="/forgot-password" className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-accent text-sm font-semibold text-accent-ink transition hover:brightness-110">
          Send me a new link
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Choose a new password" subtitle={account.user?.email ? <>For {account.user.email}</> : undefined}>
      {done ? (
        <div className="space-y-4">
          <Notice tone="success">Your password has been changed. You&apos;re signed in.</Notice>
          <button type="button" onClick={() => router.replace('/')} className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-accent text-sm font-semibold text-accent-ink transition hover:brightness-110 cursor-pointer">
            Start searching
          </button>
        </div>
      ) : (
        <form
          className="space-y-4"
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
      )}
    </AuthShell>
  );
}
