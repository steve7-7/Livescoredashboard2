import { useEffect, useState, useCallback } from 'react';

export type LeaderStat = 'points' | 'rebounds' | 'assists' | 'threes' | 'steals' | 'blocks' | 'fieldGoalPct';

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

const LEAGUE_NAMES: Record<string, string> = {
  nba: 'NBA',
  wnba: 'WNBA',
  'mens-college-basketball': 'NCAA Men',
  'womens-college-basketball': 'NCAA Women',
};

/**
 * Fetches basketball league stat leaders via the /api/leaders endpoint,
 * which proxies ESPN's public v3 leaders API (avoids browser CORS).
 */
export function useLeagueLeaders(league: string, limit = 8) {
  const [stat, setStat] = useState<LeaderStat>('points');
  const [data, setData] = useState<LeadersData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return { data, loading, error, stat, setStat };
}
