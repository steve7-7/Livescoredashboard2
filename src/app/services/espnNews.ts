// ESPN public site-API news client.
//
// Uses the keyless, CORS-open endpoint `site.api.espn.com/apis/site/v2/sports/soccer/{slug}/news`
// which the user's vanilla-JS snippet was already calling. We fan out across several league
// slugs, dedupe by ESPN's numeric article id, sort newest first, and normalize into the app's
// NewsArticle shape.

import { NewsArticle, NewsTeamTag, Sport } from '@/app/data/sportsData';
import { normalizeNewsArticle, ApiNewsItem } from '@/app/services/normalizers';
import { espnApiUrl } from '@/app/services/espnProxy';

export interface EspnNewsLeague {
  /** Full sport path + slug used in the ESPN URL, e.g. "soccer/eng.1". */
  path: string;
  /** Slug within the sport, e.g. "eng.1". */
  slug: string;
  /** Stable code used for the filter chips, e.g. "EPL". */
  code: string;
  /** Human-friendly label, e.g. "Premier League". */
  label: string;
  /**
   * News sport-group key this feed belongs to ("soccer", "mma", …), used by
   * the sports-news page's sport filter. ESPN_NEWS_ALL_FEEDS injects it; the
   * per-sport sections don't need it.
   */
  sport?: string;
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
 * (hockey three: NHL + both NCAA boards), tennis both tours, golf its two
 * tours, MMA and F1 their single boards — and all of it is verified live
 * against `site.api.espn.com`. A sport with no entry here never hits the
 * network — its section renders the seeded demo articles instead.
 */
export const ESPN_NEWS_LEAGUES_BY_SPORT: Record<Exclude<Sport, 'all'>, EspnNewsLeague[]> = {
  soccer: ESPN_NEWS_LEAGUES,
  // Basketball coverage spans three competitions the app also lists matches
  // for. NBA feed first (it is the busiest), then WNBA — whose season runs
  // when the NBA is dark — and the men's college board.
  basketball: [
    { path: 'basketball/nba', slug: 'nba', code: 'NBA', label: 'NBA' },
    { path: 'basketball/wnba', slug: 'wnba', code: 'WNBA', label: 'WNBA' },
    {
      path: 'basketball/mens-college-basketball',
      slug: 'mens-college-basketball',
      code: 'NCAAM',
      label: "Men's College Basketball",
    },
  ],
  football: [{ path: 'football/nfl', slug: 'nfl', code: 'NFL', label: 'NFL' }],
  baseball: [{ path: 'baseball/mlb', slug: 'mlb', code: 'MLB', label: 'MLB' }],
  hockey: [
    { path: 'hockey/nhl', slug: 'nhl', code: 'NHL', label: 'NHL' },
    // ESPN's college hockey news (both boards probed live 2026-09-24). The
    // feeds mix some cross-league stories; the parser keeps them labelled by
    // their feed so the news page can still split NHL from the college slates.
    { path: 'hockey/mens-college-hockey', slug: 'mens-college-hockey', code: 'NCAAH', label: "NCAA Men's Hockey" },
    { path: 'hockey/womens-college-hockey', slug: 'womens-college-hockey', code: 'CWHOC', label: "NCAA Women's Hockey" },
  ],
  tennis: [
    { path: 'tennis/atp', slug: 'atp', code: 'ATP', label: 'ATP' },
    { path: 'tennis/wta', slug: 'wta', code: 'WTA', label: 'WTA' },
  ],
  // The three news-only boards became full app sports (probed live
  // 2026-09-24); the /sports-news chooser chips below read these same
  // arrays, so chip and sport page can never disagree.
  golf: [
    { path: 'golf/pga', slug: 'pga', code: 'PGA', label: 'PGA Tour' },
    { path: 'golf/lpga', slug: 'lpga', code: 'LPGA', label: 'LPGA Tour' },
  ],
  mma: [{ path: 'mma/ufc', slug: 'ufc', code: 'UFC', label: 'UFC' }],
  motorsport: [{ path: 'racing/f1', slug: 'f1', code: 'F1', label: 'Formula 1' }],
};

/**
 * Sport-level grouping behind the `/sports-news` chooser: each group is one
 * selectable chip backed by its own ESPN feeds. Every chip is the exact feed
 * set powering that sport's own page (all nine app sports are in
 * ESPN_NEWS_LEAGUES_BY_SPORT now), so a chip and the page can never disagree
 * about what "NBA news" — or "UFC news" — means.
 */
export interface EspnNewsSportGroup {
  /** Filter key, e.g. "mma". */
  key: string;
  /** Chip label, e.g. "MMA". */
  label: string;
  /** ESPN news feeds polled for this group. */
  leagues: EspnNewsLeague[];
}

export const ESPN_NEWS_SPORT_GROUPS: EspnNewsSportGroup[] = [
  { key: 'soccer', label: 'Soccer', leagues: ESPN_NEWS_LEAGUES_BY_SPORT.soccer },
  { key: 'basketball', label: 'Basketball', leagues: ESPN_NEWS_LEAGUES_BY_SPORT.basketball },
  { key: 'football', label: 'NFL', leagues: ESPN_NEWS_LEAGUES_BY_SPORT.football },
  { key: 'baseball', label: 'MLB', leagues: ESPN_NEWS_LEAGUES_BY_SPORT.baseball },
  { key: 'hockey', label: 'NHL', leagues: ESPN_NEWS_LEAGUES_BY_SPORT.hockey },
  { key: 'tennis', label: 'Tennis', leagues: ESPN_NEWS_LEAGUES_BY_SPORT.tennis },
  { key: 'golf', label: 'Golf', leagues: ESPN_NEWS_LEAGUES_BY_SPORT.golf },
  { key: 'mma', label: 'MMA', leagues: ESPN_NEWS_LEAGUES_BY_SPORT.mma },
  { key: 'motorsport', label: 'F1', leagues: ESPN_NEWS_LEAGUES_BY_SPORT.motorsport },
];

/** Every group feed, each tagged with its group key — what the news page polls. */
export const ESPN_NEWS_ALL_FEEDS: EspnNewsLeague[] = ESPN_NEWS_SPORT_GROUPS.flatMap((g) =>
  g.leagues.map((l) => ({ ...l, sport: l.sport ?? g.key })),
);

/**
 * Seed (demo) articles only carry a free-text category — map the ones the
 * demo slate uses to group keys so sport chips filter them too.
 */
const CATEGORY_SPORT_KEYS: Record<string, string> = {
  nfl: 'football',
  nba: 'basketball',
  wnba: 'basketball',
  ncaam: 'basketball',
  'college basketball': 'basketball',
  soccer: 'soccer',
  epl: 'soccer',
  mlb: 'baseball',
  nhl: 'hockey',
  tennis: 'tennis',
  atp: 'tennis',
  wta: 'tennis',
  golf: 'golf',
  pga: 'golf',
  lpga: 'golf',
  mma: 'mma',
  ufc: 'mma',
  f1: 'motorsport',
  'formula 1': 'motorsport',
  'formula one': 'motorsport',
  motorsport: 'motorsport',
};

/** Which sport group does a headline belong to? Null = unknown. */
export function articleSportKey(article: NewsArticle): string | null {
  if (article.sport) return article.sport;
  const key = (article.category || '').toLowerCase().trim();
  return CATEGORY_SPORT_KEYS[key] ?? null;
}

// ESPN API tail (host lives in api/espn.ts) — reads go through the
// same-origin proxy so no ESPN request originates in the browser.
const ESPN_PATH_PREFIX = 'site/v2/sports';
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
    teamId?: number | string;
    team?: { id?: number | string; description?: string };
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

/**
 * Teams tagged on the story ("categories" entries with type "team"). These
 * power team-news pages (/team/arsenal) and the club chips on the news hub —
 * an article about Arsenal at Man City carries both tags, so both club feeds
 * surface it. Never throws; untagged stories simply get an empty list.
 */
export function espnTeamTags(a: EspnArticle): NewsTeamTag[] {
  const out: NewsTeamTag[] = [];
  for (const c of a.categories ?? []) {
    if (c.type !== 'team') continue;
    const id = c.team?.id ?? c.teamId;
    const name = c.description ?? c.team?.description;
    if (id == null || !name) continue;
    out.push({ id: String(id), name });
  }
  return out;
}

/** Estimate read time from excerpt length — ESPN doesn't provide one. */
function estimateReadTime(text: string): string {
  const words = text.trim().split(/\s+/).length || 200;
  const minutes = Math.max(1, Math.round(words / 220));
  return `${minutes} min read`;
}

/** Fetch news for a single ESPN league, resilient to individual failures. */
async function fetchLeague(league: EspnNewsLeague): Promise<NewsArticle[]> {
  const url = espnApiUrl(`${ESPN_PATH_PREFIX}/${league.path}/news`, {
    limit: PER_LEAGUE_LIMIT,
  });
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
            // Sport group for the news page's chooser — present only when
            // the feed was resolved through ESPN_NEWS_ALL_FEEDS.
            sport: league.sport,
            publishedAt,
            readTime: estimateReadTime(excerpt),
            teamTags: espnTeamTags(a),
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

export interface FetchEspnNewsOptions {
  /** Cap on the merged list; defaults to TOTAL_LIMIT. */
  limit?: number;
  /**
   * Round-robin the feeds before trimming, so one prolific league can never
   * monopolise the list. Matters when polling the multi-sport set: a chip
   * whose stories all lost the recency race would render empty.
   */
  spread?: boolean;
}

/**
 * Pull news from the given ESPN leagues concurrently, flatten, dedupe by id,
 * sort newest-first, and cap at `limit`. Defaults to the soccer set; pass
 * `ESPN_NEWS_LEAGUES_BY_SPORT[sport]` for a single sport's headlines, or
 * `ESPN_NEWS_ALL_FEEDS` with `{ spread: true }` for the whole news page.
 * Never throws — returns the articles we managed to get (possibly an empty
 * array, signalling "use fallback").
 */
export async function fetchEspnNews(
  signal?: AbortSignal,
  leagues: EspnNewsLeague[] = ESPN_NEWS_LEAGUES,
  opts?: FetchEspnNewsOptions,
): Promise<FetchEspnNewsResult> {
  const limit = opts?.limit ?? TOTAL_LIMIT;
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

  // Each feed's items arrive newest-first, so a rank-by-rank pass hands
  // every league its share of the list before the recency sort reranks it.
  let pool: NewsArticle[];
  if (opts?.spread) {
    const perLeague = Math.max(1, Math.ceil(limit / Math.max(1, results.length)));
    pool = [];
    for (let rank = 0; rank < perLeague; rank++) {
      for (const list of results) {
        const item = list[rank];
        if (item) pool.push(item);
      }
    }
  } else {
    pool = results.flat();
  }

  // Deduplicate — the same story (e.g. a UCL blockbuster) can appear in >1 league feed.
  const seen = new Set<number | string>();
  const unique: NewsArticle[] = [];
  for (const item of pool) {
    const key = item.id;
    if (key == null || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }

  unique.sort(
    (a, b) =>
      new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime()
  );

  return { articles: unique.slice(0, limit), leaguesServed };
}
