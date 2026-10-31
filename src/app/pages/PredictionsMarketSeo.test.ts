/**
 * The prediction pages' market copy.
 *
 * `/predictions` and `/sure-bets` were written for a generic audience: "sports
 * predictions", "betting analysis". The audience that actually searches for
 * them is in Kenya, Nigeria, Tanzania and Ghana, and the query that finds a
 * prediction site there is *jackpot*. The copy now says so — and this file
 * pins it, because SEO copy is exactly the sort of thing that gets rewritten
 * by the next person who has not read the search data.
 *
 * Two promises are checked together, and they have to stay together:
 *
 *   1. the words are in the head — title, description, keywords, on both the
 *      prerendered definition and the hydrated meta;
 *   2. the page can back them up — the jackpot slate is actually mounted on
 *      both pages, so "jackpot tips" is not copy over an empty page.
 */
import { describe, expect, it } from 'vitest';
import { SEO_PAGE_DEFINITIONS } from '@/utils/seoPages';
import { seoMetaData } from '@/utils/seoMeta';
import { faqsForPath } from '@/utils/seoFaqs';
import { generateSitemap } from '@/utils/sitemapGenerator';
import { SITE_URL } from '@/utils/siteUrl';
// `?raw` keeps this test free of Node APIs — the same trick the NBA/NFL guard
// tests use to assert on a file's contents without executing it.
import predictionsSource from './PredictionsList.tsx?raw';
import sureBetsSource from '../components/sports/SureBets.tsx?raw';

const MARKETS = ['Kenya', 'Nigeria', 'Tanzania', 'Ghana'] as const;

const PAGES = [
  { path: '/predictions', key: 'predictions' as const, source: predictionsSource },
  { path: '/sure-bets', key: 'sureBets' as const, source: sureBetsSource },
];

describe('prediction pages target the markets that search for them', () => {
  for (const page of PAGES) {
    const definition = SEO_PAGE_DEFINITIONS[page.path]!;
    const meta = seoMetaData[page.key];

    it(`${page.path} names the markets and the jackpot in its head`, () => {
      const head = [definition.title, definition.description, definition.keywords].join(' ');

      // Every market appears somewhere in the head. Title carries the two
      // biggest, description carries the other two — between them, all four.
      for (const market of MARKETS) {
        expect(head, `${page.path} never mentions ${market}`).toContain(market);
      }
      expect(definition.title.toLowerCase()).toContain('jackpot');
      expect(definition.keywords.toLowerCase()).toContain('jackpot');
    });

    it(`${page.path} keeps its snippet inside the length a results page prints`, () => {
      // Google truncates around 60 characters of title and 155 of description;
      // a description that overruns loses the sentence doing the work.
      expect(definition.title.length).toBeLessThanOrEqual(60);
      expect(definition.description.length).toBeLessThanOrEqual(155);
    });

    it(`${page.path} serves the same head after hydration as before it`, () => {
      // The prerendered document and the client head are two sources of truth
      // for one page; when they drift, search indexes one description and
      // visitors read another.
      expect(meta.title).toBe(definition.title);
      expect(meta.description).toBe(definition.description);
      expect(meta.keywords).toBe(definition.keywords);
      expect(meta.canonicalUrl).toBe(`${SITE_URL}${page.path}`);
    });

    it(`${page.path} answers the jackpot question in its FAQ block`, () => {
      const faqs = faqsForPath(page.path) ?? [];
      expect(faqs.length).toBeGreaterThanOrEqual(3);
      const jackpot = faqs.filter((faq) => /jackpot/i.test(faq.question));
      expect(jackpot.length, 'no jackpot question in the FAQ block').toBeGreaterThan(0);
      // The answers must keep saying what the page is not, because that is the
      // claim a careless edit would drop.
      const answers = faqs.map((faq) => faq.answer).join(' ');
      expect(answers).toMatch(/not any bookmaker’s official jackpot list|not a bookmaker’s official jackpot list/);
    });

    it(`${page.path} mounts the slate its copy promises`, () => {
      // Copy promising jackpot tips over a page that has no slate is the one
      // failure this whole change exists to avoid.
      expect(page.source).toContain('<JackpotBoard');
    });
  }

  it('keeps both pages in the sitemap they are advertised in', () => {
    const sitemap = generateSitemap();
    for (const page of PAGES) {
      expect(sitemap).toContain(`<loc>${SITE_URL}${page.path}</loc>`);
    }
  });

  it('does not let the two pages share a title or description', () => {
    // Duplicate metadata across two pages is how one of them stops ranking.
    const titles = PAGES.map((page) => SEO_PAGE_DEFINITIONS[page.path]!.title);
    const descriptions = PAGES.map((page) => SEO_PAGE_DEFINITIONS[page.path]!.description);
    expect(new Set(titles).size).toBe(2);
    expect(new Set(descriptions).size).toBe(2);
  });
});
