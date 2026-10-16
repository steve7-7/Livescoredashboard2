// Same-origin, strictly-validated proxy for ESPN's public read APIs.
//
// Why this exists: the scoreboard migration (`/api/matches/scoreboard` and
// `/api/matches/basketball`) fixed live scores, but news, standings, teams,
// schedules and match summaries were still fetched straight from
// `site.api.espn.com` *in the browser*. Those are the same class of request —
// third-party origins from a first-party page — so they carried the same CORS
// exposure the scoreboard work removed. Routing them through here leaves no
// ESPN request originating in the browser at all.
//
// Shape: GET /api/espn?path=<tail>[&host=site|web|core][&<allowlisted params>]
//
//   path  the tail after `/apis/`, e.g. `site/v2/sports/basketball/nba/news`
//         (for `host=core` the path is the full core-API tail, e.g.
//          `v2/sports/soccer/leagues/eng.1`)
//   host  `site` (default) → site.api.espn.com
//         `web`            → site.web.api.espn.com (ESPN moved some traffic)
//         `core`           → sports.core.api.espn.com (league metadata,
//                            stat leaders, athlete names and betting data:
//                            event odds, probabilities, predictor, futures,
//                            ATS and odds records — see ESPN_ODDS.md)
//
// Safety: this is an *allowlist* proxy, not an open one. The upstream host is
// a fixed map (never caller-controlled), `path` must match one of a handful of
// literal API shapes, and every additional parameter name and value must match
// its own pattern. A caller therefore cannot reach an arbitrary host, walk the
// path with `..`, or smuggle a query into the upstream URL.
//
// Like the other handlers in this folder it is deliberately self-contained (no
// `@/` imports) because Vite also loads it from its Node config.

// ── Upstream hosts (fixed; callers pick a key, never a URL) ────────────────
// Values are origin + path root: `site`/`web` serve everything under `/apis`,
// while the core API has no such prefix.
const HOSTS = {
  site: 'https://site.api.espn.com/apis',
  web: 'https://site.web.api.espn.com/apis',
  core: 'https://sports.core.api.espn.com',
} as const;
type HostKey = keyof typeof HOSTS;

// ── Path allowlist ─────────────────────────────────────────────────────────
// Sports ESPN serves that this app reads. Kept as a literal alternation so a
// typo can't widen the match.
const SPORTS = 'soccer|basketball|football|baseball|hockey|tennis|golf|mma|racing';
// One league slug segment (e.g. `eng.1`, `mens-college-basketball`).
const LEAGUE = '[a-z0-9][a-z0-9._-]{0,79}';
const TEAM_ID = '\\d{1,15}';
const SEASON = '\\d{4}';
const SEASON_TYPE = '\\d{1,2}';
const EVENT_ID = '\\d{1,15}';
const COMPETITION_ID = '\\d{1,15}';

/**
 * Every upstream shape the app is allowed to read, anchored end to end.
 * Adding a new ESPN endpoint means adding a pattern here — deliberately.
 * Each host only accepts its own list, so a `site`-shaped path can never be
 * replayed against the core origin (or the other way round).
 */
const SITE_API_PATHS: RegExp[] = [
  new RegExp(`^site/v2/sports/(?:${SPORTS})/(?:${LEAGUE})/news$`),
  new RegExp(`^site/v2/sports/(?:${SPORTS})/(?:${LEAGUE})/teams$`),
  new RegExp(`^site/v2/sports/(?:${SPORTS})/(?:${LEAGUE})/teams/${TEAM_ID}/schedule$`),
  // League-agnostic schedule mirror: ESPN serves `{sport}/all/...` on the web host.
  new RegExp(`^site/v2/sports/(?:${SPORTS})/all/teams/${TEAM_ID}/schedule$`),
  new RegExp(`^site/v2/sports/(?:${SPORTS})/(?:${LEAGUE})/summary$`),
  // League scoreboard for one `dates` day — the predictions page resolves
  // its fixtures to ESPN event ids through here (see espnSecondOpinion.ts).
  // Normalized score reads stay on `/api/matches/scoreboard`; this serves
  // only callers that need raw event/competition ids.
  new RegExp(`^site/v2/sports/(?:${SPORTS})/(?:${LEAGUE})/scoreboard$`),
  // Core v2 standings (note: no `site/` prefix upstream — different API root).
  new RegExp(`^v2/sports/(?:${SPORTS})/(?:${LEAGUE})/standings$`),
];

