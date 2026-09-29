// Match time/date helpers — pure functions, no side effects, unit-testable.
//
// The live feed mixes three very different kinds of "time":
//
//   scheduled  – a wall-clock kickoff ("Today, 8:00 PM")
//   in play    – an elapsed minute ("67'") or a period clock ("Q3 8:42")
//   finished   – no clock at all ("FT")
//
// Providers are inconsistent about which of those they send and in what field,
// so everything funnels through here rather than being read ad hoc at each call
// site. Keeping it separate from `normalizers.ts` lets components format a
// kickoff without importing the whole provider-mapping layer.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight local time, for comparing calendar days rather than instants. */
function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * Normalise the many timestamp shapes providers use into an ISO string.
 *
 * Accepts ISO/date strings, unix seconds (10 digits) and unix milliseconds
 * (13 digits) — AllSports sends seconds, the highlights API sends ISO, and a
 * naive `new Date(seconds)` would put every fixture in 1970.
 */
export function toIsoTimestamp(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return undefined;
    // Heuristic: anything below ~1e12 is seconds, not milliseconds.
    const ms = value < 1e12 ? value * 1000 : value;
    const fromNumber = new Date(ms);
    return Number.isNaN(fromNumber.getTime()) ? undefined : fromNumber.toISOString();
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return undefined;

    // A numeric string is still a timestamp, not a date.
    if (/^\d+$/.test(trimmed)) return toIsoTimestamp(Number(trimmed));

    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
  }

  return undefined;
}

/**
 * Elapsed minute from a provider clock.
 *
 * Only returns a value for a real, positive clock: `0` means "not started" and
 * would otherwise render as a confident-looking `0'`.
 */
export function formatMinute(clock: unknown): string | undefined {
  if (clock === null || clock === undefined || clock === '') return undefined;

  if (typeof clock === 'number') {
    if (!Number.isFinite(clock) || clock <= 0) return undefined;
    return `${Math.floor(clock)}'`;
  }

  const text = String(clock).trim();
  if (!text) return undefined;

  // Only accept values that actually *are* an elapsed minute. A period clock
  // ("Q3 8:42", "Top 7th", "Set 2") also starts with digits, and reading its
  // leading number produced nonsense like `3'`. Those belong in the display
  // slot, not the minute slot.
  const stoppage = text.match(/^(\d{1,3})\s*\+\s*(\d{1,2})\s*['′]?$/);
  if (stoppage) return `${Number(stoppage[1])}+${Number(stoppage[2])}'`;

  const mmss = text.match(/^(\d{1,3}):\d{2}$/);
  const plain = text.match(/^(\d{1,3})\s*['′]?$/);
  const leading = mmss ?? plain;
  if (!leading) return undefined;

  const minutes = Number(leading[1]);
  if (!Number.isFinite(minutes) || minutes <= 0) return undefined;
  return `${minutes}'`;
}

/** Short day label for a kickoff: "Today", "Tomorrow", "Yesterday", else "Fri, Mar 8". */
export function formatMatchDay(iso?: string, now: Date = new Date()): string | undefined {
  if (!iso) return undefined;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;

  // Compare calendar days, not elapsed hours: 23:30 → 00:30 is "Tomorrow",
  // even though it is only an hour away.
  const dayDelta = Math.round((startOfDay(date) - startOfDay(now)) / DAY_MS);
  if (dayDelta === 0) return 'Today';
  if (dayDelta === 1) return 'Tomorrow';
  if (dayDelta === -1) return 'Yesterday';

  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/** Wall-clock kickoff time: "8:00 PM". */
export function formatKickoffTime(iso?: string): string | undefined {
  if (!iso) return undefined;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/** Combined kickoff label: "Today, 8:00 PM". Either half may be missing. */
export function formatKickoffLabel(iso?: string, now: Date = new Date()): string | undefined {
  const day = formatMatchDay(iso, now);
  const time = formatKickoffTime(iso);
  if (day && time) return `${day}, ${time}`;
  return day ?? time;
}

/**
 * Live match progress as a 0–100 percent of a 90-minute football clock.
 *
 * Only returns a value the feed can actually support: a parsed elapsed minute
 * (`67'`, `45+2'`) or half-time (the interval, shown at the midpoint). Period
 * clocks ("Q3 8:42") have no honest minute percentage, so they return
 * undefined and the UI simply shows no bar.
 */
export function matchProgressPercent(clock: unknown): number | undefined {
  if (clock === 'HT' || clock === 'halftime') return 50;
  const minute = formatMinute(clock);
  if (!minute) return undefined;
  const stoppage = minute.match(/^(\d+)\+(\d+)'$/);
  const elapsed = stoppage
    ? Number(stoppage[1]) + Number(stoppage[2])
    : Number(minute.slice(0, -1));
  if (!Number.isFinite(elapsed) || elapsed <= 0) return undefined;
  return Math.max(2, Math.min(100, Math.round((elapsed / 90) * 100)));
}

/**
 * Relative countdown for a future kickoff: "in 45m", "in 2h 15m", "in 3d".
 * Returns "Kicking off" once the moment has arrived (or passed), and
 * undefined for missing/unparsable timestamps.
 */
export function relativeKickoffLabel(
  iso: string | undefined,
  nowMs: number = Date.now(),
): string | undefined {
  if (!iso) return undefined;
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return undefined;
  const minutes = Math.round((ts - nowMs) / 60_000);
  if (minutes < 1) return 'Kicking off';
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest >= 1 ? `in ${hours}h ${rest}m` : `in ${hours}h`;
  }
  return `in ${Math.round(hours / 24)}d`;
}
