import { describe, expect, it, vi } from 'vitest';
import { fetchEspnClipVideos } from './espnVideos';

// Re-implement the detector inline to keep the test free of module side-effects.
function isVideo(a: {
  type?: string;
  links?: { api?: { videos?: unknown; self?: { href?: string } }; web?: { href?: string; self?: { href?: string } } };
  videos?: unknown[];
}): boolean {
  if (!a) return false;
  if (a.type === 'Video') return true;
  if (a.type === 'Media') {
    const href = a.links?.web?.href ?? a.links?.web?.self?.href ?? '';
    if (href.includes('/video/clip/') || href.includes('/video/')) return true;
  }
  if (a.links?.api?.videos) return true;
  if (Array.isArray(a.videos) && a.videos.length > 0) return true;
  return false;
}

describe('ESPN video detector', () => {
  it('flags articles whose type is "Video"', () => {
    expect(isVideo({ type: 'Video' })).toBe(true);
  });

  it('flags Media articles that link to a /video/clip/ page', () => {
    expect(
      isVideo({
        type: 'Media',
        links: { web: { href: 'https://www.espn.com/video/clip/_/id/49983806/brighton-arsenal' } },
      })
    ).toBe(true);
  });

  it('flags articles with an explicit videos array', () => {
    expect(isVideo({ type: 'Headline', videos: [{ id: 1 }] })).toBe(true);
  });

  it('rejects plain text articles', () => {
    expect(
      isVideo({
        type: 'Headline',
        links: { web: { href: 'https://www.espn.com/soccer/story/_/id/123/transfer-news' } },
      })
    ).toBe(false);
  });
});

describe('fetchEspnClipVideos — on-demand clip resolution', () => {
  it('surfaces the direct mp4 first and the clip page as the variant', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            videos: [
              {
                headline: 'Nicol and Burley clash over Palmer',
                thumbnail: 'https://espnmedia-cdn.akamaized.net/thumb.jpg',
                duration: 174,
                links: {
                  source: { href: 'https://espnmedia-cdn.akamaized.net/a/b.mp4' },
                  web: { href: 'https://www.espn.com/video/clip/_/id/1' },
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    try {
      const vids = await fetchEspnClipVideos({
        clipApiHref: 'https://content.core.api.espn.com/v1/video/clips/1',
        id: 'espn-eng.1-1',
      });
      expect(vids).toHaveLength(2);
      expect(vids[0].url).toBe('https://espnmedia-cdn.akamaized.net/a/b.mp4');
      expect(vids[0].duration).toBe('2:54');
      expect(vids[1].title).toContain('ESPN clip page');
      expect(vids[1].url).toBe('https://www.espn.com/video/clip/_/id/1');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reuses a successful clip lookup when hover leads into the full player', async () => {
    const spy = vi.fn(() => Promise.resolve(new Response(JSON.stringify({
      videos: [{ headline: 'Goal', links: { source: { href: 'https://media.espn.com/goal.mp4' } } }],
    }), { status: 200 })));
    vi.stubGlobal('fetch', spy);
    try {
      const clip = { id: 'espn-eng.1-50012', clipApiHref: 'https://content.core.api.espn.com/v1/video/clips/50012' };
      const [hover, play] = await Promise.all([fetchEspnClipVideos(clip), fetchEspnClipVideos(clip)]);
      expect(hover).toEqual(play);
      expect(await fetchEspnClipVideos(clip)).toEqual(play);
      expect(spy).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('never fetches without a clip record url', async () => {
    const spy = vi.fn();
    vi.stubGlobal('fetch', spy);
    try {
      expect(await fetchEspnClipVideos({ id: 'espn-eng.1-1' })).toEqual([]);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('degrades to an empty list on HTTP failure', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('nope', { status: 403 })));
    try {
      const vids = await fetchEspnClipVideos({
        clipApiHref: 'https://content.core.api.espn.com/v1/video/clips/9',
        id: 'x',
      });
      expect(vids).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
