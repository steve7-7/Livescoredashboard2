import { useCallback, useEffect, useState } from 'react';
import { mockMatches, type Match } from '@/app/data/mockData';
import { normalizeMatch, type ApiMatch } from '@/app/services/normalizers';
import { extractLiveStreamMatches, getLiveStreamMatches } from '@/app/services/streamApi';

const demoStreamMatches = mockMatches.filter(
  (match) => match.status === 'live' && match.sport === 'football',
);

function toStreamMatch(raw: unknown, index: number): Match | null {
  if (!raw || typeof raw !== 'object') return null;

  const normalized = normalizeMatch(raw as ApiMatch);
  if (!normalized) return null;

  // The stream provider is a football provider. Keep non-football events out
  // of the cards even when AllSports returns every sport in its live feed.
  if (normalized.sport !== 'soccer' && normalized.sport !== 'football') return null;
  if (normalized.status === 'final') return null;

  return {
    id: String(normalized.id || `stream-match-${index}`),
    sport: 'football',
    homeTeam: normalized.homeTeam,
    awayTeam: normalized.awayTeam,
    homeScore: normalized.homeScore,
    awayScore: normalized.awayScore,
    status: normalized.status === 'halftime' ? 'live' : 'live',
    time: normalized.time,
    league: normalized.league,
    minute: normalized.status === 'live' ? normalized.time : undefined,
  };
}

export function normalizeStreamMatches(payload: unknown): Match[] {
  return extractLiveStreamMatches(payload)
    .map(toStreamMatch)
    .filter((match): match is Match => match !== null);
}

export function useLiveStreams() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usingDemoData, setUsingDemoData] = useState(false);

  const fetchStreams = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const payload = await getLiveStreamMatches();
      const liveMatches = normalizeStreamMatches(payload);
      setMatches(liveMatches);
      setUsingDemoData(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Live stream listing is unavailable.';
      setMatches(demoStreamMatches);
      setUsingDemoData(true);
      setError(`${message} Showing demo cards.`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStreams();
  }, [fetchStreams]);

  return {
    matches,
    loading,
    error,
    usingDemoData,
    refetch: fetchStreams,
  };
}
