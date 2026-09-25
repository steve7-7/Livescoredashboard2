import {
  type TrendingMatch,
  type TrendingPayload,
  type TrendingSelection,
} from './trendingMatchFeed';

export interface TrendingResult {
  matches: TrendingMatch[];
  source: 'espn' | 'cached';
  selection: TrendingSelection;
}

const sports = new Set(['soccer', 'basketball', 'football', 'baseball', 'hockey']);
const statuses = new Set(['live', 'halftime', 'scheduled', 'final']);
const selections = new Set(['live', 'upcoming', 'recent', 'empty']);

function isMatch(value: unknown): value is TrendingMatch {
  if (!value || typeof value !== 'object') return false;
  const match = value as Record<string, unknown>;
  return typeof match.id === 'number' && Number.isSafeInteger(match.id)
    && sports.has(String(match.sport)) && statuses.has(String(match.status))
    && typeof match.league === 'string'
    && typeof match.homeTeam === 'string' && !!match.homeTeam.trim()
    && typeof match.awayTeam === 'string' && !!match.awayTeam.trim()
    && typeof match.homeAbbr === 'string' && typeof match.awayAbbr === 'string'
    && typeof match.time === 'string'
    && (match.homeScore === null || (typeof match.homeScore === 'number' && Number.isFinite(match.homeScore) && match.homeScore >= 0))
    && (match.awayScore === null || (typeof match.awayScore === 'number' && Number.isFinite(match.awayScore) && match.awayScore >= 0))
    && (match.homeLogo === undefined || typeof match.homeLogo === 'string')
    && (match.awayLogo === undefined || typeof match.awayLogo === 'string')
    && (match.homeColor === undefined || typeof match.homeColor === 'string')
    && (match.awayColor === undefined || typeof match.awayColor === 'string')
    && (match.status === 'scheduled' || (match.homeScore !== null && match.awayScore !== null));
}

/** Fetch only real, validated provider rows from the same-origin API. */
export async function fetchTrendingMatches(signal?: AbortSignal): Promise<TrendingResult> {
  const response = await fetch('/api/matches/trending', { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error('Trending match feed unavailable');
  const payload = await response.json() as TrendingPayload;
  if (!payload || payload.success !== true || !Array.isArray(payload.matches)
    || (payload.source !== 'espn' && payload.source !== 'cached')
    || !selections.has(String(payload.selection))) {
    throw new Error('Invalid trending match response');
  }
  return {
    matches: payload.matches.filter(isMatch).slice(0, 8),
    source: payload.source,
    selection: payload.selection,
  };
}
