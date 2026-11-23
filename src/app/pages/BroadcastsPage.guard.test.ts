/**
 * Guard for `/broadcasts` — the independent provider's listing page.
 *
 * The route and the page component have existed for a while, but the URL was
 * never registered in `SEO_PAGE_DEFINITIONS`. The consequences were invisible in
 * a browser and severe for search:
 *
 *   • no prerendered document, so the Vercel catch-all answered `/broadcasts`
 *     with the SPA shell — HTTP 200 carrying the **home** page's `<title>` and
 *     `<link rel="canonical">`, i.e. a duplicate of `/`;
 *   • no sitemap entry and no `/broadcasts` rewrite, while the route was still
 *     linked from the main tab bar and from `/streams`.
 *
 * Registering the definition fixed all three at once. Every pin below is a way
 * the duplicate-of-homepage regression could come back:
 *
 *   1. the definition must exist, be indexable, and own the route
 *   2. the prerendered document must carry this page's own head
 *   3. the sitemap must list it, on the canonical origin
 *   4. `vercel.json` must rewrite it to its own file, not the shell
 *   5. the runtime meta and the prerender definition must not drift apart
 *
 * Value pins are deliberate: changing the title or canonical is a decision.
 */
import { describe, expect, it } from 'vitest';
import {BROADCAST_SEO,BROADCAST_GUIDE_SECTIONS,BROADCAST_SCORE_LINKS} from '@/utils/broadcastSeo';

import { SEO_PAGE_DEFINITIONS, getIndexableSeoPages } from '@/utils/seoPages';
import { SITE_URL } from '@/utils/siteUrl';
import { seoMetaData } from '@/utils/seoMeta';
import { generateSitemap } from '@/utils/sitemapGenerator';
import { faqsForPath } from '@/utils/seoFaqs';
import routesSource from '@/app/routes.tsx?raw';
import vercelConfig from '../../../vercel.json';

const PATH = '/broadcasts';
const page = SEO_PAGE_DEFINITIONS[PATH];

describe('/broadcasts is a real, indexable page', () => {
  it('is registered and indexable', () => {
    expect(page, '/broadcasts is missing from SEO_PAGE_DEFINITIONS').toBeTruthy();
    expect(page.indexable).not.toBe(false);
    expect(page.path).toBe(PATH);
  });

  it('owns its head instead of inheriting the home page', () => {
    // The exact regression: a document whose title/canonical belong to `/`.
    expect(page.title).toContain('ScoreHub');
    expect(page.title).not.toBe(SEO_PAGE_DEFINITIONS['/'].title);
    expect(page.heading).toBe('Live sports broadcasts');
    expect(page.title).toBe('Live Sports Broadcasts Today & Upcoming Games | ScoreHub');
    expect(page.description.length).toBeGreaterThan(80);
  });

  it('is prerendered: the build emits a document for this route', () => {
    // The prerenderer walks `getIndexableSeoPages()`, so membership is what
    // guarantees `dist/broadcasts/index.html` exists.
    expect(getIndexableSeoPages().map((p) => p.path)).toContain(PATH);
  });

  it('has a lazy route to render into that document', () => {
    expect(routesSource).toContain('path: "broadcasts"');
  });

  it('is in the sitemap, on the canonical origin', () => {
    const sitemap = generateSitemap();
    expect(sitemap).toContain(`${SITE_URL}${PATH}<`);
  });

  it('is rewritten to its own file, not the SPA shell', () => {
    // Without this rule the catch-all answers `/broadcasts` with `index.html`,
    // which is the home page. Relative to the document, `/` wins.
    const rewrites = (vercelConfig.rewrites as { source: string; destination: string }[]);
    const rule = rewrites.find((r) => r.source === PATH);
    expect(rule, 'missing /broadcasts rewrite in vercel.json').toBeTruthy();
    expect(rule!.destination).toBe('/broadcasts/index.html');
    expect(rule!.destination).not.toBe('/index.html');
  });

  it('keeps the runtime meta in sync with the prerender definition', () => {
    const meta = seoMetaData.broadcasts;
    expect(meta.canonicalUrl).toBe(`${SITE_URL}${PATH}`);
    expect(meta.canonicalUrl).not.toBe(SITE_URL);
    expect(meta.title).toBe(page.title);
    expect(meta.description).toBe(page.description);
    expect(meta.keywords).toBe(page.keywords);
  });

  it('carries a FAQ block, since the page renders one', () => {
    expect(page.faqs?.length ?? 0).toBeGreaterThan(0);
    expect(faqsForPath(PATH)).toHaveLength(7);
  });

  it('links to the live streams listing it is deliberately separate from', () => {
    expect(page.links.map((l) => l.href)).toContain('/streams');
  });
});

it('backs the broadcast search intent with shared readable copy and score links',()=>{
 expect(page.heading).toBe(BROADCAST_SEO.heading);expect(page.intro).toBe(BROADCAST_SEO.intro);expect(page.sections).toEqual(BROADCAST_GUIDE_SECTIONS);
 expect(page.keywords).toContain('live sports broadcasts today');
 for(const link of BROADCAST_SCORE_LINKS)expect(page.links).toContainEqual(link);
 expect(page.description).not.toMatch(/every match|guaranteed|free HD/i);
});
