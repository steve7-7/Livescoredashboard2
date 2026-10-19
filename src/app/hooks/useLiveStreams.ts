import { useCallback, useEffect, useState } from 'react';
import { mockMatches, type Match } from '@/app/data/mockData';
import { normalizeMatch, type ApiMatch } from '@/app/services/normalizers';
import { extractLiveStreamMatches, getLiveStreamMatches } from '@/app/services/streamApi';

const demoStreamMatches = mockMatches.filter(
  (match) => match.status === 'live' && match.sport === 'football',
);

type StreamMatch = Match & { streamId?: string; streamUnavailable?: boolean };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function readText(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

/**
 * The id the stream provider's `/link/{id}` endpoint resolves.
 *
 * Its `/all-match` listing is a Sofascore-style event feed: every event
 * carries a numeric scoreboard `id` *and* an opaque `customId` (e.g.
 * "pxwrxlhyljyvryk") plus a `slug`. Only the opaque values are stream keys —
 * posting the numeric scoreboard id makes the provider answer
 * `{"url": ""}`, which surfaced as "Stream not live yet" on every card.
 * Prefer `customId`, then `slug`, then the numeric id.
 */
function readStreamId(rec: Record<string, unknown>): string | undefined {
  const opaque = readText(rec.customId, rec.customID, rec.streamId, rec.stream_id, rec.slug);
  if (opaque) return opaque;
  if (typeof rec.id === 'number' && Number.isFinite(rec.id)) return String(rec.id);
  return readText(rec.id);
}

/**
 * Elapsed minute for a Sofascore-style event. The feed sends period
 * timestamps rather than a played minute, so derive one from the period start
 * (45' for the second half) and fall back to an explicit clock when present.
 */
function deriveLiveMinute(rec: Record<string, unknown>): string | undefined {
  const time = asRecord(rec.time);

  const explicit = Number(time?.minute ?? time?.played ?? rec.minute);
  if (Number.isFinite(explicit) && explicit > 0) return `${Math.floor(explicit)}'`;

  const status = asRecord(rec.status);
  const description = readText(status?.description)?.toLowerCase() ?? '';
  const base = /2nd half|second half/.test(description)
    ? 45
    : /1st half|first half/.test(description)
      ? 0
      : null;
  const periodStart = Number(time?.currentPeriodStartTimestamp);
  if (base === null || !Number.isFinite(periodStart) || periodStart <= 0) return undefined;

  const elapsed = Math.floor((Date.now() / 1000 - periodStart) / 60);
  const minute = Math.min(90, base + Math.max(0, elapsed));
  return minute > 0 ? `${minute}'` : undefined;
}

/**
 * Normalize a raw event into the Match shape expected by stream cards.
 * Handles the flat provider shape (`home_name`/`away_name`/`score`/`id`),
 * the Sofascore-style event feed the stream provider actually serves
 * (`homeTeam.name`, `homeScore.current`, `customId`), and the scores-only
 * AllSports fallback (tagged `_streamUnavailable` server-side).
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
    const unavailable = Boolean(rec._streamUnavailable);

    return {
      id: rawId,
      streamId: unavailable ? undefined : rawId,
      sport: 'football',
      homeTeam,
      awayTeam,
      homeScore,
      awayScore,
      status: isLive ? 'live' : 'upcoming',
      time: isLive ? 'LIVE' : (rec.kickoff != null ? new Date(String(rec.kickoff)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'TBD'),
      league: league.trim(),
      streamUnavailable: unavailable,
    };
  }

  // Fallback shape: AllSports / generic ApiMatch — and the Sofascore-style
  // listing the stream provider actually returns. `normalizeMatch` already
  // understands `homeTeam`/`awayTeam` objects, `status` objects and nested
  // `homeScore.current` scores, so use it for the shared fields.
  const normalized = normalizeMatch(raw as ApiMatch);
  if (!normalized) return null;

  // The stream provider is a football provider. Keep non-football events out.
  if (normalized.sport !== 'soccer' && normalized.sport !== 'football') return null;
  if (normalized.status === 'final') return null;

  // Only a listing from the stream provider itself carries usable stream ids.
  // Scores-only fallbacks are tagged `_streamUnavailable` by the edge function.
  const streamId = rec._streamUnavailable ? undefined : readStreamId(rec);
  const derivedMinute = normalized.status === 'live' ? deriveLiveMinute(rec) : undefined;

  return {
    id: String(normalized.id || readText(rec.customId) || `stream-match-${index}`),
    streamId,
    streamUnavailable: Boolean(rec._streamUnavailable) || !streamId,
    sport: 'football',
    homeTeam: normalized.homeTeam,
    awayTeam: normalized.awayTeam,
    homeScore: normalized.homeScore,
    awayScore: normalized.awayScore,
    status: normalized.status === 'scheduled' ? 'upcoming' : 'live',
    time: normalized.status === 'halftime' ? 'HT' : (derivedMinute ?? normalized.time),
    minute: normalized.status === 'halftime' ? 'HT' : (derivedMinute ?? normalized.minute),
    kickoffAt: normalized.kickoffAt,
    league: normalized.league.trim(),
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
