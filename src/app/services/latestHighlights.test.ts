import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchLatestHighlights } from './latestHighlights';

const clip = (id: number, link = `https://www.espn.com/video/clip/_/id/${id}`) => ({
  id: `espn-eng.1-${id}`,
  title: `Published clip ${id}`,
  leagueLabel: 'Premier League',
  leagueSlug: 'eng.1',
  teamLabels: ['Team One', 'Team Two'],
  link,
  image: 'https://a.espncdn.com/photo.jpg',
  clipApiHref: `https://content.core.api.espn.com/v1/video/clips/${id}`,
});

afterEach(() => vi.unstubAllGlobals());

describe('homepage highlights client', () => {
  it('calls the same-origin API and displays at most the featured clip plus four smaller ones', async () => {
    const mock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true, source: 'espn', highlights: Array.from({ length: 7 }, (_, i) => clip(i)),
    }), { status: 200 }));
    vi.stubGlobal('fetch', mock);
    const controller = new AbortController();
    const result = await fetchLatestHighlights(controller.signal);
    expect(mock).toHaveBeenCalledWith('/api/highlights/latest', {
      signal: controller.signal, headers: { Accept: 'application/json' },
    });
    expect(result.highlights).toHaveLength(5);
    expect(result.highlights[0].title).toBe('Published clip 0');
  });

  it('keeps cached source labels and filters unsafe links from a malformed response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true, source: 'cached', highlights: [
        clip(1), clip(2, 'javascript:alert(1)'),
        { ...clip(3), clipApiHref: 'https://evil.test/v1/video/clips/3' },
      ],
    }), { status: 200 })));
    const result = await fetchLatestHighlights();
    expect(result.source).toBe('cached');
    expect(result.highlights).toHaveLength(2);
    expect(result.highlights[1].clipApiHref).toBeUndefined();
  });

  it('does not silently accept a server failure or SPA HTML fallback', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('unavailable', { status: 503 })));
    await expect(fetchLatestHighlights()).rejects.toThrow(/unavailable/i);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>not an API</html>', { status: 200 })));
    await expect(fetchLatestHighlights()).rejects.toThrow();
  });
});
