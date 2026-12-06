'use client';

import type { User } from '@supabase/supabase-js';
import { useState } from 'react';
import { avatarUrl, displayName } from '@/hooks/useAccount';

/** Profile picture (uploaded or from Google), falling back to the first letter of the name. */
export default function Avatar({ user, size = 36, className = '' }: { user: User; size?: number; className?: string }) {
  const src = avatarUrl(user);
  const [failed, setFailed] = useState<string | null>(null);
  const name = displayName(user);
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };

  if (src && failed !== src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- user pictures come from Google or Supabase Storage
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        style={style}
        referrerPolicy="no-referrer"
        onError={() => setFailed(src)}
        className={`shrink-0 rounded-full object-cover bg-surface-2 ${className}`}
      />
    );
  }
  return (
    <span style={style} className={`grid shrink-0 place-items-center rounded-full bg-accent font-semibold text-accent-ink ${className}`} aria-hidden>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
