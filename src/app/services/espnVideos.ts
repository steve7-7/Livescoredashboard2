// ESPN video-news client.
//
// ESPN's public `/apis/site/v2/sports/soccer/{slug}/news` endpoint returns a mix
// of text articles and video clips. Clips are identifiable by:
//   - article.type === "Video" / "Media" when it links to a video page
//   - article.links.api.videos is truthy
//   - article.videos is a non-empty array
// The news payload itself only carries the clip PAGE — the playable file
// lives on the clip's own content.core.api record, whose JSON is exactly the
// shape matchHighlights' summary parser already understands: a top-level
// `videos[]` whose entries expose a direct `.mp4` at links.source.href
// (verified live). So the card shows the clip page as `link` (always an
// honest external fallback) and remembers `clipApiHref`; players call
// fetchEspnClipVideos on demand to resolve the stream — kept lazy so browsing
// the strip never fans out one media fetch per card, and clips that turn out
// geofenced or auth-walled simply fall back to the page link.

import {
  parseEspnVideoEntries,
  type HighlightVideo,
} from './matchHighlights';

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object';
}

export interface EspnVideoHighlight {
  id: string;
  title: string;
  description?: string;
  leagueSlug: string;
  leagueLabel: string;
  teamLabels: string[];
  /** ESPN video-clip page URL — opens in a new tab. */
  link: string;
  image: string;
  publishedAt?: string;
  /** ESPN's clip-record API URL; resolves the playable stream on demand. */
  clipApiHref?: string;
  /** If ESPN exposes a direct embed/MP4 we can play inline, this is its URL. */
  embedUrl?: string;
}

export const ESPN_VIDEO_LEAGUES: Array<{ slug: string; label: string }> = [
  { slug: 'eng.1', label: 'Premier League' },
  { slug: 'esp.1', label: 'La Liga' },
  { slug: 'ger.1', label: 'Bundesliga' },
  { slug: 'ita.1', label: 'Serie A' },
  { slug: 'fra.1', label: 'Ligue 1' },
  { slug: 'uefa.champions', label: 'Champions League' },
  { slug: 'uefa.europa', label: 'Europa League' },
  { slug: 'ned.1', label: 'Eredivisie' },
  { slug: 'por.1', label: 'Primeira Liga' },
  { slug: 'usa.1', label: 'MLS' },
  { slug: 'mex.1', label: 'Liga MX' },
  { slug: 'bra.1', label: 'Brasileirão' },
];

const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const PER_LEAGUE_LIMIT = 20;
const TOTAL_LIMIT = 18;
const TTL_MS = 5 * 60_000; // 5-minute cache.

interface CacheEntry {
  data: EspnVideoHighlight[];
  ts: number;
}
const cache = new Map<string, CacheEntry>();

interface EspnArticleLike {
  id?: number | string;
  type?: string;
  headline?: string;
  description?: string;
  published?: string;
  lastModified?: string;
  images?: Array<{ url?: string }>;
  videos?: unknown[];
  categories?: Array<{
    type?: string;
    description?: string;
    team?: { description?: string; shortDisplayName?: string };
    league?: { description?: string; abbreviation?: string };
  }>;
  links?: {
    api?: { videos?: unknown; self?: { href?: string } };
    web?: { href?: string; self?: { href?: string } };
  };
}

function thumb(a: EspnArticleLike): string {
  return a.images && a.images[0]?.url ? a.images[0].url! : '';
}

function webHref(a: EspnArticleLike): string {
  return a.links?.web?.href ?? a.links?.web?.self?.href ?? '';
}

function isVideo(a: EspnArticleLike): boolean {
  if (!a) return false;
  if (a.type === 'Video') return true;
  // Media + video link → clip (most ESPN highlights are typed "Media" but link
  // to a video page at /video/clip/_/id/...).
  if (a.type === 'Media') {
    const href = webHref(a);
    if (href.includes('/video/clip/') || href.includes('/video/')) return true;
  }
  if (a.links?.api?.videos) return true;
  if (Array.isArray(a.videos) && a.videos.length > 0) return true;
  return false;
}

