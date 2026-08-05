import React from 'react';

interface StatProps {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  accent?: boolean;
}

/**
 * Compact stat tile — classic scoreboard-style: micro uppercase label + bold value.
 */
export function Stat({ label, value, icon, accent }: StatProps) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3">
      {icon && (
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
            accent ? 'bg-accent/10 text-accent' : 'bg-surface-raised text-text-secondary'
          }`}
        >
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate text-[11px] font-semibold uppercase tracking-widest text-text-tertiary">{label}</p>
        <p className={`truncate text-sm font-bold tabular-nums ${accent ? 'text-accent' : 'text-foreground'}`}>
          {value}
        </p>
      </div>
    </div>
  );
}
