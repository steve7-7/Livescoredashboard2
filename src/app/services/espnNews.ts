// ESPN public site-API news client.
//
// Uses the keyless, CORS-open endpoint `site.api.espn.com/apis/site/v2/sports/soccer/{slug}/news`
// which the user's vanilla-JS snippet was already calling. We fan out across several league
// slugs, dedupe by ESPN's numeric article id, sort newest first, and normalize into the app's
// NewsArticle shape.

import { NewsArticle, Sport } from '@/app/data/sportsData';
import { normalizeNewsArticle, ApiNewsItem } from '@/app/services/normalizers';

export interface EspnNewsLeague {
  /** Full sport path + slug used in the ESPN URL, e.g. "soccer/eng.1". */
  path: string;
  /** Slug within the sport, e.g. "eng.1". */
  slug: string;
  /** Stable code used for the filter chips, e.g. "EPL". */
  code: string;
  /** Human-friendly label, e.g. "Premier League". */
  label: string;
}

/** Leagues we poll for football news. Mirrors the league set the UI offers. */
export const ESPN_NEWS_LEAGUES: EspnNewsLeague[] = [
  { path: 'soccer/eng.1', slug: 'eng.1', code: 'EPL', label: 'Premier League' },
  { path: 'soccer/esp.1', slug: 'esp.1', code: 'LaLiga', label: 'La Liga' },
  { path: 'soccer/ger.1', slug: 'ger.1', code: 'Bundesliga', label: 'Bundesliga' },
  { path: 'soccer/ita.1', slug: 'ita.1', code: 'SerieA', label: 'Serie A' },
  { path: 'soccer/fra.1', slug: 'fra.1', code: 'Ligue1', label: 'Ligue 1' },
  { path: 'soccer/uefa.champions', slug: 'uefa.champions', code: 'UCL', label: 'Champions League' },
];

/**
 * News leagues per sport, backing the per-sport news sections. Soccer keeps
 * the six-league set above; the US leagues answer a single top-flight feed
 * each; tennis covers both tours (verified live: `tennis/atp/news` and
 * `tennis/wta/news`). A sport with no entry here never hits the network —
 * its section renders the seeded demo articles instead.
 */
export const ESPN_NEWS_LEAGUES_BY_SPORT: Record<Exclude<Sport, 'all'>, EspnNewsLeague[]> = {
  soccer: ESPN_NEWS_LEAGUES,
  basketball: [{ path: 'basketball/nba', slug: 'nba', code: 'NBA', label: 'NBA' }],
  football: [{ path: 'football/nfl', slug: 'nfl', code: 'NFL', label: 'NFL' }],
  baseball: [{ path: 'baseball/mlb', slug: 'mlb', code: 'MLB', label: 'MLB' }],
  hockey: [{ path: 'hockey/nhl', slug: 'nhl', code: 'NHL', label: 'NHL' }],
  tennis: [
    { path: 'tennis/atp', slug: 'atp', code: 'ATP', label: 'ATP' },
    { path: 'tennis/wta', slug: 'wta', code: 'WTA', label: 'WTA' },
  ],
};

const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports';
const PER_LEAGUE_LIMIT = 10;
const TOTAL_LIMIT = 24;

interface EspnArticle {
  id?: number | string;
  headline?: string;
  description?: string;
  published?: string;
  lastModified?: string;
  images?: Array<{ url?: string }>;
  categories?: Array<{
    type?: string;
    description?: string;
    league?: { description?: string; abbreviation?: string };
  }>;
  links?: {
    web?: { href?: string; self?: { href?: string } };
  };
  type?: string;
  [key: string]: unknown;
}

interface EspnResponse {
  articles?: EspnArticle[];
}

function espnImage(a: EspnArticle): string | undefined {
  const first = a.images && a.images[0];
  return first?.url;
}

function espnUrl(a: EspnArticle): string | undefined {
  return a.links?.web?.href ?? a.links?.web?.self?.href;
}

