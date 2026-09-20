import { useCallback, useEffect, useState } from 'react';
import { mockMatches, type Match } from '@/app/data/mockData';
import { normalizeMatch, type ApiMatch } from '@/app/services/normalizers';
import { extractLiveStreamMatches, getLiveStreamMatches } from '@/app/services/streamApi';

const demoStreamMatches = mockMatches.filter(
  (match) => match.status === 'live' && match.sport === 'football',
);

type StreamMatch = Match & { streamId?: string; streamUnavailable?: boolean };

/**
 * Normalize a raw event into the Match shape expected by stream cards.
 * Handles both the primary stream provider (`football-live-stream-api`, which
 * uses `home_name`/`away_name`/`score`/`id`) and the fallback scores provider
 * (AllSports, handled by normalizeMatch).
 */
function toStreamMatch(raw: unknown, index: number): StreamMatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;

  // Primary-provider shape: `home_name`, `away_name`, `score` ("1 - 0"),
  // opaque string `id`, optional `league`, `status`, `kickoff`.
  const isStreamProviderShape =
    typeof rec.home_name === 'string' || typeof rec.away_name === 'string';

  if (isStreamProviderShape) {
    const homeTeam = String(rec.home_name ?? rec.homeName ?? 'Home');
    const awayTeam = String(rec.away_name ?? rec.awayName ?? 'Away');
    const league = typeof rec.league === 'string' ? rec.league : 'Live Football';
    const statusRaw = String(rec.status ?? '').toLowerCase();
    const isLive = /live|inplay|in play|half.?time|1h|2h/.test(statusRaw) ||
      (!/not.start|scheduled|upcoming|ft|full.?time|finished/i.test(statusRaw) &&
        (rec.score != null));

    const scoreStr = typeof rec.score === 'string' ? rec.score : '';
    let homeScore = 0;
    let awayScore = 0;
    const parts = scoreStr.split(/[-–]/).map((p) => parseInt(p.trim(), 10));
    if (parts.length >= 2) {
      homeScore = Number.isFinite(parts[0]) ? parts[0] : 0;
      awayScore = Number.isFinite(parts[1]) ? parts[1] : 0;
    } else {
      const hs = typeof rec.home_score === 'number' ? rec.home_score : (rec.homeScore as number | undefined);
      const as = typeof rec.away_score === 'number' ? rec.away_score : (rec.awayScore as number | undefined);
      if (typeof hs === 'number') homeScore = hs;
      if (typeof as === 'number') awayScore = as;
    }

    const rawId = rec.id != null ? String(rec.id) : `stream-match-${index}`;

    return {
      id: rawId,
      streamId: rawId,
      sport: 'football',
      homeTeam,
      awayTeam,
      homeScore,
      awayScore,
      status: isLive ? 'live' : 'upcoming',
      time: isLive ? 'LIVE' : (rec.kickoff != null ? new Date(String(rec.kickoff)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'TBD'),
      league,
      streamUnavailable: Boolean(rec._streamUnavailable),
    };
  }

  // Fallback shape: AllSports / generic ApiMatch.
  const normalized = normalizeMatch(raw as ApiMatch);
  if (!normalized) return null;

  // The stream provider is a football provider. Keep non-football events out.
  if (normalized.sport !== 'soccer' && normalized.sport !== 'football') return null;
  if (normalized.status === 'final') return null;

  // AllSports listings are scores-only: the card should show a "demo/preview"
  // state rather than pretending a real stream link exists.
  const streamUnavailable = Boolean(rec._streamUnavailable) || true;

  return {
    id: String(normalized.id || `stream-match-${index}`),
    streamUnavailable,
    sport: 'football',
    homeTeam: normalized.homeTeam,
    awayTeam: normalized.awayTeam,
    homeScore: normalized.homeScore,
    awayScore: normalized.awayScore,
    status: normalized.status === 'halftime' ? 'live' : normalized.status === 'scheduled' ? 'upcoming' : 'live',
    time: normalized.time,
    league: normalized.league,
    minute: normalized.status === 'live' ? normalized.time : undefined,
  };
}

