import { projectId, publicAnonKey } from '/utils/supabase/info';

/**
 * Fetch per-match team statistics (possession, shots, corners, fouls, xG, ...)
 * from the edge-function proxy.
 *
 * The endpoint returns `{ success, statistics: { Label: [home, away] }, raw }`.
 * Unknown labels are returned as-is — MatchDetail renders whatever the provider
 * gives us after a stable reorder. Labels that are clearly duplicate/derived
 * (raw ids, team metadata) are filtered out by the server normalizer.
 */
export interface MatchStatistics {
  [label: string]: [string, string];
}

const STAT_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-ed1dd9fb/match-statistics`;

// Shared in-flight map so Score/MatchDetail don't double-hit the same id.
const inflight = new Map<string, Promise<MatchStatisticsResponse>>();

interface MatchStatisticsResponse {
  success: boolean;
  statistics: MatchStatistics;
  error?: string;
}

function isPercentLabel(label: string): boolean {
  return /(possession|accuracy|%|rate)/i.test(label);
}

/**
 * Choose the order of stats shown in the UI. Known labels come first in the
 * order sports fans expect; anything else is appended alphabetically.
 */
const PREFERRED_LABEL_ORDER: Array<RegExp> = [
  /^Possession/i,
  /^Expected Goals/i,
  /^Shots(?! on| off)/i,
  /^Shots on Target/i,
  /^Shots off Target/i,
  /^Corners/i,
  /^Offsides/i,
  /^Fouls/i,
  /^Yellow Cards/i,
  /^Red Cards/i,
  /^Saves/i,
  /^Passes(?! Acc)/i,
  /^Passes Completed/i,
  /^Pass Accuracy/i,
  /^Tackles/i,
  /^Interceptions/i,
  /^Dangerous Attacks/i,
  /^Attacks/i,
];

export function orderStats(stats: MatchStatistics): Array<{ label: string; home: string; away: string }> {
  const entries = Object.entries(stats).map(([label, vals]) => ({
    label,
    home: vals[0],
    away: vals[1],
  }));

  const ordered: Array<{ label: string; home: string; away: string }> = [];
  const used = new Set<string>();

  for (const pat of PREFERRED_LABEL_ORDER) {
    const match = entries.find((e) => pat.test(e.label) && !used.has(e.label));
    if (match) {
      ordered.push(match);
      used.add(match.label);
    }
  }

  // Remaining labels alphabetically
  const rest = entries
    .filter((e) => !used.has(e.label))
    .sort((a, b) => a.label.localeCompare(b.label));
  ordered.push(...rest);

  return ordered;
}

export function statToNumber(value: string, label: string): number {
  if (!value || value === '—') return 0;
  const cleaned = value.replace('%', '').trim();
  const n = parseFloat(cleaned);
  if (!Number.isFinite(n)) return 0;
  // Percent labels stay 0-100; everything else 0-max.
  if (isPercentLabel(label)) return Math.max(0, Math.min(100, n));
  return Math.max(0, n);
}

/**
 * Calculate the width of the home bar given home & away values. For percent
 * stats (possession, accuracy) home percentage is the width directly. For
 * counts the bar is proportional to home/total, with a minimum so 0-0 doesn't
 * look like zero on both sides.
 */
export function homeBarWidth(home: string, away: string, label: string): number {
  const h = statToNumber(home, label);
  const a = statToNumber(away, label);
  if (isPercentLabel(label)) return h;
  const total = h + a;
  if (total <= 0) return 50;
  return Math.round((h / total) * 100);
}

export async function fetchMatchStatistics(matchId: string | number): Promise<MatchStatisticsResponse> {
  const key = String(matchId);
  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = (async (): Promise<MatchStatisticsResponse> => {
    try {
      const res = await fetch(`${STAT_BASE}/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${publicAnonKey}` },
      });
      const text = await res.text();
      let payload: any = null;
      try { payload = text ? JSON.parse(text) : null; } catch {
        return { success: false, statistics: {}, error: 'Invalid response' };
      }
      if (!payload?.success || !payload.statistics) {
        return { success: false, statistics: {}, error: payload?.error ?? `HTTP ${res.status}` };
      }
      return { success: true, statistics: payload.statistics as MatchStatistics };
    } catch (e) {
      return { success: false, statistics: {}, error: e instanceof Error ? e.message : 'Network error' };
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise;
}