function espnLeagueLabel(a: EspnArticle): string | undefined {
  const leagueCat = a.categories?.find((c) => c.type === 'league' && c.league?.description);
  return leagueCat?.league?.description ?? leagueCat?.description;
}

/** Estimate read time from excerpt length — ESPN doesn't provide one. */
function estimateReadTime(text: string): string {
  const words = text.trim().split(/\s+/).length || 200;
  const minutes = Math.max(1, Math.round(words / 220));
  return `${minutes} min read`;
}

/** Fetch news for a single ESPN league, resilient to individual failures. */
async function fetchLeague(league: EspnNewsLeague): Promise<NewsArticle[]> {
  const url = `${ESPN_BASE}/${league.path}/news?limit=${PER_LEAGUE_LIMIT}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'omit',
  });
  if (!res.ok) return [];
  const data = (await res.json()) as EspnResponse;
  const raw = data.articles ?? [];

  return raw
    .map((a, idx) => {
      const headline = a.headline?.trim();
      if (!headline) return null;
      const excerpt = a.description?.trim() || headline;
      const publishedAt = a.published ?? a.lastModified;

      // Build a partial that lets normalizeNewsArticle do the heavy lifting for
      // title/excerpt/time/author/category/image, then we layer ESPN-specific
      // extras (url, leagueCode, league, publishedAt) on top.
      const partial: ApiNewsItem = {
        id: a.id,
        headline,
        description: excerpt,
        published: publishedAt,
        image: espnImage(a),
        // ESPN doesn't surface a byline consistently; attribute to "ESPN" rather
        // than impersonating a reporter.
        author: 'ESPN',
        // Prefer the league label we already know (saves walking categories),
        // but fall back to whatever the article's category metadata says.
        category: league.label ?? espnLeagueLabel(a) ?? 'Football',
        source: 'ESPN',
      };

      const normalized = normalizeNewsArticle(partial, idx);
      const article: NewsArticle | null = normalized
        ? {
            ...normalized,
            // Stable id keyed off ESPN's real id so dedup works across leagues.
            id: typeof a.id === 'number' ? a.id : (a.id ? Number(a.id) : normalized.id),
            url: espnUrl(a),
            leagueCode: league.code,
            league: league.label,
            publishedAt,
            readTime: estimateReadTime(excerpt),
          }
        : null;

      return article;
    })
    .filter((n): n is NewsArticle => n !== null);
}

export interface FetchEspnNewsResult {
  articles: NewsArticle[];
  /** How many leagues were fetched successfully. */
  leaguesServed: number;
}

/**
 * Pull news from the given ESPN leagues concurrently, flatten, dedupe by id,
 * sort newest-first, and cap to TOTAL_LIMIT. Defaults to the soccer set; pass
 * `ESPN_NEWS_LEAGUES_BY_SPORT[sport]` for a single sport's headlines. Never
 * throws — returns the articles we managed to get (possibly an empty array,
 * signalling "use fallback").
 */
export async function fetchEspnNews(
  signal?: AbortSignal,
  leagues: EspnNewsLeague[] = ESPN_NEWS_LEAGUES,
): Promise<FetchEspnNewsResult> {
  let leaguesServed = 0;

  const results = await Promise.all(
    leagues.map(async (league) => {
      if (signal?.aborted) return [];
      try {
        const items = await fetchLeague(league);
        if (items.length > 0) leaguesServed += 1;
        return items;
      } catch {
        return [];
      }
    })
  );

  const flat = results.flat();

  // Deduplicate — the same story (e.g. a UCL blockbuster) can appear in >1 league feed.
  const seen = new Set<number | string>();
  const unique: NewsArticle[] = [];
  for (const item of flat) {
    const key = item.id;
    if (key == null || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }

  unique.sort(
    (a, b) =>
      new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime()
  );

  return { articles: unique.slice(0, TOTAL_LIMIT), leaguesServed };
}
