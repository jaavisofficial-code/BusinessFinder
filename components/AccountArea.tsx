'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import Avatar from './Avatar';
import { displayName, timeUntil, type Account } from '@/hooks/useAccount';
import { useNow } from '@/hooks/useNow';

import type { AuthView } from './auth/AuthModal';

function UserMenu({ account }: { account: Account }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const now = useNow(60_000);
  const user = account.user!;
  const name = displayName(user);
  const q = account.quota;
  const left = q ? Math.max(0, q.limit - q.used) : null;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <div className="flex items-center gap-3">
      {left !== null && (
        <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-muted tabular-nums" title="Free results left today">
          <span className={`size-1.5 rounded-full ${left > 0 ? 'bg-accent-text' : 'bg-danger'}`} aria-hidden />
          <span className="text-text font-medium">{left}</span> left today
        </span>
      )}
      <div className="relative" ref={ref}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`Account menu for ${name}`}
          className="rounded-full ring-2 ring-transparent transition hover:ring-accent/40 cursor-pointer"
        >
          <Avatar user={user} size={36} />
        </button>
        {open && (
          <div role="menu" className="absolute right-0 z-30 mt-2 w-[min(18rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-2 shadow-2xl shadow-black/50">
            <div className="flex items-center gap-3 px-3 py-2.5">
              <Avatar user={user} size={40} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{name}</p>
                <p className="truncate text-xs text-muted">{user.email}</p>
              </div>
            </div>
            {q && (
              <div className="mx-1 rounded-xl bg-surface-2 px-3 py-3">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-muted">Free results today</span>
                  <span className="tabular-nums"><span className="font-medium text-text">{q.used}</span><span className="text-muted"> / {q.limit}</span></span>
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-line" aria-hidden>
                  <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (q.used / q.limit) * 100)}%` }} />
                </div>
                <p className="mt-2 text-xs text-muted">Resets at midnight your time ({timeUntil(q.resetsAt, now)})</p>
              </div>
            )}
            <Link
              role="menuitem"
              href="/account"
              onClick={() => setOpen(false)}
              className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-text transition hover:bg-surface-2"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-muted" aria-hidden>
                <circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" />
              </svg>
              Profile &amp; settings
            </Link>
            <button
              role="menuitem"
              type="button"
              onClick={() => { setOpen(false); void account.signOut(); }}
              className="w-full rounded-xl px-3 py-2.5 text-left text-sm text-muted transition hover:bg-surface-2 hover:text-text cursor-pointer"
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Log in + Sign up buttons for the navbar; they open the sign-in popup. */
export function AuthLinks({ onOpen }: { onOpen: (v: AuthView) => void }) {
  return (
    <nav className="flex shrink-0 items-center gap-1.5 sm:gap-2" aria-label="Account">
      <button
        type="button"
        onClick={() => onOpen('login')}
        className="inline-flex h-9 items-center rounded-xl border border-white/10 bg-white/5 px-3 sm:px-4 text-sm font-medium text-text transition hover:bg-white/10 hover:border-white/20 cursor-pointer"
      >
        Log in
      </button>
      <button
        type="button"
        onClick={() => onOpen('signup')}
        className="inline-flex h-9 items-center rounded-xl bg-accent px-3 sm:px-4 text-sm font-semibold text-accent-ink shadow-[0_6px_20px_-6px_rgb(42_94_216/0.8)] transition hover:brightness-110 cursor-pointer"
      >
        Sign up<span className="hidden min-[400px]:inline">&nbsp;free</span>
      </button>
    </nav>
  );
}

/** Right side of the navbar: Log in / Sign up, or the signed-in user's menu. */
export default function AccountArea({ account, onOpen }: { account: Account; onOpen: (v: AuthView) => void }) {
  if (!account.ready) return <div className="h-9 w-36 rounded-xl bg-white/5 animate-pulse motion-reduce:animate-none" aria-hidden />;
  if (account.user) return <UserMenu account={account} />;
  return <AuthLinks onOpen={onOpen} />;
}
