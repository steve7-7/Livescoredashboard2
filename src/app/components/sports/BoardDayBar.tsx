import React, { useId } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, Radio } from 'lucide-react';

/** Local-time YYYYMMDD — the format ESPN's `dates=` scoreboard param wants. */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export function parseDateKey(key: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(key);
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // Round-trip guard: JS Date rolls garbage like 20261399 forward to a real
  // day; the day navigator should treat out-of-range keys as invalid.
  if (Number.isNaN(date.getTime()) || toDateKey(date) !== key) return null;
  return date;
}

function shiftKey(key: string, days: number): string {
  const base = parseDateKey(key);
  if (!base) return key;
  base.setDate(base.getDate() + days);
  return toDateKey(base);
}

/** Human label for a day key, relative where it helps. */
export function dayLabel(key: string, now = new Date()): string {
  const date = parseDateKey(key);
  if (!date) return key;
  const today = toDateKey(now);
  if (key === today) return 'Today';
  if (key === shiftKey(today, -1)) return 'Yesterday';
  if (key === shiftKey(today, 1)) return 'Tomorrow';
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

interface BoardDayBarProps {
  /** YYYYMMDD day being viewed, or null when viewing the live board. */
  dateKey: string | null;
  onSelect: (dateKey: string | null) => void;
  loading?: boolean;
}

/**
 * Day navigator for the main board. Live mode shows a subdued strip (pick a
 * day to step off the live feed); a chosen day swaps the board's matches for
 * that date's ESPN scoreboard and this bar carries the "Back to live" exit.
 */
const BoardDayBar: React.FC<BoardDayBarProps> = ({ dateKey, onSelect, loading }) => {
  const inputId = useId();
  const anchor = dateKey ?? toDateKey(new Date());
  const dayDate = parseDateKey(anchor);

  return (
    <div className="mx-auto mb-4 flex max-w-7xl flex-wrap items-center gap-2 px-4 sm:px-6">
      <div
        className={`flex items-center gap-1 rounded-full border p-1 ${
          dateKey ? 'border-accent/40 bg-accent/10' : 'border-border bg-card'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelect(shiftKey(anchor, -1))}
          aria-label="Previous day"
          className="rounded-full p-1.5 text-foreground transition-colors hover:bg-white/10"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span
          className="flex min-w-28 items-center justify-center gap-1.5 px-1 text-sm font-semibold tabular-nums text-foreground"
          aria-live="polite"
        >
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />}
          {dateKey ? dayLabel(dateKey) : 'Live'}
        </span>
        <button
          type="button"
          onClick={() => onSelect(shiftKey(anchor, 1))}
          aria-label="Next day"
          className="rounded-full p-1.5 text-foreground transition-colors hover:bg-white/10"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {dayDate && (
        <label
          htmlFor={inputId}
          className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-text-secondary transition-colors hover:border-accent/40 hover:text-foreground"
        >
          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="sr-only">Jump to a day</span>
          <input
            id={inputId}
            type="date"
            value={`${anchor.slice(0, 4)}-${anchor.slice(4, 6)}-${anchor.slice(6, 8)}`}
            onChange={(e) => {
              const next = e.target.value.replace(/-/g, '');
              if (/^\d{8}$/.test(next)) onSelect(next);
            }}
            className="bg-transparent text-xs text-foreground outline-none [color-scheme:dark]"
          />
        </label>
      )}

      {dateKey ? (
        <button
          type="button"
          onClick={() => onSelect(null)}
          className="flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/15 px-3 py-1.5 text-xs font-bold text-accent transition-colors hover:bg-accent/25"
        >
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
          Back to live
        </button>
      ) : (
        <span className="text-xs text-text-tertiary">
          Pick a day to browse a full scoreboard — past or upcoming.
        </span>
      )}
    </div>
  );
};

export default BoardDayBar;
