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
    <div className="flex min-w-0 items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-3 sm:gap-3 sm:px-4">
      {icon && (
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9 ${
            accent ? 'bg-accent/10 text-accent' : 'bg-surface-raised text-text-secondary'
          }`}
        >
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate text-[10px] font-semibold uppercase tracking-widest text-text-tertiary sm:text-[11px]">{label}</p>
        <p className={`truncate text-[13px] font-bold tabular-nums sm:text-sm ${accent ? 'text-accent' : 'text-foreground'}`}>
          {value}
        </p>
      </div>
    </div>
  );
}
