'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';

const Brand = () => (
  <>
    <Image src="/logo-mark.png" alt="" width={32} height={32} priority className="size-8 rounded-lg ring-1 ring-white/10" />
    <span className="text-[15px] font-semibold tracking-tight">BusinessFinder</span>
  </>
);

/** Sticky glass navbar: logo on the left (resets the page or links home), account buttons on the right. */
export default function SiteHeader({ onHome, right }: { onHome?: () => void; right?: ReactNode }) {
  return (
    <header className="glass-nav sticky top-0 z-40 w-full">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        {onHome ? (
          <button onClick={onHome} className="flex min-w-0 items-center gap-2.5 rounded-lg cursor-pointer" aria-label="BusinessFinder home">
            <Brand />
          </button>
        ) : (
          <Link href="/" className="flex min-w-0 items-center gap-2.5 rounded-lg" aria-label="BusinessFinder home">
            <Brand />
          </Link>
        )}
        {right}
      </div>
    </header>
  );
}