// Core-API reads: league metadata, stat leaders, athlete names and betting
// data. The core origin has no `/apis` root, so these paths start at `v2/`
// directly.
const CORE_API_PATHS: RegExp[] = [
  // League metadata (the shape without `/leagues/` 404s upstream).
  new RegExp(`^v2/sports/(?:${SPORTS})/leagues/${LEAGUE}$`),
  // Season stat leaders, e.g. top scorers.
  new RegExp(`^v2/sports/(?:${SPORTS})/leagues/${LEAGUE}/seasons/${SEASON}/types/${SEASON_TYPE}/leaders$`),
  // Athlete names — ESPN hands out both the season-scoped and the plain shape.
  new RegExp(`^v2/sports/(?:${SPORTS})/leagues/${LEAGUE}/seasons/${SEASON}/types/${SEASON_TYPE}/athletes/${TEAM_ID}$`),
  new RegExp(`^v2/sports/(?:${SPORTS})/athletes/${TEAM_ID}$`),
  // Betting & odds. Path builders live in `shared/espnOdds.ts` so callers can
  // never smuggle a traversal into these URLs (see ESPN_ODDS.md).
  new RegExp(`^v2/sports/(?:${SPORTS})/leagues/${LEAGUE}/events/${EVENT_ID}/competitions/${COMPETITION_ID}/odds$`),
  new RegExp(`^v2/sports/(?:${SPORTS})/leagues/${LEAGUE}/events/${EVENT_ID}/competitions/${COMPETITION_ID}/probabilities$`),
  new RegExp(`^v2/sports/(?:${SPORTS})/leagues/${LEAGUE}/events/${EVENT_ID}/competitions/${COMPETITION_ID}/predictor$`),
  new RegExp(`^v2/sports/(?:${SPORTS})/leagues/${LEAGUE}/seasons/${SEASON}/futures$`),
  new RegExp(`^v2/sports/(?:${SPORTS})/leagues/${LEAGUE}/seasons/${SEASON}/types/${SEASON_TYPE}/teams/${TEAM_ID}/ats$`),
  new RegExp(`^v2/sports/(?:${SPORTS})/leagues/${LEAGUE}/seasons/${SEASON}/types/${SEASON_TYPE}/teams/${TEAM_ID}/odds-records$`),
];

const PATHS_BY_HOST: Record<HostKey, RegExp[]> = {
  site: SITE_API_PATHS,
  web: SITE_API_PATHS,
  core: CORE_API_PATHS,
};

/**
 * Pure allowlist check, exported so the core betting path builders in
 * `shared/espnOdds.ts` can assert their output stays proxy-safe (see
 * `shared/espnOdds.test.ts`). The handler uses it via `resolveUpstream`.
 */
export function isEspnProxyPathAllowed(path: unknown, host: unknown): boolean {
  if (typeof path !== 'string' || path.length === 0 || path.length > MAX_PATH_LENGTH) return false;
  if (typeof host !== 'string' || !Object.prototype.hasOwnProperty.call(PATHS_BY_HOST, host)) return false;
  return PATHS_BY_HOST[host as HostKey].some((pattern) => pattern.test(path));
}

/** Query parameters that may be forwarded upstream, with their value format. */
const PARAM_PATTERNS: Record<string, RegExp> = {
  limit: /^\d{1,3}$/,
  event: /^\d{1,15}$/,
  region: /^[a-z]{2}$/,
  lang: /^[a-z]{2}(?:-[A-Za-z]{2})?$/,
  contentorigin: /^[a-z]{1,20}$/,
  season: /^\d{4}$/,
  seasontype: /^\d{1,2}$/,
  dates: /^\d{8}$/,
};

