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

const LEAGUE_NAMES: Record<string, string> = {
  nba: 'NBA',
  wnba: 'WNBA',
  'mens-college-basketball': 'NCAA Men',
  'womens-college-basketball': 'NCAA Women',
  nfl: 'NFL',
};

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
  const [data, setData] = useState<LeadersData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  const fetchLeaders = useCallback(async (selectedStat: LeaderStat) => {
    setLoading(true);
    setError(null);
    try {
      const key = LEAGUE_NAMES[league] ? league : 'nba';
      const res = await fetch(`/api/leaders?league=${encodeURIComponent(key)}&stat=${encodeURIComponent(selectedStat)}&limit=${limit}`, {
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`Leaders API error (${res.status})`);
      const json: LeadersData = await res.json();
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load leaders');
    } finally {
      setLoading(false);
    }
  }, [league, limit]);

  useEffect(() => {
    fetchLeaders(stat);
  }, [fetchLeaders, stat]);

  return { data, loading, error, stat, setStat: setRequested, options };
}
