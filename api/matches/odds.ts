// Same-origin ESPN odds aggregator: pre-match prices for the app's odds surfaces.
//
//   GET  /api/matches/odds?sports=soccer,basketball&perLeague=6&days=3&limit=20
//   POST /api/matches/odds  { "sports": ["soccer"], "perLeague": 6, "days": 3 }
//
// Reads ESPN's keyless scoreboards server-side (one fetch per board per day
// offset), keeps only pre-match fixtures that actually carry odds, and flags
// rows past the free allowance as premium. The flag is advisory only — the
// server never withholds rows; the UI decides what to blur or lock.
//
// parameters:
//   sports / sport  app Sport values (`soccer`, `basketball`, …) or `all` for
//                   the default slate. Secondary boards ride along only when
//                   their sport is named explicitly.
//   leagues         ESPN board paths (`football/nfl`) or short league keys
//                   (`nfl`, `epl`, …). Takes precedence over `sports`.
//   perLeague       1-12: cap rows per board, enabling multi-day backfill.
//                   0/absent means "today's boards only".
//   days            1-10: day offsets to scan when `perLeague` is set.
//   limit           1-48: cap total rows (default 48).
//
// Like the other handlers in this folder it is served by Vercel in production
// and mounted by `vite.config.ts` in development, so clients only ever use a
// relative URL. (The dev mount passes query + method only, so POST bodies work
// in production but the client always sends GET.)

import {
  ODDS_LEAGUES as LEAGUES,
  dayStamp,
  mapOdds,
  LEAGUE_KEY_TO_ESPN_PATH,
  normalizeForm,
  normalizeRecord,
  ODDS_SPORTS,
  type EspnOddsPayload,
  type EspnOddsRow,
  type MappedOdds,
  type OddsLeague,
} from '../../shared/espnOdds.js';

/** Rows before this index are free; the rest are flagged `is_premium`. */
export const FREE_MATCHES = 6;
/** Hard cap on rows per response. */
export const MAX_MATCHES = 48;
/** Upstream scoreboards fetched concurrently. */
export const BATCH_SIZE = 20;

const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports';
const FETCH_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 40;
const MAX_WARNINGS = 10;

interface RequestLike {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  /** Parsed JSON body (Vercel populates this for POST; the dev mount does not). */
  body?: unknown;
}
interface ResponseLike {
  status(code: number): ResponseLike;
  setHeader(name: string, value: string): ResponseLike;
  json(body: unknown): unknown;
}

const KNOWN_PATHS = new Set(LEAGUES.map((lg) => lg.path));
const KNOWN_SPORTS = new Set([...ODDS_SPORTS, 'all']);
const SPORT_TOKEN = /^[a-z]+$/;
const ESPN_PATH_TOKEN = /^[a-z]+\/[a-z0-9][a-z0-9._-]{0,79}$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** Normalize a string-or-array query/body value into lowercase tokens. Null = absent. */
function tokenList(value: unknown): string[] | null {
  if (value == null || value === '') return null;
  const raws = Array.isArray(value) ? value : [value];
  const tokens: string[] = [];
  for (const raw of raws) {
    if (typeof raw !== 'string') return null;
    for (const piece of raw.split(',')) {
      const token = piece.trim().toLowerCase();
      if (token) tokens.push(token);
    }
  }
  return tokens;
}

interface ResolvedRequest {
  leagues: OddsLeague[];
  perLeague: number;
  days: number;
  limit: number;
  warnings: string[];
  cacheKey: string;
}