const MAX_PATH_LENGTH = 160;
const FETCH_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 30_000;
/** Bounded so per-event summary requests can't grow the map without limit. */
const MAX_CACHE_ENTRIES = 250;

interface CacheEntry {
  body: unknown;
  ts: number;
}
const cache = new Map<string, CacheEntry>();

interface RequestLike {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}
interface ResponseLike {
  status(code: number): ResponseLike;
  setHeader(name: string, value: string): ResponseLike;
  json(body: unknown): unknown;
}

function single(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/**
 * Validate the caller's query and return the upstream URL, or a reason it is
 * not allowed. Returning the reason (rather than throwing) keeps the handler's
 * 400 responses self-explanatory in logs and tests.
 */
function resolveUpstream(query: RequestLike['query']): { url: string } | { error: string } {
  const path = single(query?.path);
  if (typeof path !== 'string' || path.length === 0 || path.length > MAX_PATH_LENGTH) {
    return { error: 'Missing or invalid path' };
  }

  const hostKey = single(query?.host) ?? 'site';
  if (!Object.prototype.hasOwnProperty.call(HOSTS, hostKey)) {
    return { error: 'Unsupported ESPN host' };
  }
  if (!isEspnProxyPathAllowed(path, hostKey)) {
    return { error: 'Unsupported ESPN path' };
  }

  const params = new URLSearchParams();
  for (const [name, raw] of Object.entries(query ?? {})) {
    if (name === 'path' || name === 'host') continue;
    if (!Object.prototype.hasOwnProperty.call(PARAM_PATTERNS, name)) {
      return { error: `Unsupported parameter: ${name}` };
    }
    const value = single(raw);
    if (value === undefined || !PARAM_PATTERNS[name].test(value)) {
      return { error: `Invalid value for ${name}` };
    }
    // `limit=0` would ask ESPN for nothing; treat it as the error it is.
    if (name === 'limit' && Number(value) < 1) return { error: 'Invalid value for limit' };
    params.set(name, value);
  }

  const search = params.toString();
  return { url: `${HOSTS[hostKey]}/${path}${search ? `?${search}` : ''}` };
}

function readCache(url: string): unknown | undefined {
  const hit = cache.get(url);
  if (!hit) return undefined;
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    cache.delete(url);
    return undefined;
  }
  return hit.body;
}

function writeCache(url: string, body: unknown): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    // Cheap eviction: drop the oldest inserted key (Map preserves order).
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(url, { body, ts: Date.now() });
}

export default async function espnApi(req: RequestLike, res: ResponseLike) {
  if (req.method !== 'GET') {
    return res.setHeader('Allow', 'GET').status(405).json({ error: 'Method not allowed' });
  }

  const resolved = resolveUpstream(req.query);
  if ('error' in resolved) {
    return res.setHeader('Cache-Control', 'no-store').status(400).json({ error: resolved.error });
  }
  const { url } = resolved;

  const cached = readCache(url);
  if (cached !== undefined) {
    return res
      .setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60')
      .status(200)
      .json(cached);
  }

  try {
    const upstream = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    // 4xx is passed through rather than swallowed: callers distinguish "this
    // league has no such resource" from "the network broke", and the schedule
    // fallback relies on a 404 on host one to try host two. Collapsing it to a
    // 200 would turn a failed mirror into a cached empty answer.
    if (upstream.status >= 400 && upstream.status < 500) {
      return res.setHeader('Cache-Control', 'no-store').status(upstream.status).json({
        error: `ESPN responded ${upstream.status}`,
      });
    }
    if (!upstream.ok) throw new Error('ESPN unavailable');

    const body: unknown = await upstream.json();
    writeCache(url, body);
    return res
      .setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60')
      .status(200)
      .json(body);
  } catch {
    return res.setHeader('Cache-Control', 'no-store').status(503).json({
      error: 'ESPN is temporarily unavailable. Try again shortly.',
    });
  }
}
