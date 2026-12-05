'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AuthShell, Field, NOT_CONFIGURED, Notice, SubmitButton, authErrorMessage } from '@/components/auth/ui';
import { getSupabase } from '@/lib/supabase/browser';

export default function Page() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter the email you signed up with and we’ll send you a link to choose a new password."
      footer={<>Remembered it? <Link href="/login" className="font-medium text-accent-text hover:underline">Back to log in</Link></>}
    >
      {sentTo ? (
        <Notice tone="success">
          If an account exists for <span className="font-medium">{sentTo}</span>, a reset link is on its way. Check your inbox and spam folder.
        </Notice>
      ) : (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const supabase = getSupabase();
            if (!supabase) return setError(NOT_CONFIGURED);
            setBusy(true);
            setError(null);
            const clean = email.trim();
            const { error: err } = await supabase.auth.resetPasswordForEmail(clean, {
              redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent('/reset-password')}`,
            });
            setBusy(false);
            // Don't reveal whether the email is registered: only show real failures like rate limits.
            if (err && err.status === 429) return setError(authErrorMessage(err));
            setSentTo(clean);
          }}
        >
          {error && <Notice tone="error">{error}</Notice>}
          <Field label="Email" type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
          <SubmitButton busy={busy}>{busy ? 'Sending…' : 'Send reset link'}</SubmitButton>
        </form>
      )}
    </AuthShell>
  );
}