interface StreamListingEnvelope {
  matches?: unknown;
  streamLinksAvailable?: boolean;
}

export function normalizeStreamMatches(payload: unknown): StreamMatch[] {
  const array = extractLiveStreamMatches(payload);
  const linksAvailable =
    payload && typeof payload === 'object'
      ? (payload as StreamListingEnvelope).streamLinksAvailable !== false
      : true;

  return array
    .map((raw, i) => toStreamMatch(raw, i))
    .filter((m): m is StreamMatch => m !== null)
    .map((m) => ({ ...m, streamUnavailable: m.streamUnavailable || !linksAvailable }));
}

export function useLiveStreams() {
  const [matches, setMatches] = useState<StreamMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usingDemoData, setUsingDemoData] = useState(false);
  const [streamLinksAvailable, setStreamLinksAvailable] = useState(true);

  const fetchStreams = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const payload = await getLiveStreamMatches();
      const liveMatches = normalizeStreamMatches(payload);
      // Filter to live football only (matches that haven't kicked off yet also
      // come back from /all-match, but the "Watch Live" UX is misleading for
      // them — they don't have a stream URL until near kickoff).
      const liveOnly = liveMatches.filter((m) => m.status === 'live');
      setMatches(liveOnly.length > 0 ? liveOnly : liveMatches);
      setUsingDemoData(false);
      setStreamLinksAvailable(
        payload && typeof payload === 'object'
          ? (payload as StreamListingEnvelope).streamLinksAvailable !== false
          : true,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Live stream listing is unavailable.';
      // Tag demo matches so clicking Watch Live doesn't try to hit a stream
      // API with a synthetic slug.
      const demoTagged: StreamMatch[] = demoStreamMatches.map((m) => ({
        ...m,
        streamUnavailable: true,
      }));
      setMatches(demoTagged);
      setUsingDemoData(true);
      setStreamLinksAvailable(false);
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
    streamLinksAvailable,
    refetch: fetchStreams,
  };
}

/** Normalize strings for fuzzy fixture matching (case/punctuation-insensitive). */
export function normalizeTeamName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[·.'’\-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Try to find the streams-page Match that corresponds to a live-scores feed
 * fixture. Exposed so StreamsPage can auto-open a card navigated to via a
 * "Watch" link on a live-score card, even though the two feeds use different
 * providers (and therefore different ids).
 */
export function findMatchingStreamMatch(
  streamMatches: Match[],
  fixture: { homeTeam: string; awayTeam: string; league?: string } | null,
): Match | null {
  if (!fixture) return null;
  const home = normalizeTeamName(fixture.homeTeam);
  const away = normalizeTeamName(fixture.awayTeam);
  const league = fixture.league ? normalizeTeamName(fixture.league) : null;

  let best: Match | null = null;
  let bestScore = 0;

  for (const m of streamMatches) {
    const mHome = normalizeTeamName(m.homeTeam);
    const mAway = normalizeTeamName(m.awayTeam);
    const mLeague = normalizeTeamName(m.league);

    const homeHit =
      mHome === home ||
      mHome.includes(home) ||
      home.includes(mHome) ||
      mHome.startsWith(home.slice(0, 4)) ||
      home.startsWith(mHome.slice(0, 4));
    const awayHit =
      mAway === away ||
      mAway.includes(away) ||
      away.includes(mAway) ||
      mAway.startsWith(away.slice(0, 4)) ||
      away.startsWith(mAway.slice(0, 4));

    if (!homeHit || !awayHit) continue;

    let score = (homeHit ? 1 : 0) + (awayHit ? 1 : 0);
    if (league && (mLeague === league || mLeague.includes(league) || league.includes(mLeague))) {
      score += 1;
    }
    // Prefer live matches over upcoming ones for a Watch link.
    if (m.status === 'live') score += 2;
    else if (m.status === 'upcoming') score += 1;
    if (m.streamId && !m.streamUnavailable) score += 1;

    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }

  return bestScore >= 2 ? best : null;
}
