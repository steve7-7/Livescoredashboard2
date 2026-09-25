// Pure normalization shared by the browser's ESPN video client and the
// /api/highlights/latest serverless endpoint. Never invent clips or media URLs.

export interface EspnVideoHighlight {
  id: string;
  title: string;
  description?: string;
  leagueSlug: string;
  leagueLabel: string;
  teamLabels: string[];
  /** ESPN clip page; the safe fallback when a stream cannot be played. */
  link: string;
  image: string;
  publishedAt?: string;
  /** ESPN clip-record API; the playable file is fetched only on interaction. */
  clipApiHref?: string;
  embedUrl?: string;
}

export const ESPN_VIDEO_LEAGUES: ReadonlyArray<{ slug: string; label: string }> = [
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

export interface LatestHighlightsPayload {
  success: boolean;
  highlights: EspnVideoHighlight[];
  source: 'espn' | 'cached' | 'unavailable';
  fetchedAt?: string;
  error?: string;
}

export const ESPN_VIDEO_BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
export const ESPN_NEWS_LIMIT = 20;
export const ESPN_CLIP_LIMIT = 18;

function asRecord(value: unknown): Record<string, any> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, any>
    : null;
}

function httpsUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' ? parsed : null;
  } catch {
    return null;
  }
}

export function isEspnClipPageUrl(value: unknown): value is string {
  const url = httpsUrl(value);
  return !!url && (url.hostname === 'espn.com' || url.hostname.endsWith('.espn.com'));
}

export function isEspnClipApiUrl(value: unknown): value is string {
  const url = httpsUrl(value);
  return !!url && url.hostname === 'content.core.api.espn.com'
    && url.pathname.startsWith('/v1/video/clips/');
}

/** Normalize a league's news response into genuine provider video cards. */
export function parseEspnVideoFeed(raw: unknown, slug: string, fallbackLabel: string): EspnVideoHighlight[] {
  const articles = asRecord(raw)?.articles;
  if (!Array.isArray(articles)) return [];

  const out: EspnVideoHighlight[] = [];
  for (const value of articles) {
    const a = asRecord(value);
    if (!a) continue;
    const links = asRecord(a.links);
    const web = asRecord(links?.web);
    const href = web?.href ?? asRecord(web?.self)?.href;
    if (!isEspnClipPageUrl(href)) continue;
    const hasVideo = a.type === 'Video'
      || (a.type === 'Media' && (href.includes('/video/clip/') || href.includes('/video/')))
      || !!asRecord(links?.api)?.videos
      || (Array.isArray(a.videos) && a.videos.length > 0);
    if (!hasVideo) continue;

    const title = (typeof a.headline === 'string' ? a.headline
      : typeof a.description === 'string' ? a.description : '').trim();
    if (!title) continue;

    const categories = Array.isArray(a.categories) ? a.categories : [];
    const teams: string[] = [];
    let leagueLabel = fallbackLabel;
    for (const category of categories) {
      const item = asRecord(category);
      if (item?.type === 'team') {
        const team = asRecord(item.team);
        const name = team?.shortDisplayName ?? team?.description;
        if (typeof name === 'string' && name) teams.push(name);
      } else if (item?.type === 'league') {
        const label = asRecord(item.league)?.description ?? item.description;
        if (typeof label === 'string' && label) leagueLabel = label;
      }
    }

    const imageUrl = httpsUrl(asRecord(a.images?.[0])?.url);
    const id = String(a.id ?? out.length);
    const selfHref = asRecord(asRecord(links?.api)?.self)?.href;
    const fallbackApiHref = /^\d+$/.test(id)
      ? `https://content.core.api.espn.com/v1/video/clips/${id}` : undefined;
    const apiHref = isEspnClipApiUrl(selfHref) ? selfHref : fallbackApiHref;

    out.push({
      id: `espn-${slug}-${id}`,
      title,
      description: typeof a.description === 'string' ? a.description : undefined,
      leagueSlug: slug,
      leagueLabel,
      teamLabels: teams,
      link: href,
      image: imageUrl?.href ?? '',
      publishedAt: typeof a.published === 'string' ? a.published
        : typeof a.lastModified === 'string' ? a.lastModified : undefined,
      clipApiHref: apiHref,
    });
  }
  return out;
}

/** Newest first, de-duplicated across leagues (the same video often appears in several feeds). */
export function combineEspnVideoFeeds(
  feeds: ReadonlyArray<ReadonlyArray<EspnVideoHighlight>>,
  limit = ESPN_CLIP_LIMIT,
): EspnVideoHighlight[] {
  const seen = new Set<string>();
  const clips: EspnVideoHighlight[] = [];
  for (const feed of feeds) {
    for (const clip of feed) {
      if (seen.has(clip.link)) continue;
      seen.add(clip.link);
      clips.push(clip);
    }
  }
  clips.sort((a, b) => (Date.parse(b.publishedAt ?? '') || 0) - (Date.parse(a.publishedAt ?? '') || 0));
  return clips.slice(0, limit);
}
