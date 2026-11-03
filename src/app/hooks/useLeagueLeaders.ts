// League stat leaders on the landing pages.
//
// The endpoint (`/api/leaders`) is the same one the basketball pages have used;
// what changes per sport is which stats it asks for and what the heading can
// honestly promise. Football ranks by volume — yards thrown, yards run, yards
// caught — because that is how the NFL's own leaderboards read, while
// basketball ranks per game.

import { useEffect, useState, useCallback, useMemo } from 'react';

export type LeaderStat =
  | 'points' | 'rebounds' | 'assists' | 'threes' | 'steals' | 'blocks' | 'fieldGoalPct'
  | 'passingYards' | 'rushingYards' | 'receivingYards' | 'receptions' | 'sacks';

export interface LeaderPlayer {
  name: string;
  headshot: string | null;
  position: string | null;
  team: string | null;
  team_logo: string | null;
  display: string;
}

export interface LeadersData {
  league: string;
  name: string;
  stat: string;
  label: string;
  players: LeaderPlayer[];
  /**
   * Stats the payload actually carried, when the server says so. Optional: an
   * older deployment answers without it, and the full list is used then.
   */
  available?: string[];
}

export const LEADER_STATS: { key: LeaderStat; label: string }[] = [
  { key: 'points', label: 'PPG' },
  { key: 'rebounds', label: 'RPG' },
  { key: 'assists', label: 'APG' },
  { key: 'threes', label: '3PM' },
  { key: 'steals', label: 'SPG' },
  { key: 'blocks', label: 'BPG' },
  { key: 'fieldGoalPct', label: 'FG%' },
];

/** Volume stats, the way the NFL's own leaderboards read. */
export const FOOTBALL_LEADER_STATS: { key: LeaderStat; label: string; full: string }[] = [
  { key: 'passingYards', label: 'Pass yds', full: 'Passing yards' },
  { key: 'rushingYards', label: 'Rush yds', full: 'Rushing yards' },
  { key: 'receivingYards', label: 'Rec yds', full: 'Receiving yards' },
  { key: 'receptions', label: 'Rec', full: 'Receptions' },
  { key: 'sacks', label: 'Sacks', full: 'Sacks' },
];

/** Football leagues this app shows leaders for. */
const FOOTBALL_LEAGUES = new Set(['nfl']);

export const LEAGUE_NAMES: Record<string, string> = {
  nba: 'NBA',
  wnba: 'WNBA',
  'mens-college-basketball': 'NCAA Men',
  'womens-college-basketball': 'NCAA Women',
  nfl: 'NFL',
};

/**
 * Shared, short-lived results.
 *
 * Two surfaces on the same page ask for the same table — the leaders section
 * and the player rail beside the board — and they must not spend two requests
 * to draw the same players. One minute is long enough to cover both mounts and
 * a stat-tab bounce, short enough that a live leaderboard is never stale.
 */
const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { at: number; data: LeadersData }>();
const inFlight = new Map<string, Promise<LeadersData>>();

/** Test hook: forget everything remembered (no production caller needs it). */
export function clearLeadersCache(): void {
  cache.clear();
  inFlight.clear();
}

function readCache(key: string): LeadersData | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return undefined;
  }
  return hit.data;
}

/** One request per key at a time, however many components ask for it. */
function loadLeaders(url: string, key: string): Promise<LeadersData> {
  const running = inFlight.get(key);
  if (running) return running;
  const request = (async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error(`Leaders API error (${res.status})`);
    const json = (await res.json()) as LeadersData;
    cache.set(key, { at: Date.now(), data: json });
    return json;
  })();
  inFlight.set(key, request);
  request
    .catch(() => {
      /* the caller renders the error state; nothing is cached */
    })
    .finally(() => {
      if (inFlight.get(key) === request) inFlight.delete(key);
    });
  return request;
}

export function isFootballLeague(league: string): boolean {
  return FOOTBALL_LEAGUES.has(league);
}

/** The tabs a league's leaders table offers, before the payload has a say. */
export function statOptionsFor(league: string): { key: LeaderStat; label: string }[] {
  return isFootballLeague(league) ? FOOTBALL_LEADER_STATS : LEADER_STATS;
}

/**
 * Fetches league stat leaders via the /api/leaders endpoint, which proxies
 * ESPN's public v3 leaders API (avoids browser CORS).
 */
export function useLeagueLeaders(league: string, limit = 8) {
  const options = useMemo(() => statOptionsFor(league), [league]);
  const [requested, setRequested] = useState<LeaderStat>(options[0].key);
  const [pending, setPending] = useState(true);

  /**
   * The tab actually shown.
   *
   * A league switch makes the remembered tab meaningless — 'points' means
   * nothing to the NFL, 'passingYards' nothing to the NBA — so an invalid one
   * falls back to the league's first stat in the SAME render, rather than
   * firing a request for a stat the league does not publish and correcting on
   * the next one.
   */
  const stat = options.some((option) => option.key === requested) ? requested : options[0].key;

  const leagueKey = LEAGUE_NAMES[league] ? league : 'nba';
  const cacheKey = `${leagueKey}:${stat}:${limit}`;

  /**
   * The answer we are holding, tagged with the question it answers.
   *
   * A rail that switched from the NBA to the WNBA still had the NBA's payload in
   * state for a render or two; tagging it means the surface never prints last
   * league's players under this league's heading. A tag that does not match the
   * current question reads as "nothing yet", not as stale data.
   */
  const [result, setResult] = useState<{ key: string; data?: LeadersData; error?: string } | null>(
    null,
  );

  const fetchLeaders = useCallback(
    async (key: string, selectedStat: LeaderStat) => {
      const requestedKey = `${key}:${selectedStat}:${limit}`;
      const remembered = readCache(requestedKey);
      if (remembered) {
        setResult({ key: requestedKey, data: remembered });
        setPending(false);
        return;
      }
      setPending(true);
      try {
        const url = `/api/leaders?league=${encodeURIComponent(key)}&stat=${encodeURIComponent(selectedStat)}&limit=${limit}`;
        setResult({ key: requestedKey, data: await loadLeaders(url, requestedKey) });
      } catch (err) {
        setResult({
          key: requestedKey,
          error: err instanceof Error ? err.message : 'Failed to load leaders',
        });
      } finally {
        setPending(false);
      }
    },
    [limit],
  );

  useEffect(() => {
    fetchLeaders(leagueKey, stat);
  }, [fetchLeaders, leagueKey, stat]);

  const current = result?.key === cacheKey ? result : null;
  const data = current?.data ?? null;
  const error = current?.error ?? null;
  // With no answer for the current question and no failure, the honest state is
  // "loading" — not the empty state, which would claim the league has no players.
  const loading = error === null && (pending || data === null);

  return { data, loading, error, stat, setStat: setRequested, options };
}
