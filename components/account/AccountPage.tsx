'use client';

import type { User } from '@supabase/supabase-js';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import AccountArea from '@/components/AccountArea';
import Avatar from '@/components/Avatar';
import SiteHeader from '@/components/SiteHeader';
import { Field, Notice, PasswordField, SubmitButton, authErrorMessage } from '@/components/auth/ui';
import { avatarUrl, displayName, hasPassword, signInMethods, timeUntil, useAccount, type Account } from '@/hooks/useAccount';
import { useNow } from '@/hooks/useNow';
import { getSupabase } from '@/lib/supabase/browser';

type Status = { tone: 'success' | 'error'; text: string } | null;

function Card({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

const secondaryBtn =
  'inline-flex h-10 items-center justify-center rounded-xl border border-line px-4 text-sm font-medium text-text transition hover:border-line-strong disabled:opacity-60 cursor-pointer';

/** Square-crops and shrinks a picture to 256×256 in the browser, so uploads stay tiny. */
async function squareImage(file: File, size = 256): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/webp', 0.86));
}

export function ProfileCard({ user }: { user: User }) {
  const supabase = getSupabase()!;
  const [name, setName] = useState(displayName(user));
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const meta = user.user_metadata ?? {};
  const googlePhoto = (meta.avatar_url || meta.picture || null) as string | null;
  const current = avatarUrl(user);
  const usingGooglePhoto = !!googlePhoto && current === googlePhoto;
  const methods = signInMethods(user);

  const clearUploads = async (keep?: string) => {
    const { data } = await supabase.storage.from('avatars').list(user.id, { limit: 100 });
    const old = (data ?? []).map((f) => `${user.id}/${f.name}`).filter((p) => p !== keep);
    if (old.length) await supabase.storage.from('avatars').remove(old);
  };

  const upload = async (file: File) => {
    setStatus(null);
    if (!file.type.startsWith('image/')) return setStatus({ tone: 'error', text: 'Please choose an image file (JPG, PNG or WebP).' });
    if (file.size > 15 * 1024 * 1024) return setStatus({ tone: 'error', text: 'That image is too large. Please choose one under 15 MB.' });
    setPhotoBusy(true);
    try {
      const blob = await squareImage(file).catch(() => {
        throw new Error('format');
      });
      const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/jpeg' ? 'jpg' : 'png';
      const path = `${user.id}/avatar-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from('avatars').upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from('avatars').getPublicUrl(path);
      const { error } = await supabase.auth.updateUser({ data: { custom_avatar_url: data.publicUrl } });
      if (error) throw error;
      await clearUploads(path).catch(() => {});
      setStatus({ tone: 'success', text: 'Profile picture updated.' });
    } catch (err) {
      setStatus({
        tone: 'error',
        text: (err as Error).message === 'format'
          ? 'We couldn’t read that image. Please try a JPG or PNG.'
          : 'We couldn’t upload your picture. Please try again.',
      });
    } finally {
      setPhotoBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const setPhoto = async (value: string | null, message: string) => {
    setPhotoBusy(true);
    setStatus(null);
    const { error } = await supabase.auth.updateUser({ data: { custom_avatar_url: value } });
    if (!error) await clearUploads().catch(() => {});
    setPhotoBusy(false);
    setStatus(error ? { tone: 'error', text: authErrorMessage(error) } : { tone: 'success', text: message });
  };

  return (
    <Card title="Profile" description="How you appear in BusinessFinder.">
      <div className="flex items-center gap-4">
        <div className="relative w-fit">
          <Avatar user={user} size={64} className="ring-1 ring-white/10" />
          {photoBusy && <span className="absolute inset-0 grid place-items-center rounded-full bg-black/50"><span className="size-5 animate-spin rounded-full border-2 border-white/30 border-t-white motion-reduce:animate-none" /></span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
          <button type="button" disabled={photoBusy} onClick={() => fileInput.current?.click()} className={secondaryBtn}>
            {current ? 'Change photo' : 'Upload photo'}
          </button>
          {googlePhoto && !usingGooglePhoto && (
            <button type="button" disabled={photoBusy} onClick={() => setPhoto(null, 'Now using your Google photo.')} className={secondaryBtn}>Use Google photo</button>
          )}
          {current && (
            <button type="button" disabled={photoBusy} onClick={() => setPhoto('', 'Profile picture removed.')} className={`${secondaryBtn} text-muted hover:text-danger`}>Remove</button>
          )}
        </div>
      </div>
      <p className="mt-2 text-xs text-muted">JPG, PNG or WebP. We crop it to a square.</p>

      <form
        className="mt-6 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const clean = name.trim().replace(/\s+/g, ' ');
          if (!clean) return setStatus({ tone: 'error', text: 'Please enter your name.' });
          setSaving(true);
          setStatus(null);
          const { error } = await supabase.auth.updateUser({ data: { display_name: clean } });
          if (!error) await supabase.from('profiles').update({ full_name: clean }).eq('id', user.id);
          setSaving(false);
          setStatus(error ? { tone: 'error', text: authErrorMessage(error) } : { tone: 'success', text: 'Your name has been saved.' });
        }}
      >
        <Field label="Full name" name="name" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <div>
          <span className="mb-1 block text-sm font-medium">Email</span>
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/50 px-3.5 py-2 text-sm text-muted sm:min-h-10">
            <span className="truncate">{user.email}</span>
            <span className="flex gap-1.5">
              {methods.includes('google') && <span className="rounded-md bg-white/5 px-2 py-0.5 text-xs text-text">Google</span>}
              {(methods.includes('email') || hasPassword(user)) && <span className="rounded-md bg-white/5 px-2 py-0.5 text-xs text-text">Email &amp; password</span>}
            </span>
          </div>
        </div>
        {status && <Notice tone={status.tone}>{status.text}</Notice>}
        <div className="sm:w-40"><SubmitButton busy={saving}>{saving ? 'Saving…' : 'Save changes'}</SubmitButton></div>
      </form>
    </Card>
  );
}

export function PasswordCard({ user }: { user: User }) {
  const supabase = getSupabase()!;
  const existing = hasPassword(user);
  const [currentPw, setCurrentPw] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  return (
    <Card
      title={existing ? 'Change password' : 'Set a password'}
      description={existing ? 'Use at least 8 characters. You’ll stay signed in on this device.' : 'You sign in with Google. Add a password to also log in with your email address.'}
    >
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setStatus(null);
          if (next.length < 8) return setStatus({ tone: 'error', text: 'Please use at least 8 characters for your new password.' });
          if (next !== confirm) return setStatus({ tone: 'error', text: 'The two new passwords don’t match.' });
          setBusy(true);
          if (existing) {
            // Confirm it's really them before changing the password.
            const { error } = await supabase.auth.signInWithPassword({ email: user.email!, password: currentPw });
            if (error) {
              setBusy(false);
              return setStatus({ tone: 'error', text: error.code === 'invalid_credentials' ? 'Your current password is incorrect.' : authErrorMessage(error) });
            }
          }
          const { error } = await supabase.auth.updateUser({ password: next, data: { has_password: true } });
          setBusy(false);
          if (error) {
            return setStatus({
              tone: 'error',
              text: error.code === 'reauthentication_needed' || error.code === 'reauthentication_not_valid'
                ? 'For security, please log out, log back in, and then change your password.'
                : authErrorMessage(error),
            });
          }
          setCurrentPw(''); setNext(''); setConfirm('');
          setStatus({ tone: 'success', text: existing ? 'Your password has been changed.' : 'Password set. You can now also log in with your email.' });
        }}
      >
        {existing && (
          <PasswordField label="Current password" name="current-password" autoComplete="current-password" required value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <PasswordField label="New password" name="new-password" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} placeholder="At least 8 characters" />
          <PasswordField label="Confirm new password" name="confirm-password" autoComplete="new-password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
        {status && <Notice tone={status.tone}>{status.text}</Notice>}
        <div className="sm:w-48"><SubmitButton busy={busy}>{busy ? 'Saving…' : existing ? 'Change password' : 'Set password'}</SubmitButton></div>
      </form>
    </Card>
  );
}

export function UsageCard({ account }: { account: Account }) {
  const now = useNow(60_000);
  const q = account.quota;
  return (
    <Card title="Daily allowance" description="Results count, not searches. Results not delivered (a stopped search, fewer found) are given back.">
      {q ? (
        <>
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-muted">Used today</span>
            <span className="tabular-nums"><span className="text-lg font-semibold text-text">{q.used}</span><span className="text-muted"> / {q.limit} results</span></span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <div className="h-full rounded-full bg-linear-to-r from-accent to-accent-text" style={{ width: `${Math.min(100, (q.used / q.limit) * 100)}%` }} />
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div className="rounded-xl bg-surface-2/60 px-3.5 py-3"><dt className="text-xs text-muted">Left today</dt><dd className="mt-0.5 font-medium tabular-nums">{Math.max(0, q.limit - q.used)}</dd></div>
            <div className="rounded-xl bg-surface-2/60 px-3.5 py-3"><dt className="text-xs text-muted">Resets</dt><dd className="mt-0.5 font-medium">{timeUntil(q.resetsAt, now)}</dd></div>
            <div className="col-span-2 rounded-xl bg-surface-2/60 px-3.5 py-3 sm:col-span-1"><dt className="text-xs text-muted">Your timezone</dt><dd className="mt-0.5 truncate font-medium" title={q.timezone}>{q.timezone.replace(/_/g, ' ')}</dd></div>
          </dl>
        </>
      ) : (
        <div className="h-24 animate-pulse rounded-xl bg-surface-2 motion-reduce:animate-none" aria-hidden />
      )}
    </Card>
  );
}

export function DangerCard({ account }: { account: Account }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Card title="Account">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium">Sign out</p>
          <p className="text-sm text-muted">Sign out of BusinessFinder on this device.</p>
        </div>
        <button type="button" onClick={async () => { await account.signOut(); router.replace('/'); }} className={secondaryBtn}>Sign out</button>
      </div>

      <div className="mt-5 border-t border-line pt-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-danger">Delete account</p>
            <p className="text-sm text-muted">Permanently removes your account, picture and usage history.</p>
          </div>
          {!confirming && (
            <button type="button" onClick={() => setConfirming(true)} className={`${secondaryBtn} border-danger/40 text-danger hover:border-danger`}>Delete account</button>
          )}
        </div>
        {confirming && (
          <form
            className="mt-4 space-y-3 rounded-xl border border-danger/40 bg-danger/5 p-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (typed.trim().toUpperCase() !== 'DELETE') return;
              setBusy(true);
              setError(null);
              const res = await fetch('/api/account', { method: 'DELETE' }).catch(() => null);
              if (!res?.ok) {
                setBusy(false);
                return setError('We couldn’t delete your account. Please try again.');
              }
              await account.signOut();
              router.replace('/');
            }}
          >
            <Field label='Type "DELETE" to confirm' name="confirm-delete" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
            {error && <Notice tone="error">{error}</Notice>}
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="submit" disabled={busy || typed.trim().toUpperCase() !== 'DELETE'} className="inline-flex h-10 items-center justify-center rounded-xl bg-danger px-4 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50 cursor-pointer">
                {busy ? 'Deleting…' : 'Delete my account'}
              </button>
              <button type="button" onClick={() => { setConfirming(false); setTyped(''); }} className={secondaryBtn}>Cancel</button>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}

export default function AccountPage() {
  const router = useRouter();
  const account = useAccount();
  const { ready, user } = account;

  // Not signed in: open the login popup on the home page instead.
  useEffect(() => {
    if (ready && !user) router.replace('/?auth=login');
  }, [ready, user, router]);

  return (
    <>
      <SiteHeader right={<AccountArea account={account} onOpen={(v) => router.push(`/?auth=${v}`)} />} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted transition hover:text-text">
          <span aria-hidden>←</span> Back to search
        </Link>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">Profile &amp; settings</h1>
        <p className="mt-1 text-sm text-muted">Manage your details, password and daily allowance.</p>

        {user ? (
          <div className="mt-8 space-y-5">
            <ProfileCard key={`${user.id}-profile`} user={user} />
            <PasswordCard key={`${user.id}-pw-${hasPassword(user)}`} user={user} />
            <UsageCard account={account} />
            <DangerCard account={account} />
          </div>
        ) : (
          <div className="mt-8 space-y-5" aria-hidden>
            {[180, 220, 140].map((h) => <div key={h} style={{ height: h }} className="animate-pulse rounded-2xl border border-line bg-surface motion-reduce:animate-none" />)}
          </div>
        )}
      </main>
    </>
  );
}