function teamLabels(a: EspnArticleLike): string[] {
  if (!a.categories) return [];
  return a.categories
    .filter((c) => c.type === 'team' && c.team?.description)
    .map((c) => c.team!.shortDisplayName ?? c.team!.description!);
}

function leagueLabel(a: EspnArticleLike, fallback: string): string {
  const lc = a.categories?.find(
    (c) => c.type === 'league' && (c.league?.description || c.description)
  );
  return lc?.league?.description ?? lc?.description ?? fallback;
}

async function fetchLeague(slug: string, label: string): Promise<EspnVideoHighlight[]> {
  const url = `${ESPN_BASE}/${slug}/news?limit=${PER_LEAGUE_LIMIT}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'omit',
  });
  if (!res.ok) return [];
  const raw = (await res.json()) as { articles?: EspnArticleLike[] };
  const articles = Array.isArray(raw.articles) ? raw.articles : [];

  const out: EspnVideoHighlight[] = [];
  for (const a of articles) {
    if (!isVideo(a)) continue;
    const link = webHref(a);
    if (!link) continue;
    const title = (a.headline || a.description || 'Highlight').trim();
    if (!title) continue;
    // The clip's own record endpoint — prefer the payload's link, else
    // derive it from a numeric article id (which is the clip id for
    // type Video/Media items, per ESPN's own news → video clip mapping).
    const rawId = String(a.id ?? '');
    const clipApiHref =
      a.links?.api?.self?.href ||
      (/^\d+$/.test(rawId)
        ? `https://content.core.api.espn.com/v1/video/clips/${rawId}`
        : undefined);
    out.push({
      id: `espn-${slug}-${a.id ?? out.length}`,
      title,
      description: a.description,
      leagueSlug: slug,
      leagueLabel: leagueLabel(a, label),
      teamLabels: teamLabels(a),
      link,
      image: thumb(a),
      publishedAt: a.published ?? a.lastModified,
      clipApiHref,
    });
  }
  return out;
}

export async function fetchEspnVideoHighlights(force = false): Promise<EspnVideoHighlight[]> {
  const cacheKey = 'all';
  const cached = cache.get(cacheKey);
  if (!force && cached && Date.now() - cached.ts < TTL_MS) return cached.data;

  const results = await Promise.allSettled(
    ESPN_VIDEO_LEAGUES.map(({ slug, label }) =>
      fetchLeague(slug, label).catch(() => [] as EspnVideoHighlight[])
    )
  );

  const seen = new Set<string>();
  const flat: EspnVideoHighlight[] = [];
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const v of r.value) {
      if (seen.has(v.link)) continue;
      seen.add(v.link);
      flat.push(v);
    }
  }

  flat.sort(
    (a, b) =>
      new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime()
  );

  const out = flat.slice(0, TOTAL_LIMIT);
  cache.set(cacheKey, { data: out, ts: Date.now() });
  return out;
}

/**
 * Resolve a news clip's playable sources from its content.core.api record.
 * Returns matchHighlights-shaped HighlightVideo entries — the first one
 * carries the direct .mp4 when ESPN ships one (what `isDirectMediaUrl`
 * accepts for inline <video> playback), followed by the clip page variant.
 * Never throws: an unreachable, malformed, or geofence-walled record
 * resolves [] and the caller falls back to the external link.
 */
export async function fetchEspnClipVideos(
  clip: { clipApiHref?: string; id: string }
): Promise<HighlightVideo[]> {
  if (!clip.clipApiHref) return [];
  try {
    const res = await fetch(clip.clipApiHref, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'omit',
    });
    if (!res.ok) return [];
    return parseEspnVideoEntries(await res.json());
  } catch {
    return [];
  }
}
