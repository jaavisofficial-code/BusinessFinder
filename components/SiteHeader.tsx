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
    <header className="sticky top-0 z-40 mx-auto w-full max-w-6xl px-4 pt-3 sm:px-6 sm:pt-4">
      <div className="glass-nav flex items-center justify-between gap-3 rounded-2xl py-2 pl-2.5 pr-2 sm:py-2.5 sm:pl-3.5 sm:pr-2.5">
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
