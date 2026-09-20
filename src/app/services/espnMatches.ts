// ESPN public scoreboard client — the app's primary live-matches feed.
//
// Hits the keyless, CORS-open endpoint:
//
//   https://site.api.espn.com/apis/site/v2/sports/{sport}/{league}/scoreboard
//
// once per configured league, and normalizes every event (live, scheduled and
// final) into the app's LiveMatch shape. Unlike the quota-limited RapidAPI
// feeds behind the Supabase edge function, ESPN can be polled freely, so this
// sits FIRST in the ScoreSimulator/useMatches chains and the edge feeds are
// the backup, not the other way round.
//
// Coverage: 12 soccer leagues plus the NBA, NFL and MLB. ESPN's public site
// API has no tennis scoreboard, so tennis views keep flowing through the
// legacy chain (the hooks skip ESPN when the active filter is tennis-only).
//
// Every match carries its ESPN event id + league slug, so the MatchCentre's
// summary panel can pull commentary/boxscore stats directly without the fuzzy
// scoreboard resolve.

import { LiveMatch, MatchStatus, Sport } from '@/app/data/sportsData';
import { formatKickoffTime } from '@/app/services/matchTime';

export interface EspnMatchLeague {
  /** ESPN sport-path slug, e.g. "soccer/eng.1". */
  slug: string;
  /** App sport bucket the league's matches land in. */
  sport: Exclude<Sport, 'all'>;
  /** Fallback league name when the scoreboard omits leagues metadata. */
  label: string;
}

/**
 * Every league polled for matches. Failures are per-league, so a dead or
 * out-of-season league degrades to "no rows" instead of failing the feed.
 */
export const ESPN_MATCH_LEAGUES: EspnMatchLeague[] = [
  { slug: 'soccer/eng.1', sport: 'soccer', label: 'Premier League' },
  { slug: 'soccer/esp.1', sport: 'soccer', label: 'La Liga' },
  { slug: 'soccer/ger.1', sport: 'soccer', label: 'Bundesliga' },
  { slug: 'soccer/ita.1', sport: 'soccer', label: 'Serie A' },
  { slug: 'soccer/fra.1', sport: 'soccer', label: 'Ligue 1' },
  { slug: 'soccer/uefa.champions', sport: 'soccer', label: 'Champions League' },
  { slug: 'soccer/uefa.europa', sport: 'soccer', label: 'Europa League' },
  { slug: 'soccer/ned.1', sport: 'soccer', label: 'Eredivisie' },
  { slug: 'soccer/por.1', sport: 'soccer', label: 'Primeira Liga' },
  { slug: 'soccer/usa.1', sport: 'soccer', label: 'MLS' },
  { slug: 'soccer/mex.1', sport: 'soccer', label: 'Liga MX' },
  { slug: 'soccer/bra.1', sport: 'soccer', label: 'Brasileirão' },
  { slug: 'basketball/nba', sport: 'basketball', label: 'NBA' },
  { slug: 'football/nfl', sport: 'football', label: 'NFL' },
  { slug: 'baseball/mlb', sport: 'baseball', label: 'MLB' },
];

