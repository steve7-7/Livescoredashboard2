// A small, provider-backed match pulse. "Trending" means editorial priority
// (in-play and close games first), not an invented audience or search metric.
// Shared by the /api/matches/trending function and its browser client.

export type TrendingStatus = 'live' | 'halftime' | 'scheduled' | 'final';
export type TrendingSelection = 'live' | 'upcoming' | 'recent' | 'empty';
export type TrendingSport = 'soccer' | 'basketball' | 'football' | 'baseball' | 'hockey';

export interface TrendingMatch {
  id: number;
  sport: TrendingSport;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeAbbr: string;
  awayAbbr: string;
  homeScore: number | null;
  awayScore: number | null;
  status: TrendingStatus;
  time: string;
  kickoffAt?: string;
  homeLogo?: string;
  awayLogo?: string;
  homeColor?: string;
  awayColor?: string;
  espnEventId?: string;
  espnLeagueSlug?: string;
}

export interface TrendingPayload {
  success: boolean;
  matches: TrendingMatch[];
  selection: TrendingSelection;
  source: 'espn' | 'cached' | 'unavailable';
  fetchedAt?: string;
  error?: string;
}

export const TRENDING_LEAGUES: ReadonlyArray<{ slug: string; sport: TrendingSport; label: string }> = [
  { slug: 'soccer/eng.1', sport: 'soccer', label: 'Premier League' },
  { slug: 'soccer/esp.1', sport: 'soccer', label: 'La Liga' },
  { slug: 'soccer/ger.1', sport: 'soccer', label: 'Bundesliga' },
  { slug: 'soccer/ita.1', sport: 'soccer', label: 'Serie A' },
  { slug: 'soccer/uefa.champions', sport: 'soccer', label: 'Champions League' },
  { slug: 'soccer/usa.1', sport: 'soccer', label: 'MLS' },
  { slug: 'basketball/nba', sport: 'basketball', label: 'NBA' },
  { slug: 'football/nfl', sport: 'football', label: 'NFL' },
  { slug: 'baseball/mlb', sport: 'baseball', label: 'MLB' },
  { slug: 'hockey/nhl', sport: 'hockey', label: 'NHL' },
];

const record = (value: unknown): Record<string, any> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : null;
const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';

