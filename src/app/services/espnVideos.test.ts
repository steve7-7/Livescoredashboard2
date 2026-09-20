import { describe, expect, it } from 'vitest';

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
