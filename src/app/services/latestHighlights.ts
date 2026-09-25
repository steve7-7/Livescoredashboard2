import {
  isEspnClipApiUrl,
  isEspnClipPageUrl,
  type EspnVideoHighlight,
  type LatestHighlightsPayload,
} from './espnVideoFeed';

export interface LatestHighlights {
  highlights: EspnVideoHighlight[];
  source: 'espn' | 'cached';
}

/** Fetch the same-origin highlights endpoint; never treat the SPA fallback as JSON. */
export async function fetchLatestHighlights(signal?: AbortSignal): Promise<LatestHighlights> {
  const res = await fetch('/api/highlights/latest', {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error('Highlight feed is unavailable');
  const payload = await res.json() as LatestHighlightsPayload;
  if (!payload || payload.success !== true || !Array.isArray(payload.highlights)) {
    throw new Error('Invalid highlights response');
  }

  const highlights: EspnVideoHighlight[] = payload.highlights
    .filter((value): value is EspnVideoHighlight => {
      if (!value || typeof value !== 'object') return false;
      return typeof value.id === 'string' && typeof value.title === 'string' && !!value.title.trim()
        && typeof value.leagueLabel === 'string' && isEspnClipPageUrl(value.link);
    })
    .slice(0, 5)
    .map((clip) => ({
      ...clip,
      teamLabels: Array.isArray(clip.teamLabels) ? clip.teamLabels.filter((v) => typeof v === 'string') : [],
      image: typeof clip.image === 'string' && clip.image.startsWith('https://') ? clip.image : '',
      clipApiHref: isEspnClipApiUrl(clip.clipApiHref) ? clip.clipApiHref : undefined,
    }));
  return { highlights, source: payload.source === 'cached' ? 'cached' : 'espn' };
}
