// Browser-side ESPN clip client. The homepage obtains its listing from
// /api/highlights/latest; the full highlights page can still read ESPN's
// public feeds directly. Parsing and ordering are shared with the API.

import { parseEspnVideoEntries, type HighlightVideo } from './matchHighlights';
import { espnApiUrl } from './espnProxy';
import {
  combineEspnVideoFeeds,
  ESPN_CLIP_LIMIT,
  ESPN_NEWS_LIMIT,
  ESPN_VIDEO_LEAGUES,
  isEspnClipApiUrl,
  parseEspnVideoFeed,
  type EspnVideoHighlight,
} from './espnVideoFeed';

export { ESPN_VIDEO_LEAGUES } from './espnVideoFeed';
export type { EspnVideoHighlight } from './espnVideoFeed';

const TTL_MS = 5 * 60_000;
let latestCache: { data: EspnVideoHighlight[]; ts: number } | null = null;
const clipCache = new Map<string, { data: HighlightVideo[]; ts: number }>();
const pendingClips = new Map<string, Promise<HighlightVideo[]>>();

async function fetchLeague(slug: string, label: string): Promise<EspnVideoHighlight[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(
      espnApiUrl(`site/v2/sports/soccer/${slug}/news`, { limit: ESPN_NEWS_LIMIT }),
      {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      signal: controller.signal,
    });
    if (!res.ok) return [];
    return parseEspnVideoFeed(await res.json(), slug, label);
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchEspnVideoHighlights(force = false): Promise<EspnVideoHighlight[]> {
  if (!force && latestCache && Date.now() - latestCache.ts < TTL_MS) return latestCache.data;

  const results = await Promise.allSettled(
    ESPN_VIDEO_LEAGUES.map(({ slug, label }) => fetchLeague(slug, label))
  );
  const feeds = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
  const data = combineEspnVideoFeeds(feeds, ESPN_CLIP_LIMIT);
  latestCache = { data, ts: Date.now() };
  return data;
}

/**
 * Resolve a clip's direct media lazily on hover/play. Cache successful
 * lookups and share in-flight requests so a hover followed by a click does
 * not hit ESPN twice. Never fetch a non-ESPN clip-record URL.
 */
export async function fetchEspnClipVideos(
  clip: { clipApiHref?: string; id: string },
): Promise<HighlightVideo[]> {
  const url = clip.clipApiHref;
  if (!isEspnClipApiUrl(url)) return [];

  const cached = clipCache.get(url);
  if (cached && Date.now() - cached.ts < TTL_MS) return cached.data;
  const pending = pendingClips.get(url);
  if (pending) return pending;

  const request = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6_000);
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const videos = parseEspnVideoEntries(await res.json());
      if (videos.length) clipCache.set(url, { data: videos, ts: Date.now() });
      return videos;
    } catch {
      return [];
    } finally {
      clearTimeout(timeout);
      pendingClips.delete(url);
    }
  })();
  pendingClips.set(url, request);
  return request;
}
