import {
  parseTrendingScoreboard,
  selectTrendingMatches,
  TRENDING_LEAGUES,
  type TrendingMatch,
  type TrendingPayload,
  type TrendingSelection,
} from '../../src/app/services/trendingMatchFeed';

// Server-selected, provider-backed matches. No popularity/viewer metrics are
// claimed: "trending" is an editorial ranking of live, close and imminent games.
interface RequestLike { method?: string }
interface ResponseLike {
  status(code: number): ResponseLike;
  setHeader(name: string, value: string): ResponseLike;
  json(payload: TrendingPayload): unknown;
}

const TTL_MS = 30_000;
const MAX_STALE_MS = 5 * 60_000;
const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports';
let cache: { matches: TrendingMatch[]; selection: TrendingSelection; fetchedAt: string; ts: number } | null = null;
let pending: Promise<TrendingPayload> | null = null;

async function getTrending(): Promise<TrendingPayload> {
  if (cache && Date.now() - cache.ts < TTL_MS) {
    return { success: true, matches: cache.matches, selection: cache.selection, source: 'espn', fetchedAt: cache.fetchedAt };
  }
  if (pending) return pending;

  pending = (async () => {
    try {
      const results = await Promise.allSettled(TRENDING_LEAGUES.map(async (league) => {
        const res = await fetch(`${ESPN_BASE}/${league.slug}/scoreboard`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(6_000),
        });
        if (!res.ok) throw new Error(`ESPN scoreboard unavailable (${res.status})`);
        return parseTrendingScoreboard(await res.json(), league);
      }));
      const feeds = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
      if (!feeds.length) throw new Error('All scoreboards are unavailable');
      const { matches, selection } = selectTrendingMatches(feeds);
      const fetchedAt = new Date().toISOString();
      cache = { matches, selection, fetchedAt, ts: Date.now() };
      return { success: true, matches, selection, source: 'espn', fetchedAt };
    } catch {
      if (cache && Date.now() - cache.ts < MAX_STALE_MS) {
        return {
          success: true, matches: cache.matches, selection: cache.selection,
          source: 'cached', fetchedAt: cache.fetchedAt,
        };
      }
      throw new Error('Match feed unavailable');
    } finally {
      pending = null;
    }
  })();
  return pending;
}

export default async function trendingMatches(req: RequestLike, res: ResponseLike) {
  if (req.method !== 'GET') {
    return res.setHeader('Allow', 'GET').status(405).json({
      success: false, matches: [], selection: 'empty', source: 'unavailable', error: 'Method not allowed',
    });
  }
  try {
    const payload = await getTrending();
    // A CDN must not keep a stale score after our five-minute safety limit.
    res.setHeader('Cache-Control', payload.source === 'cached'
      ? 'no-store' : 'public, s-maxage=30');
    return res.status(200).json(payload);
  } catch {
    return res.setHeader('Cache-Control', 'no-store').status(503).json({
      success: false, matches: [], selection: 'empty', source: 'unavailable',
      error: 'The match feed is temporarily unavailable. Try again shortly.',
    });
  }
}
