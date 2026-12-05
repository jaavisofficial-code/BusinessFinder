'use client';

import { Fragment, useState } from 'react';
import { domainOf } from '@/lib/emails';
import type { Place } from '@/lib/types';

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        void navigator.clipboard?.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200); });
      }}
      className="rounded-md px-1.5 py-0.5 text-xs text-muted hover:text-accent-text hover:bg-surface-2 cursor-pointer"
      aria-label={`Copy ${value}`}
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function Email({ place, empty = '—' }: { place: Place; empty?: string }) {
  if (place.emailStatus === 'pending') return <span className="shimmer inline-block h-4 w-36 rounded" aria-label="Looking for email" />;
  if (!place.emails.length) return <span className="text-muted/60">{empty}</span>;
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0">
      <a href={`mailto:${place.emails[0]}`} title={place.emails.join(", ")} onClick={(e) => e.stopPropagation()} className="truncate text-text hover:text-accent-text">{place.emails[0]}</a>
      {place.emails.length > 1 && <span className="shrink-0 rounded-md bg-surface-2 px-1.5 text-xs text-muted">+{place.emails.length - 1}</span>}
    </span>
  );
}

function Website({ url, empty = '—' }: { url: string; empty?: string }) {
  if (!url) return <span className="text-muted/60">{empty}</span>;
  return (
    <a href={url} title={url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="truncate text-muted hover:text-accent-text">
      {domainOf(url) || url}
    </a>
  );
}

function Rating({ place }: { place: Place }) {
  if (place.rating === null) return <span className="text-muted/60">—</span>;
  return (
    <span className="whitespace-nowrap">
      <span className="text-accent-text">★</span> {place.rating.toFixed(1)}
      {place.reviews !== null && <span className="text-muted"> ({place.reviews.toLocaleString()})</span>}
    </span>
  );
}

function Details({ place }: { place: Place }) {
  return (
    <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <div className="mb-1 text-xs uppercase tracking-wide text-muted">Address</div>
        <div>{place.address || '—'}</div>
      </div>
      <div>
        <div className="mb-1 text-xs uppercase tracking-wide text-muted">Emails</div>
        {place.emails.length ? (
          <ul className="space-y-0.5">{place.emails.map((e) => <li key={e} className="flex items-center gap-1"><a className="hover:text-accent-text break-all" href={`mailto:${e}`}>{e}</a><CopyButton value={e} /></li>)}</ul>
        ) : place.emailStatus === 'pending' ? <span className="text-muted">Looking…</span> : <span className="text-muted">{place.emailStatus === 'skipped' ? 'No website to check' : 'None found on their website'}</span>}
      </div>
      <div>
        <div className="mb-1 text-xs uppercase tracking-wide text-muted">Phone</div>
        {place.phone ? <span className="inline-flex items-center gap-1"><a className="hover:text-accent-text" href={`tel:${place.phone}`}>{place.phone}</a><CopyButton value={place.phone} /></span> : '—'}
      </div>
      <div>
        <div className="mb-1 text-xs uppercase tracking-wide text-muted">Links</div>
        <div className="flex flex-col gap-0.5">
          {place.website && <a className="text-accent-text hover:underline" href={place.website} target="_blank" rel="noopener noreferrer">Website ↗</a>}
          <a className="text-accent-text hover:underline" href={place.mapsUrl} target="_blank" rel="noopener noreferrer">View on map ↗</a>
        </div>
      </div>
    </div>
  );
}

export default function ResultsTable({ places, offset }: { places: Place[]; offset: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (id: string) => setOpen((o) => (o === id ? null : id));

  return (
    <>
      {/* Desktop table */}
      <div className="hidden lg:block overflow-hidden rounded-2xl border border-line">
        <table className="w-full table-fixed text-sm">
          <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="w-12 px-4 py-3 font-medium">#</th>
              <th className="w-[30%] px-4 py-3 font-medium">Name</th>
              <th className="w-[26%] px-4 py-3 font-medium">Email</th>
              <th className="w-[18%] px-4 py-3 font-medium">Website</th>
              <th className="w-[14%] px-4 py-3 font-medium">Phone</th>
              <th className="w-[12%] px-4 py-3 font-medium">Rating</th>
            </tr>
          </thead>
          <tbody>
            {places.map((p, i) => (
              <Fragment key={p.id}>
                <tr
                  onClick={() => toggle(p.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(p.id); } }}
                  tabIndex={0}
                  aria-expanded={open === p.id}
                  className={`border-t border-line cursor-pointer transition-colors hover:bg-surface ${open === p.id ? 'bg-surface' : ''}`}
                >
                  <td className="px-4 py-3 text-muted tabular-nums">{offset + i + 1}</td>
                  <td className="px-4 py-3">
                    <div className="truncate font-medium">{p.name}</div>
                    {p.category && <div className="truncate text-xs text-muted">{p.category}</div>}
                  </td>
                  <td className="px-4 py-3"><div className="flex min-w-0"><Email place={p} /></div></td>
                  <td className="px-4 py-3"><div className="flex min-w-0"><Website url={p.website} /></div></td>
                  <td className="px-4 py-3 truncate text-muted">{p.phone || '—'}</td>
                  <td className="px-4 py-3"><Rating place={p} /></td>
                </tr>
                {open === p.id && (
                  <tr className="bg-surface">
                    <td />
                    <td colSpan={5} className="px-4 pb-5 pt-1"><Details place={p} /></td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <ul className="grid gap-2 sm:grid-cols-2 lg:hidden">
        {places.map((p) => (
          <li key={p.id} className="min-w-0 self-start rounded-2xl border border-line bg-surface">
            <button type="button" onClick={() => toggle(p.id)} aria-expanded={open === p.id} className="w-full p-4 text-left cursor-pointer">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{p.name}</div>
                  {p.category && <div className="truncate text-xs text-muted">{p.category}</div>}
                </div>
                <div className="text-sm"><Rating place={p} /></div>
              </div>
              <div className="mt-3 flex flex-col gap-1 text-sm min-w-0">
                <div className="flex min-w-0"><Email place={p} empty="No email found" /></div>
                <div className="flex min-w-0"><Website url={p.website} empty="No website" /></div>
              </div>
            </button>
            {open === p.id && <div className="border-t border-line p-4"><Details place={p} /></div>}
          </li>
        ))}
      </ul>
    </>
  );
}
