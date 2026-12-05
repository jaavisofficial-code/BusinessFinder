import type { ViewOptions } from '@/lib/view';

type Props = {
  view: ViewOptions;
  onChange: (v: ViewOptions) => void;
  shown: number;
  total: number;
  canExport: boolean;
  onExport: () => void;
};

function Toggle({ checked, label, onChange }: { checked: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`h-9 rounded-lg border px-3 text-sm transition cursor-pointer ${checked ? 'border-accent/60 bg-accent/10 text-accent-text' : 'border-line text-muted hover:text-text hover:border-muted/50'}`}
    >
      {label}
    </button>
  );
}

export default function Toolbar({ view, onChange, shown, total, canExport, onExport }: Props) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={view.text}
          onChange={(e) => onChange({ ...view, text: e.target.value })}
          placeholder="Filter results…"
          aria-label="Filter results"
          className="h-9 w-full sm:w-56 rounded-lg border border-line bg-surface px-3 text-sm outline-none placeholder:text-muted/70 focus:border-accent/60"
        />
        <Toggle checked={view.onlyEmail} label="Has email" onChange={(onlyEmail) => onChange({ ...view, onlyEmail })} />
        <Toggle checked={view.onlyWebsite} label="Has website" onChange={(onlyWebsite) => onChange({ ...view, onlyWebsite })} />
        {shown !== total && <span className="text-xs text-muted">Showing {shown} of {total}</span>}
      </div>
      <button
        type="button"
        onClick={onExport}
        disabled={!canExport}
        className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-accent/60 px-4 text-sm font-medium text-accent-text transition hover:bg-accent hover:text-accent-ink disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
      >
        <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 21h16" /></svg>
        Export CSV
      </button>
    </div>
  );
}