function resolveRequest(params: Record<string, unknown>): ResolvedRequest | { error: string } {
  const sportTokens = [
    ...(tokenList(params.sports) ?? []),
    ...(tokenList(params.sport) ?? []),
  ];
  for (const token of sportTokens) {
    if (!SPORT_TOKEN.test(token)) return { error: `Invalid sports value: ${token}` };
  }
  const knownSports = sportTokens.filter((s) => KNOWN_SPORTS.has(s));
  const unknownSports = sportTokens.filter((s) => !KNOWN_SPORTS.has(s));

  const leagueTokens = tokenList(params.leagues) ?? [];
  const leaguePaths: string[] = [];
  const unknownLeagues: string[] = [];
  for (const token of leagueTokens) {
    const mapped = LEAGUE_KEY_TO_ESPN_PATH[token] ?? token;
    if ((SPORT_TOKEN.test(token) || ESPN_PATH_TOKEN.test(token)) && KNOWN_PATHS.has(mapped)) {
      if (!leaguePaths.includes(mapped)) leaguePaths.push(mapped);
    } else if (SPORT_TOKEN.test(token) || ESPN_PATH_TOKEN.test(token)) {
      unknownLeagues.push(token);
    } else {
      return { error: `Invalid leagues value: ${token}` };
    }
  }

  const askedForSomething = sportTokens.length > 0 || leagueTokens.length > 0;
  const resolvedSports = knownSports.filter((s) => s !== 'all');
  if (askedForSomething && leaguePaths.length === 0 && resolvedSports.length === 0 && !knownSports.includes('all')) {
    return {
      error: `No supported leagues requested. Sports: ${ODDS_SPORTS.join(', ')}. ` +
        `Leagues: ${[...KNOWN_PATHS].join(', ')}.`,
    };
  }

  let leagues: OddsLeague[];
  if (leaguePaths.length) {
    leagues = leaguePaths.map((path) => LEAGUES.find((lg) => lg.path === path) as OddsLeague);
  } else if (resolvedSports.length) {
    leagues = LEAGUES.filter((lg) => resolvedSports.includes(lg.sport));
  } else {
    leagues = LEAGUES.filter((lg) => !lg.secondary);
  }

  // Lenient numerics: garbage resolves to the default, exactly as if the
  // parameter had been omitted — a mistyped `days` must not 400 the panel.
  const perLeagueRaw = Number(params.perLeague);
  const perLeague = perLeagueRaw > 0 ? Math.min(Math.floor(perLeagueRaw), 12) : 0;
  const days = perLeague ? Math.min(Math.max(Math.floor(Number(params.days) || 1), 1), 10) : 1;
  const limit = Math.min(Math.max(Math.floor(Number(params.limit) || MAX_MATCHES), 1), MAX_MATCHES);

  const warnings: string[] = [];
  for (const s of unknownSports) warnings.push(`unknown sport "${s}" ignored`);
  for (const l of unknownLeagues) warnings.push(`unknown league "${l}" ignored`);

  const cacheKey = JSON.stringify({
    leagues: leagues.map((lg) => lg.path).sort(),
    perLeague,
    days,
    limit,
  });
  return { leagues, perLeague, days, limit, warnings, cacheKey };
}

// ── Response cache + in-flight dedupe (per warm instance) ────────────────────

const cache = new Map<string, { expiresAt: number; body: EspnOddsPayload }>();
const pending = new Map<string, Promise<EspnOddsPayload>>();

function readCache(key: string): EspnOddsPayload | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    return undefined;
  }
  return hit.body;
}

function writeCache(key: string, body: EspnOddsPayload): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, body });
}

/** Test hook — the module cache would otherwise leak between cases. */
export function clearOddsCache(): void {
  cache.clear();
  pending.clear();
}

// ── ESPN payload helpers ─────────────────────────────────────────────────────

function teamName(side: unknown): string {
  const team = isRecord(side) && isRecord(side.team) ? side.team : {};
  const name = team.displayName ?? team.shortDisplayName ?? team.name;
  return typeof name === 'string' ? name : '';
}

/**
 * Recent form from a scoreboard competitor (`form: "DLWWL"`).
 *
 * The scoreboard already carries it, so a form strip costs no extra request —
 * and it is the one "tip card" affordance that previously had no data source
 * in this app.
 */
function teamForm(side: unknown): string | null {
  const form = isRecord(side) ? normalizeForm(side.form) : null;
  return form ? form.join('') : null;
}

