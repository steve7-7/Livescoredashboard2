import {
  combineEspnVideoFeeds,
  ESPN_CLIP_LIMIT,
  ESPN_NEWS_LIMIT,
  ESPN_VIDEO_BASE,
  ESPN_VIDEO_LEAGUES,
  parseEspnVideoFeed,
  type EspnVideoHighlight,
  type LatestHighlightsPayload,
} from '../../src/app/services/espnVideoFeed.js';

// Vercel serves this file as GET /api/highlights/latest. Vite's development
// middleware calls the same handler, so clients only ever use a relative URL.
interface RequestLike { method?: string }
interface ResponseLike {
  status(code: number): ResponseLike;
  setHeader(name: string, value: string): ResponseLike;
  json(payload: LatestHighlightsPayload): unknown;
}

const TTL_MS = 5 * 60_000;
const MAX_STALE_MS = 60 * 60_000;
let cache: { highlights: EspnVideoHighlight[]; fetchedAt: string; ts: number } | null = null;
let pending: Promise<LatestHighlightsPayload> | null = null;

async function getLatest(): Promise<LatestHighlightsPayload> {
  if (cache && Date.now() - cache.ts < TTL_MS) {
    return { success: true, highlights: cache.highlights, source: 'espn', fetchedAt: cache.fetchedAt };
  }
  if (pending) return pending;

  pending = (async () => {
    try {
      const results = await Promise.allSettled(ESPN_VIDEO_LEAGUES.map(async ({ slug, label }) => {
        const res = await fetch(`${ESPN_VIDEO_BASE}/${slug}/news?limit=${ESPN_NEWS_LIMIT}`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(6_000),
        });
        if (!res.ok) throw new Error(`ESPN feed error (${res.status})`);
        return parseEspnVideoFeed(await res.json(), slug, label);
      }));
      const feeds = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
      if (!feeds.length) throw new Error('ESPN video feeds are unavailable');
      const highlights = combineEspnVideoFeeds(feeds, ESPN_CLIP_LIMIT);
      const fetchedAt = new Date().toISOString();
      cache = { highlights, fetchedAt, ts: Date.now() };
      return { success: true, highlights, source: 'espn', fetchedAt };
    } catch {
      if (cache && Date.now() - cache.ts < MAX_STALE_MS) {
        return { success: true, highlights: cache.highlights, source: 'cached', fetchedAt: cache.fetchedAt };
      }
      throw new Error('Highlights are temporarily unavailable');
    } finally {
      pending = null;
    }
  })();
  return pending;
}

export default async function latestHighlights(req: RequestLike, res: ResponseLike) {
  if (req.method !== 'GET') {
    return res.setHeader('Allow', 'GET').status(405).json({
      success: false, highlights: [], source: 'unavailable', error: 'Method not allowed',
    });
  }
  try {
    const payload = await getLatest();
    res.setHeader('Cache-Control', payload.source === 'cached'
      ? 'public, s-maxage=60' : 'public, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).json(payload);
  } catch {
    return res.setHeader('Cache-Control', 'no-store').status(503).json({
      success: false, highlights: [], source: 'unavailable',
      error: 'Highlights are temporarily unavailable. Try again later.',
    });
  }
}