function score(value: unknown): number | null {
  const raw = record(value)?.displayValue ?? value;
  if ((typeof raw !== 'number' && typeof raw !== 'string') || String(raw).trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function competitor(value: unknown) {
  const side = record(value);
  const team = record(side?.team);
  const name = text(team?.displayName) || text(team?.shortDisplayName) || text(team?.name);
  if (!name) return null;
  return {
    name,
    abbr: text(team?.abbreviation) || name.slice(0, 3).toUpperCase(),
    score: score(side?.score),
    logo: text(side?.logo),
    color: text(team?.color) || text(team?.altColor),
  };
}

/** Skip events with missing teams/known status rather than inventing a row. */
export function parseTrendingScoreboard(
  raw: unknown,
  league: (typeof TRENDING_LEAGUES)[number],
): TrendingMatch[] {
  const events = record(raw)?.events;
  if (!Array.isArray(events)) return [];
  const out: TrendingMatch[] = [];
  for (const entry of events) {
    const event = record(entry);
    if (!event || !/^\d+$/.test(String(event.id ?? ''))) continue;
    const id = Number(event.id);
    if (!Number.isSafeInteger(id)) continue;
    const competition = record(event.competitions?.[0]);
    if (!competition || !Array.isArray(competition.competitors)) continue;
    const home = competitor(competition.competitors.find((c: unknown) => record(c)?.homeAway === 'home'));
    const away = competitor(competition.competitors.find((c: unknown) => record(c)?.homeAway === 'away'));
    if (!home || !away) continue;

    const statusInfo = record(competition.status) ?? record(event.status);
    const type = record(statusInfo?.type);
    const state = text(type?.state);
    if (state !== 'in' && state !== 'pre' && state !== 'post') continue;
    // ESPN also reports canceled/postponed events with pre/post states; they
    // are not a completed result or an upcoming fixture.
    const statusText = `${text(type?.name)} ${text(type?.shortDetail)} ${text(type?.detail)}`;
    if (/cancel|postpon|suspend|delay|abandon|forfeit|no contest/i.test(statusText)) continue;
    const detail = text(type?.shortDetail) || text(type?.detail);
    const status: TrendingStatus = state === 'post' ? 'final'
      : state === 'pre' ? 'scheduled'
        : /half\s*-?\s*time/i.test(`${detail} ${text(type?.name)}`) ? 'halftime' : 'live';
    // Match detail pages require numeric scores for an in-play/final result.
    // Never turn missing provider scores into a fictional 0:0 on navigation.
    if (status !== 'scheduled' && (home.score === null || away.score === null)) continue;
    const date = text(competition.date) || text(event.date);
    const kickoffAt = date && Number.isFinite(Date.parse(date)) ? new Date(date).toISOString() : undefined;
    const clock = text(statusInfo?.displayClock);
    const period = typeof statusInfo?.period === 'number' && statusInfo.period > 0 ? statusInfo.period : null;
    let time = status === 'final' ? 'FT' : status === 'halftime' ? 'HT' : status === 'scheduled' ? '' : clock || detail;
    if (status === 'live' && period && clock && league.sport !== 'soccer' && league.sport !== 'baseball') {
      time = `${league.sport === 'hockey' ? 'P' : 'Q'}${period} ${clock}`;
    }

    out.push({
      id, sport: league.sport, league: league.label,
      homeTeam: home.name, awayTeam: away.name,
      homeAbbr: home.abbr, awayAbbr: away.abbr,
      homeLogo: home.logo || undefined, awayLogo: away.logo || undefined,
      homeColor: home.color || undefined, awayColor: away.color || undefined,
      homeScore: status === 'scheduled' ? null : home.score,
      awayScore: status === 'scheduled' ? null : away.score,
      status, time, kickoffAt,
      espnEventId: String(event.id), espnLeagueSlug: league.slug,
    });
  }
  return out;
}

const UPCOMING_HORIZON_MS = 48 * 60 * 60_000;
const RECENT_HORIZON_MS = 24 * 60 * 60_000;

/** Select real matches by match state and score closeness, never fake viewership. */
export function selectTrendingMatches(
  feeds: ReadonlyArray<ReadonlyArray<TrendingMatch>>,
  now = Date.now(),
  limit = 8,
): { matches: TrendingMatch[]; selection: TrendingSelection } {
  const seen = new Set<string>();
  const rows: TrendingMatch[] = [];
  for (const feed of feeds) {
    for (const match of feed) {
      const key = match.espnEventId && match.espnLeagueSlug
        ? `${match.espnLeagueSlug}:${match.espnEventId}` : `${match.sport}:${match.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(match);
    }
  }

  const isLive = (match: TrendingMatch) => match.status === 'live' || match.status === 'halftime';
  const difference = (match: TrendingMatch) => match.homeScore === null || match.awayScore === null
    ? Number.MAX_SAFE_INTEGER : Math.abs(match.homeScore - match.awayScore);
  const progress = (match: TrendingMatch) => Number(match.time.match(/^(\d{1,3})['′]/)?.[1] ?? 0);
  const live = rows.filter(isLive).sort((a, b) => difference(a) - difference(b) || progress(b) - progress(a));
  const upcoming = rows.filter((m) => m.status === 'scheduled' && m.kickoffAt
    && Date.parse(m.kickoffAt) >= now && Date.parse(m.kickoffAt) <= now + UPCOMING_HORIZON_MS)
    .sort((a, b) => Date.parse(a.kickoffAt!) - Date.parse(b.kickoffAt!));
  const recent = rows.filter((m) => m.status === 'final' && m.kickoffAt
    && Date.parse(m.kickoffAt) >= now - RECENT_HORIZON_MS && Date.parse(m.kickoffAt) <= now)
    .sort((a, b) => Date.parse(b.kickoffAt!) - Date.parse(a.kickoffAt!));
  const selection: TrendingSelection = live.length ? 'live' : upcoming.length ? 'upcoming' : recent.length ? 'recent' : 'empty';
  return { matches: [...live, ...upcoming, ...recent].slice(0, limit), selection };
}
