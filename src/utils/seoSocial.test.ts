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

const NBA_MARK = 'https://a.espncdn.com/i/teamlogos/leagues/500/nba.png';
const NFL_CARD = `${SITE_URL}/og-image-nfl.jpg`;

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
  it('takes the league crest for a page that has not been given a card', () => {
    const resolved = resolveSocialImage({ title: 't', description: 'd', canonicalUrl: `${SITE_URL}/nba-scores` });
    expect(resolved).toEqual({ image: NBA_MARK, shape: 'mark' });
  });

  it('gives the NFL page its own wide card instead of the league crest', () => {
    // A 500×500 crest centre-cropped into a 1.91:1 slot loses the edges of the
    // mark, which is why the page used to fall back to a small square card.
    // With a real 1200×630 card the page can keep the wide card instead.
    const resolved = resolveSocialImage(seoMetaData.nflScores);
    expect(resolved).toEqual({ image: `${SITE_URL}/og-image-nfl.jpg`, shape: 'card' });
  });

  it('falls back to the site card for a page no single league owns', () => {
    const resolved = resolveSocialImage({ title: 't', description: 'd', canonicalUrl: `${SITE_URL}/football-live-scores` });
    expect(resolved).toEqual({ image: `${SITE_URL}/og-image.jpg`, shape: 'card' });
  });

  it('lets an explicit image win, and reads its shape from the declaration', () => {
    const explicit = resolveSocialImage({
      title: 't',
      description: 'd',
      canonicalUrl: `${SITE_URL}/nfl-scores`,
      ogImage: '/og-image-basketball.jpg',
    });
    expect(explicit).toEqual({ image: `${SITE_URL}/og-image-basketball.jpg`, shape: 'card' });
  });

  it('keeps an already-absolute image absolute', () => {
    const resolved = resolveSocialImage({ title: 't', description: 'd', ogImage: NBA_MARK });
    expect(resolved.image).toBe(NBA_MARK);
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
    setPageMeta('nbaScores');

    expect(metaContent('meta[property="og:image"]')).toBe(NBA_MARK);
    expect(metaContent('meta[name="twitter:image"]')).toBe(NBA_MARK);
    // A square crest in a 1.91:1 slot would be cropped, so the card shrinks to
    // a square-friendly type.
    expect(metaContent('meta[name="twitter:card"]')).toBe('summary');
  });

  it('keeps the wide card on the NFL page, because its image really is wide', () => {
    setPageMeta('nflScores');

    expect(metaContent('meta[property="og:image"]')).toBe(NFL_CARD);
    expect(metaContent('meta[name="twitter:image"]')).toBe(NFL_CARD);
    expect(metaContent('meta[name="twitter:card"]')).toBe('summary_large_image');
  });

  it('keeps the wide card where the image really is wide', () => {
    setPageMeta('wnbaScores');

    expect(metaContent('meta[property="og:image"]')).toBe(`${SITE_URL}/og-image-basketball.jpg`);
    expect(metaContent('meta[name="twitter:card"]')).toBe('summary_large_image');
  });

  it('gives the page its own image in structured data, for Google', () => {
    setPageMeta('nbaScores');

    const page = jsonLd()['@graph'].find((node: any) => node['@type'] === 'CollectionPage');
    expect(page.image).toBe(NBA_MARK);
    // The site-wide logo stays on the Organization node — a page image is not
    // the brand mark.
    const org = jsonLd()['@graph'].find((node: any) => node['@type'] === 'Organization');
    expect(org.logo).toBe(`${SITE_URL}/og-image.jpg`);
  });

  it('still honours an explicit override from the caller', () => {
    setPageMeta('nflScores', { ogImage: 'https://example.test/custom.png' });

    expect(metaContent('meta[property="og:image"]')).toBe('https://example.test/custom.png');
    // The override names no shape, so it is treated as a wide card.
    expect(metaContent('meta[name="twitter:card"]')).toBe('summary_large_image');
  });

  it('rebuilds the JSON-LD graph from scratch, so build-time-only nodes do not survive', () => {
    // The reason `/nfl-scores` has no SportsEvent/ItemList node yet. The
    // prerendered document is written by `vite.config.ts`; the moment the app
    // hydrates, `setPageMeta` throws that whole script away and writes a fresh
    // graph from `seoMetaData`. A game list appended at build time would be
    // structured data that appears and then vanishes — Google's structured data
    // policy asks for markup of content readers can actually see, and a graph
    // that changes shape on hydration is the opposite of that.
    //
    // When it does get built, the slate has to reach the client too. This test
    // fails the day someone appends a node to the build graph and assumes it
    // stays.
    const canonical = `${SITE_URL}/nfl-scores`;
    const prerendered = document.createElement('script');
    prerendered.id = 'scorehub-seo-jsonld';
    prerendered.type = 'application/ld+json';
    prerendered.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'ItemList', '@id': `${canonical}#schedule`, itemListElement: [] },
      ],
    });
    document.head.appendChild(prerendered);

    setPageMeta('nflScores');

    const ids = jsonLd()['@graph'].map((node: any) => node['@id']);
    expect(ids).not.toContain(`${canonical}#schedule`);
    // The static parts survive because they are rebuilt from the same source
    // the build used — that is what makes them safe.
    expect(ids).toContain(`${canonical}#breadcrumb`);
  });

  it('has a mark for every league page the app publishes', () => {
    // `nflScores` is deliberately absent: it carries its own 1200×630 card now,
    // and a card is not a mark. `seo.test.ts` pins that card instead.
    const leaguePages = [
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