const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports';
const CACHE_TTL_MS = 60_000;
const EMPTY_TTL_MS = 30_000;
const TOTAL_LIMIT = 200;

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object';
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function asText(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function hashId(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Best-effort club logo URL from an ESPN team object (`logos[]` or `logo`). */
function teamLogoOf(team: Record<string, unknown>): string | undefined {
  const logos = asArray(team.logos) as Array<Record<string, unknown>>;
  const first = logos[0];
  if (first && typeof first.href === 'string' && first.href) return first.href;
  if (typeof team.logo === 'string' && team.logo) return team.logo;
  return undefined;
}

interface SideInfo {
  name: string;
  abbr: string;
  score: number;
  color: string;
  logo?: string;
}

function readSide(raw: Record<string, unknown>, fallbackName: string): SideInfo {
  const team = isRecord(raw.team) ? raw.team : {};
  const name =
    asText(team.displayName ?? team.shortDisplayName ?? team.name) || fallbackName;
  const parsed = parseInt(asText(raw.score ?? '0'), 10);
  const colorValue = asText(team.color);
  return {
    name,
    abbr: asText(team.abbreviation) || name.slice(0, 3).toUpperCase(),
    score: Number.isFinite(parsed) ? parsed : 0,
    color: colorValue ? `#${colorValue}` : '#64748B',
    logo: teamLogoOf(team),
  };
}

/**
 * Normalize one ESPN scoreboard event into a LiveMatch. Returns null when the
 * event is missing the competition/competitor data a card needs — the caller
 * drops it rather than rendering a broken row.
 */
export function espnEventToLiveMatch(
  rawEvent: unknown,
  league: EspnMatchLeague,
  leagueName?: string,
  leagueLogo?: string,
): LiveMatch | null {
  if (!isRecord(rawEvent)) return null;
  const eventId = rawEvent.id != null ? String(rawEvent.id) : '';
  if (!eventId) return null;

  const compRaw = asArray(rawEvent.competitions)[0];
  if (!isRecord(compRaw)) return null;

  const competitors = asArray(compRaw.competitors).filter(isRecord);
  const homeRaw =
    competitors.find((c) => c.homeAway === 'home') ?? competitors[0];
  const awayRaw =
    competitors.find((c) => c.homeAway === 'away') ?? competitors[1];
  if (!homeRaw || !awayRaw) return null;

  const home = readSide(homeRaw, 'Home');
  const away = readSide(awayRaw, 'Away');

  const statusRec = isRecord(compRaw.status) ? compRaw.status : {};
  const typeRec = isRecord(statusRec.type) ? statusRec.type : {};
  const state = asText(typeRec.state) || 'pre';
  const detail = asText(typeRec.detail);
  const shortDetail = asText(typeRec.shortDetail);
  const displayClock = asText(statusRec.displayClock);
  const period = typeof statusRec.period === 'number' ? statusRec.period : undefined;

  let status: MatchStatus =
    state === 'post' ? 'final' : state === 'in' ? 'live' : 'scheduled';
  if (
    status === 'live' &&
    /half\s*-?\s*time/i.test(`${detail} ${shortDetail} ${asText(typeRec.name)}`)
  ) {
    status = 'halftime';
  }

  const kickoffAt = typeof rawEvent.date === 'string' ? rawEvent.date : undefined;

  let time: string;
  let minute: string | undefined;
  if (status === 'final') {
    time = 'FT';
  } else if (status === 'halftime') {
    time = 'HT';
  } else if (status === 'scheduled') {
    time = formatKickoffTime(kickoffAt) ?? shortDetail ?? detail ?? '';
  } else if (league.sport === 'soccer') {
    time = displayClock || shortDetail || detail || '';
    if (/^\d+'/.test(displayClock)) minute = displayClock;
  } else if (league.sport === 'basketball' || league.sport === 'football') {
    time =
      period != null && displayClock
        ? `Q${period} ${displayClock}`
        : displayClock || shortDetail || detail || '';
  } else {
    // Baseball: ESPN puts "Top 7th" / "Final/10" style labels in shortDetail.
    time = shortDetail || displayClock || detail || '';
  }

  const numericId = Number(eventId);

  return {
    id: Number.isFinite(numericId) ? numericId : hashId(eventId),
    sport: league.sport,
    league: leagueName || league.label,
    homeTeam: home.name,
    awayTeam: away.name,
    homeScore: home.score,
    awayScore: away.score,
    time,
    status,
    minute,
    kickoffAt,
    homeColor: home.color,
    awayColor: away.color,
    homeAbbr: home.abbr,
    awayAbbr: away.abbr,
    homeLogo: home.logo,
    awayLogo: away.logo,
    leagueLogo,
    espnEventId: eventId,
    espnLeagueSlug: league.slug,
  };
}

const STATUS_RANK: Record<MatchStatus, number> = {
  live: 0,
  halftime: 1,
  scheduled: 2,
  final: 3,
};

function compareMatches(a: LiveMatch, b: LiveMatch): number {
  const rank = STATUS_RANK[a.status] - STATUS_RANK[b.status];
  if (rank !== 0) return rank;
  const aMs = a.kickoffAt ? new Date(a.kickoffAt).getTime() : NaN;
  const bMs = b.kickoffAt ? new Date(b.kickoffAt).getTime() : NaN;
  if (Number.isNaN(aMs) && Number.isNaN(bMs)) return a.league.localeCompare(b.league);
  if (Number.isNaN(aMs)) return 1;
  if (Number.isNaN(bMs)) return -1;
  // Finals: most recent first. Everything else: earliest kickoff first.
  return a.status === 'final' ? bMs - aMs : aMs - bMs;
}

/** Fetch + normalize one league's scoreboard. Resolves [] on any failure. */
async function fetchLeague(
  league: EspnMatchLeague,
  dates?: string,
  signal?: AbortSignal,
): Promise<LiveMatch[]> {
  const url = `${ESPN_BASE}/${league.slug}/scoreboard${dates ? `?dates=${dates}` : ''}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'omit',
    signal,
  });
  if (!res.ok) return [];
  const data: unknown = await res.json();
  if (!isRecord(data)) return [];

  const leaguesMeta = asArray(data.leagues).filter(isRecord);
  const meta = leaguesMeta[0];
  const leagueName = (meta && asText(meta.name)) || league.label;
  const leagueLogos = asArray(meta?.logos) as Array<Record<string, unknown>>;
  const firstLogo = leagueLogos[0];
  const leagueLogo =
    firstLogo && typeof firstLogo.href === 'string' ? firstLogo.href : undefined;

  return asArray(data.events)
    .map((ev) => espnEventToLiveMatch(ev, league, leagueName, leagueLogo))
    .filter((m): m is LiveMatch => m !== null);
}

export interface FetchEspnMatchesOptions {
  /** League subset — defaults to all of ESPN_MATCH_LEAGUES. */
  leagues?: EspnMatchLeague[];
  /** Scoreboard day as YYYYMMDD. Omit for ESPN's current slate. */
  dates?: string;
  limit?: number;
  signal?: AbortSignal;
  /** Skip the cache read (still writes the fresh result). */
  force?: boolean;
}

export interface FetchEspnMatchesResult {
  matches: LiveMatch[];
  /** How many leagues returned at least one usable match. */
  leaguesServed: number;
}

interface CacheEntry {
  data: FetchEspnMatchesResult;
  ts: number;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<FetchEspnMatchesResult>>();

function cacheKey(leagues: EspnMatchLeague[], dates?: string): string {
  return `${dates ?? 'current'}:${leagues.map((l) => l.slug).join(',')}`;
}

/** Test hook — the hooks' polling tests need a clean slate between cases. */
export function clearEspnMatchesCache(): void {
  cache.clear();
  inFlight.clear();
}

/**
 * Pull every configured league's scoreboard concurrently, flatten, dedupe by
 * league+event id, sort live-first, and cap to `limit`. Never throws —
 * resolves `{ matches: [], leaguesServed: 0 }` when ESPN is unreachable so
 * the caller's fallback chain (edge feed → streams → cache → demo) proceeds.
 */
export async function fetchEspnMatches(
  opts: FetchEspnMatchesOptions = {},
): Promise<FetchEspnMatchesResult> {
  const leagues = opts.leagues ?? ESPN_MATCH_LEAGUES;
  const key = cacheKey(leagues, opts.dates);

  if (!opts.force) {
    const hit = cache.get(key);
    if (hit) {
      const ttl = hit.data.matches.length > 0 ? CACHE_TTL_MS : EMPTY_TTL_MS;
      if (Date.now() - hit.ts < ttl) return hit.data;
    }
    const pending = inFlight.get(key);
    if (pending) return pending;
  }

  const run = (async (): Promise<FetchEspnMatchesResult> => {
    let leaguesServed = 0;
    const perLeague = await Promise.all(
      leagues.map(async (league) => {
        if (opts.signal?.aborted) return [];
        try {
          const items = await fetchLeague(league, opts.dates, opts.signal);
          if (items.length > 0) leaguesServed += 1;
          return items;
        } catch {
          return [];
        }
      }),
    );

    const seen = new Set<string>();
    const unique: LiveMatch[] = [];
    for (const m of perLeague.flat()) {
      const dedupeKey = `${m.espnLeagueSlug}:${m.espnEventId}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      unique.push(m);
    }
    unique.sort(compareMatches);

    const out: FetchEspnMatchesResult = {
      matches: unique.slice(0, opts.limit ?? TOTAL_LIMIT),
      leaguesServed,
    };
    cache.set(key, { data: out, ts: Date.now() });
    return out;
  })().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, run);
  return run;
}
