import { describe, expect, it } from 'vitest';

import { absoluteUrl, SITE_URL } from './siteUrl';
import { generateSitemap } from './sitemapGenerator';
import { seoMetaData } from './seoMeta';
import { getSeoPageDefinition } from './seoPages';
import { ALL_CLUB_HUBS, teamNewsPath } from '../app/data/teamHubs';
// `?raw` pulls routes.tsx in as source text rather than executing it, so this
// test needs no Node APIs — tsconfig.json types this tree as `vite/client`
// only, which has no node:fs / process declarations.
import routesSource from '../app/routes.tsx?raw';

/**
 * The canonical domain used to be hardcoded in six files that drifted apart
 * (seoMeta, sitemapGenerator, predictionShare, index.html, robots.txt,
 * sitemap.xml). These pin the single source of truth and the things derived
 * from it.
 */
describe('site URL', () => {
  it('is the deployed Vercel origin with no trailing slash', () => {
    expect(SITE_URL).toBe('https://livescoredashboard2.vercel.app');
    expect(SITE_URL.endsWith('/')).toBe(false);
  });

  it('builds absolute URLs without doubling the slash', () => {
    expect(absoluteUrl('/predictions')).toBe(`${SITE_URL}/predictions`);
    expect(absoluteUrl('predictions')).toBe(`${SITE_URL}/predictions`);
    expect(absoluteUrl()).toBe(`${SITE_URL}/`);
  });
});

describe('sitemap', () => {
  const xml = generateSitemap();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

  it('emits an entry for every route it claims', () => {
    expect(locs.length).toBeGreaterThan(10);
    expect(locs).toContain(`${SITE_URL}/transfers`);
    expect(seoMetaData.transfers.canonicalUrl).toBe(`${SITE_URL}/transfers`);
  });

  it('uses the canonical origin for every <loc>', () => {
    for (const loc of locs) {
      expect(loc.startsWith(`${SITE_URL}/`)).toBe(true);
      expect(loc).not.toMatch(/netlify\.app/);
    }
  });

  it('honours an explicit base URL (vite.config.ts passes VITE_SITE_URL)', () => {
    const custom = generateSitemap('https://example.com/');
    const customLocs = [...custom.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(customLocs.length).toBe(locs.length);
    // Trailing slash on the override must not leak into the URLs.
    expect(customLocs.every((loc) => loc.startsWith('https://example.com/'))).toBe(true);
    expect(custom).not.toMatch('example.com//');
  });

  it('only advertises paths that exist in routes.tsx', () => {
    // A sitemap pointing at routes that do not exist is worse than no sitemap:
    // crawlers burn budget on 404s and Search Console reports them as errors.
    const declared = [...routesSource.matchAll(/path:\s*"([^"]+)"/g)].map((m) =>
      m[1] === '/' ? '/' : `/${m[1]}`,
    );
    const routePaths = new Set(declared);
    // Dynamic segments (e.g. /team/:teamSlug) back every concrete URL under
    // their prefix — /team/arsenal is a real route even though routes.tsx
    // only names the parameterised form.
    const dynamicPrefixes = declared
      .filter((p) => p.includes('/:'))
      .map((p) => p.slice(0, p.indexOf('/:')) + '/');
    const isDeclaredRoute = (p: string) =>
      routePaths.has(p) || dynamicPrefixes.some((prefix) => p.startsWith(prefix));
    expect(routePaths.size).toBeGreaterThan(10);

    for (const loc of locs) {
      const locPath = loc.slice(SITE_URL.length) || '/';
      expect(isDeclaredRoute(locPath), `sitemap lists a route that does not exist: ${locPath}`).toBe(
        true,
      );
    }
  });
});

describe('team news pages', () => {
  it('are prerendered, sitemapped and linked to their club slug', () => {
    const locs = [...generateSitemap().matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    for (const slug of [
      'arsenal',
      'chelsea',
      'liverpool',
      'manchester-city',
      'manchester-united',
      'tottenham-hotspur',
    ]) {
      const def = getSeoPageDefinition(`/team/${slug}`);
      expect(def, `/team/${slug} missing from SEO_PAGE_DEFINITIONS`).toBeTruthy();
      expect(def!.heading).toMatch(/ News$/);
      expect(def!.indexable).not.toBe(false);
      expect(locs).toContain(`${SITE_URL}/team/${slug}`);
    }
  });

  it('serves every registry hub: definition + sitemap for indexable, noindex for gated', () => {
    const locs = [...generateSitemap().matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    for (const hub of ALL_CLUB_HUBS) {
      const path = teamNewsPath(hub.slug);
      const def = getSeoPageDefinition(path);
      expect(def, `${hub.slug} missing from SEO_PAGE_DEFINITIONS`).toBeTruthy();
      expect(def!.heading).toBe(`${hub.name} News`);
      if (hub.indexable === false) {
        expect(def!.indexable).toBe(false);
        expect(locs).not.toContain(`${SITE_URL}${path}`);
      } else {
        expect(locs).toContain(`${SITE_URL}${path}`);
      }
    }
  });
});

describe('basketball social imagery', () => {
  it('gives the basketball score pages their own card at runtime and prerender', () => {
    for (const key of ['nbaScores', 'wnbaScores', 'collegeBasketballScores'] as const) {
      expect(seoMetaData[key].ogImage).toBe(`${SITE_URL}/og-image-basketball.png`);
    }
    for (const path of [
      '/nba-scores',
      '/wnba-scores',
      '/college-basketball-scores',
      '/team/los-angeles-lakers',
    ]) {
      expect(getSeoPageDefinition(path)!.ogImage, `${path} prerender card`).toBe(
        '/og-image-basketball.png',
      );
    }
    // Football pages keep the default card.
    expect(getSeoPageDefinition('/team/arsenal')!.ogImage).toBeUndefined();
    expect(getSeoPageDefinition('/')!.ogImage).toBeUndefined();
  });
});

describe('previews & reports hub', () => {
  it('is prerendered, sitemapped and indexable', () => {
    const def = getSeoPageDefinition('/previews');
    expect(def, '/previews missing from SEO_PAGE_DEFINITIONS').toBeTruthy();
    expect(def!.heading).toBe('Previews & Reports');
    expect(def!.indexable).not.toBe(false);
    expect(def!.faqs?.length).toBeGreaterThan(0);
    const locs = [...generateSitemap().matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toContain(`${SITE_URL}/previews`);
  });

  it('keeps the runtime meta and the prerender definition in sync', () => {
    expect(seoMetaData.previews.title).toBe(getSeoPageDefinition('/previews')!.title);
    expect(seoMetaData.previews.canonicalUrl).toBe(`${SITE_URL}/previews`);
  });
});

describe('per-page SEO metadata', () => {
  it('points every canonical URL at the canonical origin', () => {
    for (const [key, meta] of Object.entries(seoMetaData)) {
      expect(meta.canonicalUrl, `${key} is missing a canonicalUrl`).toBeTruthy();
      expect(
        meta.canonicalUrl!.startsWith(SITE_URL),
        `${key} canonical is off-domain: ${meta.canonicalUrl}`,
      ).toBe(true);
    }
  });

  it('does not advertise unverified rankings or premium alerts', () => {
    expect(seoMetaData.leaderboard.description).toMatch(/not available yet/i);
    expect(seoMetaData.premium.description).toMatch(/one-time 24-hour/i);
    expect(seoMetaData.premium.description).not.toMatch(/alerts/i);
  });

  it('gives every page a unique title and description', () => {
    const titles = Object.values(seoMetaData).map((m) => m.title);
    const descriptions = Object.values(seoMetaData).map((m) => m.description);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
  });
});