/** Season record from `records[type=total].summary`, verbatim. */
function teamRecord(side: unknown): string | null {
  if (!isRecord(side)) return null;
  const records = Array.isArray(side.records) ? side.records : [];
  const total = records.find((entry) => isRecord(entry) && entry.type === 'total') ?? records[0];
  return isRecord(total) ? normalizeRecord(total.summary) : null;
}

function teamLogo(side: unknown): string | null {
  const team = isRecord(side) && isRecord(side.team) ? side.team : {};
  if (typeof team.logo === 'string' && team.logo) return team.logo;
  const logos = Array.isArray(team.logos) ? team.logos : [];
  const href = isRecord(logos[0]) ? logos[0].href : null;
  return typeof href === 'string' && href ? href : null;
}

function findSide(competitors: unknown, homeAway: 'home' | 'away'): unknown {
  if (!Array.isArray(competitors)) return null;
  return competitors.find((c) => isRecord(c) && c.homeAway === homeAway) ?? null;
}

interface BoardFetch {
  league: OddsLeague;
  events: unknown[];
  leagueName: string;
  failed: string | null;
}

async function fetchBoard(league: OddsLeague, offset: number): Promise<BoardFetch> {
  const dateQuery = offset === 0 ? '' : `?dates=${dayStamp(offset)}&limit=100`;
  const url = `${ESPN_BASE}/${league.path}/scoreboard${dateQuery}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return { league, events: [], leagueName: league.path, failed: `HTTP ${res.status}` };
    const json = (await res.json()) as { events?: unknown; leagues?: Array<{ name?: unknown }> };
    const events = Array.isArray(json?.events) ? json.events : [];
    const name = json?.leagues?.[0]?.name;
    return {
      league,
      events,
      leagueName: typeof name === 'string' && name ? name : league.path,
      failed: null,
    };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'AbortError';
    return {
      league,
      events: [],
      leagueName: league.path,
      failed: timedOut ? `timed out after ${FETCH_TIMEOUT_MS}ms` : 'request failed',
    };
  }
}

interface CollectedRow {
  row: Omit<EspnOddsRow, 'is_premium'>;
}

function collectRow(
  league: OddsLeague,
  leagueName: string,
  ev: unknown,
  seen: Set<string>,
): CollectedRow | null {
  if (!isRecord(ev)) return null;
  const competitions = Array.isArray(ev.competitions) ? ev.competitions : [];
  const comp = isRecord(competitions[0]) ? competitions[0] : null;
  if (!comp) return null;
  // Pre-match only — but a missing state is treated as upcoming, because the
  // scoreboard endpoint is primarily a pre-game feed.
  const state = isRecord(comp.status) && isRecord(comp.status.type) ? comp.status.type.state : null;
  if (typeof state === 'string' && state !== 'pre') return null;

  const id = ev.id != null ? String(ev.id) : '';
  if (!id || seen.has(id)) return null;

  const competitors = comp.competitors;
  const home = findSide(competitors, 'home');
  const away = findSide(competitors, 'away');
  if (!home || !away) return null;

  const odds: MappedOdds = mapOdds(comp);
  if (!odds.home && !odds.away && !odds.over_under) return null;

  const venue = isRecord(comp.venue) ? comp.venue : {};
  return {
    row: {
      event_id: id,
      competition_id: comp.id != null ? String(comp.id) : null,
      sport: league.sport,
      league: leagueName,
      league_path: league.path,
      home_team: teamName(home),
      away_team: teamName(away),
      home_logo: teamLogo(home),
      away_logo: teamLogo(away),
      kickoff: typeof ev.date === 'string' ? ev.date : null,
      venue: typeof venue.fullName === 'string' ? venue.fullName : null,
      home_form: teamForm(home),
      away_form: teamForm(away),
      home_record: teamRecord(home),
      away_record: teamRecord(away),
      odds,
    },
  };
}

async function aggregate(resolved: ResolvedRequest): Promise<EspnOddsPayload> {
  const { leagues, perLeague, days, limit } = resolved;
  const matches: Array<Omit<EspnOddsRow, 'is_premium'>> = [];
  const seen = new Set<string>();
  const counts: Record<string, number> = {};
  const served = new Set<string>();
  const warnings = [...resolved.warnings];
  const warnedPaths = new Set<string>();

  const warn = (message: string) => {
    if (warnings.length < MAX_WARNINGS) warnings.push(message);
  };

  for (let offset = 0; offset < days; offset += 1) {
    const pendingBoards = leagues.filter((lg) => !perLeague || (counts[lg.path] || 0) < perLeague);
    if (!pendingBoards.length) break;

    for (let i = 0; i < pendingBoards.length; i += BATCH_SIZE) {
      const batch = pendingBoards.slice(i, i + BATCH_SIZE);
      const results = await Promise.allSettled(batch.map((lg) => fetchBoard(lg, offset)));

      for (const result of results) {
        if (result.status !== 'fulfilled') {
          warn('a scoreboard request failed unexpectedly');
          continue;
        }
        const { league, events, leagueName, failed } = result.value;
        if (failed) {
          if (!warnedPaths.has(league.path)) {
            warnedPaths.add(league.path);
            warn(`${league.path}: ESPN scoreboard ${failed}`);
          }
          continue;
        }

        for (const ev of events) {
          if (perLeague && (counts[league.path] || 0) >= perLeague) break;
          const collected = collectRow(league, leagueName, ev, seen);
          if (!collected) continue;
          counts[league.path] = (counts[league.path] || 0) + 1;
          seen.add(collected.row.event_id);
          served.add(league.path);
          matches.push(collected.row);
        }
      }
    }
  }

  matches.sort((a, b) => new Date(a.kickoff || 0).getTime() - new Date(b.kickoff || 0).getTime());

  const list: EspnOddsRow[] = matches
    .slice(0, limit)
    .map((m, index) => ({ ...m, is_premium: index >= FREE_MATCHES }));

  return {
    success: list.length > 0,
    bookmaker: 'ESPN',
    provider: 'espn',
    oddsType: 'prematch',
    leagues: [...served].sort(),
    requestedLeagues: leagues.map((lg) => lg.path),
    matches: list,
    warnings,
    fetchedAt: new Date().toISOString(),
  };
}

export default async function oddsApi(req: RequestLike, res: ResponseLike) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.setHeader('Allow', 'GET, POST').status(405).json({ error: 'Method not allowed' });
  }

  const body = isRecord(req.body) ? req.body : {};
  const params: Record<string, unknown> = {
    sports: body.sports ?? req.query?.sports,
    sport: body.sport ?? req.query?.sport,
    leagues: body.leagues ?? req.query?.leagues,
    perLeague: body.perLeague ?? req.query?.perLeague,
    days: body.days ?? req.query?.days,
    limit: body.limit ?? req.query?.limit,
  };
  const resolved = resolveRequest(params);
  if ('error' in resolved) {
    return res.setHeader('Cache-Control', 'no-store').status(400).json({ error: resolved.error });
  }

  try {
    const cached = readCache(resolved.cacheKey);
    if (cached) {
      return res
        .setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=30')
        .status(200)
        .json(cached);
    }

    let task = pending.get(resolved.cacheKey);
    if (!task) {
      task = aggregate(resolved).finally(() => pending.delete(resolved.cacheKey));
      pending.set(resolved.cacheKey, task);
    }
    const bodyPayload = await task;
    writeCache(resolved.cacheKey, bodyPayload);
    return res
      .setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=30')
      .status(200)
      .json(bodyPayload);
  } catch {
    return res
      .setHeader('Cache-Control', 'no-store')
      .status(500)
      .json({
        success: false,
        bookmaker: 'ESPN',
        provider: 'espn',
        oddsType: 'prematch',
        leagues: [],
        requestedLeagues: resolved.leagues.map((lg) => lg.path),
        matches: [],
        warnings: [],
        fetchedAt: new Date().toISOString(),
        error: 'Odds aggregation failed',
      } satisfies EspnOddsPayload);
  }
}
