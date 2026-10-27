// What a visitor sees when they paste a ScoreHub link into WhatsApp, X, Slack
// or Facebook — and the tags a crawler reads before JavaScript runs.
//
// Two behaviours matter:
//
//   • A page about one league carries that league's crest, and the card type
//     matches the image's shape. A square crest declared as
//     `summary_large_image` gets centre-cropped to 1.91:1, which clips the
//     edges off the very logo the card exists to show.
//   • The image also goes into JSON-LD, because Google ignores og:image — its
//     search surface reads structured data, not Open Graph.

import { afterEach, describe, expect, it } from 'vitest';
import { resolveSocialImage, setPageMeta, seoMetaData } from './seoMeta';
import { SITE_URL } from './siteUrl';

const NFL_MARK = 'https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png';

function metaContent(selector: string): string | null {
  return document.querySelector(selector)?.getAttribute('content') ?? null;
}

function jsonLd(): any {
  const source = document.getElementById('scorehub-seo-jsonld')?.textContent ?? '{}';
  return JSON.parse(source);
}

afterEach(() => {
  document.head.querySelectorAll('meta, link[rel="canonical"], script#scorehub-seo-jsonld')
    .forEach((node) => node.remove());
});

describe('resolveSocialImage', () => {
  it('takes the league crest for a single-league page', () => {
    const resolved = resolveSocialImage({ title: 't', description: 'd', canonicalUrl: `${SITE_URL}/nfl-scores` });
    expect(resolved).toEqual({ image: NFL_MARK, shape: 'mark' });
  });

  it('falls back to the site card for a page no single league owns', () => {
    const resolved = resolveSocialImage({ title: 't', description: 'd', canonicalUrl: `${SITE_URL}/football-live-scores` });
    expect(resolved).toEqual({ image: `${SITE_URL}/og-image.png`, shape: 'card' });
  });

  it('lets an explicit image win, and reads its shape from the declaration', () => {
    const explicit = resolveSocialImage({
      title: 't',
      description: 'd',
      canonicalUrl: `${SITE_URL}/nfl-scores`,
      ogImage: '/og-image-basketball.png',
    });
    expect(explicit).toEqual({ image: `${SITE_URL}/og-image-basketball.png`, shape: 'card' });
  });

  it('keeps an already-absolute image absolute', () => {
    const resolved = resolveSocialImage({ title: 't', description: 'd', ogImage: NFL_MARK });
    expect(resolved.image).toBe(NFL_MARK);
  });

  it('never throws on a canonical it cannot parse', () => {
    // setPageMeta runs on every route change; a bad canonical costs the league
    // crest, never the page.
    for (const canonicalUrl of ['not-a-url', '/nfl-scores', '']) {
      expect(() => resolveSocialImage({ title: 't', description: 'd', canonicalUrl })).not.toThrow();
      expect(resolveSocialImage({ title: 't', description: 'd', canonicalUrl }).shape).toBe('card');
    }
  });
});

describe('setPageMeta social tags', () => {
  it('puts the league crest on the page and switches to the summary card', () => {
    setPageMeta('nflScores');

    expect(metaContent('meta[property="og:image"]')).toBe(NFL_MARK);
    expect(metaContent('meta[name="twitter:image"]')).toBe(NFL_MARK);
    // A square crest in a 1.91:1 slot would be cropped, so the card shrinks to
    // a square-friendly type.
    expect(metaContent('meta[name="twitter:card"]')).toBe('summary');
  });

  it('keeps the wide card where the image really is wide', () => {
    setPageMeta('wnbaScores');

    expect(metaContent('meta[property="og:image"]')).toBe(`${SITE_URL}/og-image-basketball.png`);
    expect(metaContent('meta[name="twitter:card"]')).toBe('summary_large_image');
  });

  it('gives the page its own image in structured data, for Google', () => {
    setPageMeta('nflScores');

    const page = jsonLd()['@graph'].find((node: any) => node['@type'] === 'CollectionPage');
    expect(page.image).toBe(NFL_MARK);
    // The site-wide logo stays on the Organization node — a page image is not
    // the brand mark.
    const org = jsonLd()['@graph'].find((node: any) => node['@type'] === 'Organization');
    expect(org.logo).toBe(`${SITE_URL}/og-image.png`);
  });

  it('still honours an explicit override from the caller', () => {
    setPageMeta('nflScores', { ogImage: 'https://example.test/custom.png' });

    expect(metaContent('meta[property="og:image"]')).toBe('https://example.test/custom.png');
    // The override names no shape, so it is treated as a wide card.
    expect(metaContent('meta[name="twitter:card"]')).toBe('summary_large_image');
  });

  it('has a mark for every league page the app publishes', () => {
    const leaguePages = [
      'nflScores',
      'nbaScores',
      'mlbScores',
      'nhlScores',
      'tennisScores',
      'golfScores',
      'mmaScores',
      'f1Scores',
      'premierLeagueScores',
      'premierLeagueTable',
    ] as const;

    for (const key of leaguePages) {
      const { shape, image } = resolveSocialImage(seoMetaData[key]);
      expect(shape, `${key} should use its league mark`).toBe('mark');
      expect(image).toMatch(/^https:\/\//);
    }
  });
});
