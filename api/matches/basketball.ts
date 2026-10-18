// Vercel serves this file as GET /api/matches/basketball. Vite's development
// middleware calls the same handler, so clients only ever use a relative URL.
//
// Basketball score pages (NBA, WNBA, college) used to fetch ESPN's public
// scoreboard directly from the browser. This server-side proxy moves that
// fetch behind the server so the browser never calls ESPN directly.
//
// The handler is intentionally self-contained (no `@/` imports) so Vite can
// bundle it at config-load time. It returns raw ESPN scoreboard payloads;
// the browser client normalizes them into LiveMatch rows via the shared
// `espnEventToLiveMatches` converter.

// ── Basketball leagues (the scoreboards this proxy fetches) ──────────────
//
// Every ESPN basketball slug verified live against site.api.espn.com.
// Per-league fetches tolerate failure: a dormant/off-season board simply
// returns empty events, so the page degrades gracefully. Grouped by region
// so the rendered chips can cluster them.
const BASKETBALL_LEAGUES = [
  // ── USA / Canada: pro & women ──────────────────────────────────────────
  { slug: 'basketball/nba', label: 'NBA' },
  { slug: 'basketball/wnba', label: 'WNBA' },
  { slug: 'basketball/nba-development', label: 'NBA G League' },

  // ── USA: Summer Leagues (off-season; light up July/Aug) ────────────────
  { slug: 'basketball/nba-summer-las-vegas', label: 'NBA Summer League (Las Vegas)' },
  { slug: 'basketball/nba-summer-california', label: 'NBA California Classic' },
  { slug: 'basketball/nba-summer-sacramento', label: 'NBA California Classic (Sacramento)' },
  { slug: 'basketball/nba-summer-utah', label: 'NBA Salt Lake City Summer League' },
  { slug: 'basketball/nba-summer-orlando', label: 'NBA Orlando Summer League' },
  { slug: 'basketball/nba-summer-golden-state', label: 'NBA California Classic (Golden State)' },

  // ── USA: College ───────────────────────────────────────────────────────
  { slug: 'basketball/mens-college-basketball', label: "NCAA Men's Basketball" },
  { slug: 'basketball/womens-college-basketball', label: "NCAA Women's Basketball" },

  // ── Oceania ────────────────────────────────────────────────────────────
  { slug: 'basketball/nbl', label: 'NBL (Australia/New Zealand)' },

  // ── International / National team ──────────────────────────────────────
  { slug: 'basketball/fiba', label: 'FIBA World Cup' },
  { slug: 'basketball/mens-olympics-basketball', label: "Men's Olympic Basketball" },
  { slug: 'basketball/womens-olympics-basketball', label: "Women's Olympic Basketball" },
] as const;

const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports';
const FETCH_TIMEOUT_MS = 10_000;

interface LeaguePayload {
  slug: string;
  label: string;
  events: unknown[];
  leagueName: string;
  leagueLogo?: string;
}

export interface BasketballMatchesPayload {
  success: boolean;
  leagues: LeaguePayload[];
  source: 'espn' | 'cached' | 'unavailable';
  fetchedAt?: string;
  error?: string;
}

interface RequestLike { method?: string }
interface ResponseLike {
  status(code: number): ResponseLike;
  setHeader(name: string, value: string): ResponseLike;
  json(payload: BasketballMatchesPayload): unknown;
}

const TTL_MS = 60_000;
const MAX_STALE_MS = 5 * 60_000;

let cache: { leagues: LeaguePayload[]; fetchedAt: string; ts: number } | null = null;
let pending: Promise<BasketballMatchesPayload> | null = null;

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function asText(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

async function fetchLeagueRaw(
  league: (typeof BASKETBALL_LEAGUES)[number],
): Promise<LeaguePayload | null> {
  try {
    const res = await fetch(`${ESPN_BASE}/${league.slug}/scoreboard`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (!isRecord(data)) return null;

    const leaguesMeta = asArray(data.leagues).filter(isRecord);
    const meta = leaguesMeta[0];
    const leagueName = (meta && asText(meta.name)) || league.label;
    const leagueLogos = asArray(meta?.logos) as Array<Record<string, unknown>>;
    const firstLogo = leagueLogos[0];
    const leagueLogo =
      firstLogo && typeof firstLogo.href === 'string' ? firstLogo.href : undefined;

    return {
      slug: league.slug,
      label: league.label,
      events: asArray(data.events),
      leagueName,
      leagueLogo,
    };
  } catch {
    return null;
  }
}

async function getBasketballMatches(): Promise<BasketballMatchesPayload> {
  if (cache && Date.now() - cache.ts < TTL_MS) {
    return { success: true, leagues: cache.leagues, source: 'espn', fetchedAt: cache.fetchedAt };
  }
  if (pending) return pending;

  pending = (async () => {
    try {
      const results = await Promise.allSettled(BASKETBALL_LEAGUES.map(fetchLeagueRaw));
      const leagues = results
        .flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []))
        .filter((l): l is LeaguePayload => l !== null);

      if (!leagues.length) throw new Error('All basketball scoreboards are unavailable');

      const fetchedAt = new Date().toISOString();
      cache = { leagues, fetchedAt, ts: Date.now() };
      return { success: true, leagues, source: 'espn', fetchedAt };
    } catch {
      if (cache && Date.now() - cache.ts < MAX_STALE_MS) {
        return { success: true, leagues: cache.leagues, source: 'cached', fetchedAt: cache.fetchedAt };
      }
      throw new Error('Basketball scores are temporarily unavailable');
    } finally {
      pending = null;
    }
  })();
  return pending;
}

export default async function basketballMatches(req: RequestLike, res: ResponseLike) {
  if (req.method !== 'GET') {
    return res.setHeader('Allow', 'GET').status(405).json({
      success: false,
      leagues: [],
      source: 'unavailable',
      error: 'Method not allowed',
    });
  }
  try {
    const payload = await getBasketballMatches();
    res.setHeader('Cache-Control', payload.source === 'cached'
      ? 'public, s-maxage=60' : 'public, s-maxage=30, stale-while-revalidate=120');
    return res.status(200).json(payload);
  } catch {
    return res.setHeader('Cache-Control', 'no-store').status(503).json({
      success: false,
      leagues: [],
      source: 'unavailable',
      error: 'Basketball scores are temporarily unavailable. Try again shortly.',
    });
  }
}


