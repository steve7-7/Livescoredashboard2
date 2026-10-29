/**
 * Basketball page guardrails — `/nba-scores`.
 *
 * This is the basketball page Google sends impressions to: a prerendered,
 * sitemapped landing page (`hourly`, priority 0.8) linked from the header,
 * footer, home sport tiles and league cards. The roadmap in
 * BASKETBALL_PAGE_UPGRADE_ROADMAP.md may change everything *around* its SEO
 * surface, but the surface itself is frozen.
 *
 * Two failure classes are locked here:
 *
 *   1. SEO contract drift — a title, description, canonical, H1, sitemap
 *      entry or internal link that silently changes between the two sources
 *      of truth (`seoPages.ts` for the prerendered document, `seoMeta.ts` for
 *      the client-side head). They MUST stay in sync; when they drift, Google
 *      sees one page and visitors another.
 *   2. Behaviour regressions on the page itself — losing the single H1,
 *      showing another sport's matches, or presenting seeded demo scores
 *      without the demo label.
 *
 * Every assertion here is intentionally *value-pinned*: if an upgrade needs a
 * new value, that is a Class B/C change and must be approved and updated here
 * deliberately (see §3 of the roadmap).
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { fetchBasketballMatchesViaServer } from '@/app/services/basketballMatches';
import type { LiveMatch } from '@/app/data/sportsData';
import { SEO_PAGE_DEFINITIONS, getIndexableSeoPages } from '@/utils/seoPages';
import { seoMetaData } from '@/utils/seoMeta';
import { generateSitemap } from '@/utils/sitemapGenerator';
import { SITE_URL } from '@/utils/siteUrl';
// `?raw` keeps this test free of Node APIs — the same trick seo.test.ts uses
// to assert that every sitemap URL is a real route.
import routesSource from '@/app/routes.tsx?raw';
import appLayoutSource from '@/app/components/sports/AppLayout.tsx?raw';
import vercelConfig from '../../../vercel.json';
import { SportsLandingPage } from './SportsLandingPage';

vi.mock('@/app/services/basketballMatches', () => ({
  fetchBasketballMatchesViaServer: vi.fn(),
}));

// The stream-listing supplement is a separate quota-limited product; keep the
// page test offline with an empty listing.
vi.mock('@/app/services/streamMatches', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/streamMatches')>(
    '@/app/services/streamMatches',
  );
  return { ...actual, fetchStreamListingMatches: vi.fn().mockResolvedValue([]) };
});

// The match browser's odds hook polls the odds edge function; the odds feed
// itself is covered by useMatchOdds tests, so it stays stubbed here.
vi.mock('@/app/services/matchOdds', () => ({
  fetchOdds: vi.fn(async () => ({
    success: false,
    bookmaker: '',
    oddsType: 'prematch',
    matches: [],
    error: 'mocked',
  })),
}));

// The per-sport news section below the matches. An empty league set keeps the
// hook on its seeded headlines, so the section renders the frozen heading.
vi.mock('@/app/services/espnNews', () => ({
  fetchEspnNews: vi.fn(),
  ESPN_NEWS_LEAGUES_BY_SPORT: {
    soccer: [],
    basketball: [],
    football: [],
    baseball: [],
    hockey: [],
    tennis: [],
  },
}));

const fetchEspnMock = vi.mocked(fetchBasketballMatchesViaServer);

function basketball(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 9101,
    sport: 'basketball',
    league: 'NBA',
    homeTeam: 'Sacramento Kings',
    awayTeam: 'Utah Jazz',
    homeScore: 101,
    awayScore: 98,
    time: 'Q4 1:12',
    status: 'live',
    kickoffAt: '2026-10-06T00:30:00.000Z',
    homeColor: '#5A2D81',
    awayColor: '#002B5C',
    homeAbbr: 'SAC',
    awayAbbr: 'UTA',
    ...overrides,
  };
}

function renderNbaScores() {
  return render(
    <MemoryRouter initialEntries={['/nba-scores']}>
      <SportsLandingPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('/nba-scores SEO contract (frozen)', () => {
  const page = SEO_PAGE_DEFINITIONS['/nba-scores'];
  const meta = seoMetaData.nbaScores;

  it('keeps the landing page definition the prerender depends on', () => {
    expect(page, '/nba-scores missing from SEO_PAGE_DEFINITIONS').toBeTruthy();
    expect(page.key).toBe('nbaScores');
    expect(page.path).toBe('/nba-scores');
    expect(page.title).toBe('NBA Scores, Fixtures & Results | ScoreHub');
    expect(page.description).toBe(
      'Live basketball scores, fixtures and results across the NBA, WNBA, NBA G League, NBA Summer League, NCAA men’s and women’s college basketball, the NBL, FIBA World Cup and Olympic basketball with ScoreHub.',
    );
    expect(page.heading).toBe('NBA Scores');
    expect(page.eyebrow).toBe('Basketball coverage');
    expect(page.keywords).toBe(
      'NBA scores, WNBA scores, NBA G League scores, NBA Summer League scores, NCAA men’s basketball, NCAA women’s basketball, NBL scores, FIBA World Cup scores, Olympic basketball, live basketball scores, basketball fixtures, basketball results',
    );
    // A noindex flag here would remove the page from Google entirely.
    expect(page.indexable).not.toBe(false);
  });

  it('keeps the client-side head identical to the prerendered head', () => {
    // Two sources of truth, one page: if these drift, crawlers and visitors
    // get different titles/descriptions for the same URL.
    expect(meta.title).toBe(page.title);
    expect(meta.description).toBe(page.description);
    expect(meta.canonicalUrl).toBe(`${SITE_URL}/nba-scores`);
    expect(meta.canonicalUrl).toBe(`${SITE_URL}${page.path}`);
    // No robots override on the landing page means `index, follow`.
    expect(meta.robots).toBeUndefined();
  });

  it('keeps the three existing on-page internal links', () => {
    // Class B work may APPEND links; these three must never disappear.
    const hrefs = page.links.map((link) => link.href);
    expect(hrefs).toContain('/matches');
    expect(hrefs).toContain('/results');
    expect(hrefs).toContain('/football-live-scores');
  });

  it('stays in the sitemap at hourly / 0.8', () => {
    const xml = generateSitemap();
    const block = xml.match(/<url>\s*<loc>[^<]*\/nba-scores<\/loc>[\s\S]*?<\/url>/)?.[0];
    expect(block, '/nba-scores missing from the sitemap').toBeTruthy();
    expect(block).toContain('<changefreq>hourly</changefreq>');
    expect(block).toContain('<priority>0.8</priority>');
    expect(getIndexableSeoPages().some((entry) => entry.path === '/nba-scores')).toBe(true);
  });

  it('is still a declared, lazy route', () => {
    expect(routesSource).toContain('path: "nba-scores"');
    expect(routesSource).toMatch(/path:\s*"nba-scores",\s*element:\s*<LazyPage>/);
  });

  it('routes the page key through AppLayout so client navigation keeps the head', () => {
    // PATH_META maps the pathname to the seoMetaData key. If this mapping is
    // dropped, client-side navigation resets the head to the home defaults.
    expect(appLayoutSource).toContain("'/nba-scores': 'nbaScores'");
  });

  it('is still served from the prerendered document on Vercel', () => {
    const rewrites = vercelConfig.rewrites as { source: string; destination: string }[];
    expect(rewrites).toContainEqual({
      source: '/nba-scores',
      destination: '/nba-scores/index.html',
    });
  });
});

describe('/nba-scores Phase 3 additions (crawler-visible, approved)', () => {
  const page = SEO_PAGE_DEFINITIONS['/nba-scores'];

  it('carries the approved FAQ block, and nothing that would change the frozen head', () => {
    // Class B: additive only. The FAQ copy is part of what Google now reads,
    // so it is pinned here like the title and headings.
    const faqs = page.faqs ?? [];
    expect(faqs.length).toBeGreaterThanOrEqual(4);
    expect(faqs.length).toBeLessThanOrEqual(6);
    for (const faq of faqs) {
      expect(faq.question.length).toBeGreaterThan(10);
      expect(faq.answer.length).toBeGreaterThan(40);
    }
    expect(faqs.map((faq) => faq.question)).toEqual([
      'What time do NBA games start?',
      'Where can I find last night’s NBA scores?',
      'How often do NBA scores update?',
      'Can I see quarter-by-quarter NBA scores?',
      'What other basketball leagues does ScoreHub cover?',
    ]);
    // The frozen values next door must be untouched by the addition.
    expect(page.title).toBe('NBA Scores, Fixtures & Results | ScoreHub');
    expect(page.heading).toBe('NBA Scores');
    expect(page.path).toBe('/nba-scores');
    // 3.2 appended four links; the originals stay first and unchanged. Phase 4
    // appends the one NBA club hub, which is `/nba-scores`'s only route to a
    // `/team/*` page — without it the Lakers hub is linked from `/teams` alone.
    expect(page.links.map((link) => link.href)).toEqual([
      '/matches',
      '/results',
      '/football-live-scores',
      '/sport/basketball',
      '/streams',
      '/predictions',
      '/sports-news',
      '/team/los-angeles-lakers',
    ]);
  });

  it('appends the approved 3.2 internal links without losing the originals', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [basketball()], leaguesServed: 1 });
    renderNbaScores();

    await screen.findByRole('link', { name: /Sacramento Kings versus Utah Jazz/i });
    // The three frozen links are still on the page as links…
    for (const href of ['/matches', '/results', '/football-live-scores']) {
      expect(
        document.querySelector(`a[href="${href}"]`),
        `frozen internal link ${href} disappeared`,
      ).toBeTruthy();
    }
    // …and the four appended ones actually render as anchors too.
    for (const href of [
      '/sport/basketball',
      '/streams',
      '/predictions',
      '/sports-news',
      '/team/los-angeles-lakers',
    ]) {
      expect(
        document.querySelector(`a[href="${href}"]`),
        `appended internal link ${href} did not render`,
      ).toBeTruthy();
    }
  });

  it('renders the FAQ block on the page with a jump-bar target', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [basketball()], leaguesServed: 1 });
    renderNbaScores();

    await screen.findByRole('link', { name: /Sacramento Kings versus Utah Jazz/i });
    const heading = screen.getByRole('heading', {
      level: 2,
      name: 'Frequently asked questions',
    });
    expect(heading).toBeTruthy();
    expect(screen.getByText('Can I see quarter-by-quarter NBA scores?')).toBeTruthy();

    // The section is a real jump target on the enhanced page.
    const section = document.getElementById('landing-faq');
    expect(section).toBeTruthy();
    expect(section!.getAttribute('tabindex')).toBe('-1');
    expect(
      screen.getByRole('navigation', { name: 'Jump to section' }).textContent,
    ).toContain('FAQs');
  });

  it('adds FAQPage to the client-side JSON-LD graph without touching the other nodes', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderNbaScores();
    await waitFor(() => expect(document.getElementById('scorehub-seo-jsonld')).toBeTruthy());

    const script = document.getElementById('scorehub-seo-jsonld')!;
    const graph = JSON.parse(script.textContent!)['@graph'] as Array<Record<string, unknown>>;
    const types = graph.map((node) => node['@type']);
    for (const type of ['Organization', 'WebSite', 'CollectionPage', 'BreadcrumbList']) {
      expect(types).toContain(type);
    }
    const faqNode = graph.find((node) => node['@type'] === 'FAQPage');
    expect(faqNode, 'FAQPage node missing from the JSON-LD graph').toBeTruthy();
    expect(faqNode!['@id']).toBe(`${SITE_URL}/nba-scores#faq`);
    const questions = (faqNode!.mainEntity as Array<Record<string, unknown>>).map(
      (entry) => entry.name,
    );
    expect(questions).toEqual((page.faqs ?? []).map((faq) => faq.question));
  });
});

describe('/nba-scores page rendering', () => {
  it('renders exactly one H1 with the frozen heading text', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderNbaScores();

    await waitFor(() => {
      const headings = screen.getAllByRole('heading', { level: 1 });
      expect(headings).toHaveLength(1);
      expect(headings[0].textContent).toBe('NBA Scores');
    });
    expect(screen.getByText('Basketball coverage')).toBeTruthy();
  });

  it('keeps the basketball browser and basketball news headings', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderNbaScores();

    expect(
      await screen.findByRole('heading', { level: 2, name: /^Basketball matches$/i }),
    ).toBeTruthy();
    expect(await screen.findByRole('heading', { level: 2, name: /^NBA News$/i })).toBeTruthy();
  });

  it('shows live basketball matches and never another sport’s', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        basketball(),
        basketball({
          id: 9102,
          sport: 'soccer',
          league: 'La Liga',
          homeTeam: 'Real Madrid',
          awayTeam: 'Barcelona',
        }),
      ],
      leaguesServed: 2,
    });
    renderNbaScores();

    const card = await screen.findByRole('link', {
      name: /View match centre for Sacramento Kings versus Utah Jazz/i,
    });
    expect(card.getAttribute('href')).toBe('/match/9101');
    expect(screen.queryByText('Real Madrid')).toBeNull();
  });

  it('labels the seeded basketball fallback as demo data', async () => {
    // ESPN answering empty must never present fabricated NBA scores as live.
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderNbaScores();

    const card = await screen.findByRole('link', {
      name: /View match centre for Los Angeles Lakers versus Boston Celtics/i,
    });
    expect(card).toBeTruthy();
    expect(screen.getByText('Demo data — live feed unavailable')).toBeTruthy();
  });
});

/**
 * Phase 1 of BASKETBALL_PAGE_UPGRADE_ROADMAP.md: every assertion here is
 * crawler-invisible. If one of them starts changing the prerendered document,
 * `scripts/check-nba-seo.mjs` fails the build first.
 */
describe('/nba-scores Phase 1 upgrades (crawler-invisible)', () => {
  it('lists an empty board honestly instead of seeding scores', async () => {
    // ESPN is healthy (another sport's board carried rows) but basketball has
    // nothing listed: that is a real answer, not an excuse for demo scores.
    fetchEspnMock.mockResolvedValue({
      matches: [
        basketball({
          id: 9300,
          sport: 'soccer',
          league: 'La Liga',
          homeTeam: 'Real Madrid',
          awayTeam: 'Barcelona',
        }),
      ],
      leaguesServed: 1,
    });
    renderNbaScores();

    expect(await screen.findByText('No Basketball games right now')).toBeTruthy();
    expect(screen.queryByText('Demo data — live feed unavailable')).toBeNull();
    expect(
      screen.queryByRole('link', { name: /Los Angeles Lakers versus Boston Celtics/i }),
    ).toBeNull();
  });

  it('shows how fresh the feed is, with the live count', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [basketball()], leaguesServed: 1 });
    renderNbaScores();

    await screen.findByRole('link', { name: /Sacramento Kings versus Utah Jazz/i });
    expect(screen.getByText(/Updated just now/)).toBeTruthy();
    expect(screen.getByText(/1 live/)).toBeTruthy();
  });

  it('keeps the H1 and gives the mobile jump nav real anchors', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [basketball()], leaguesServed: 1 });
    renderNbaScores();

    await screen.findByRole('link', { name: /Sacramento Kings versus Utah Jazz/i });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('NBA Scores');

    expect(screen.getByRole('navigation', { name: 'Jump to section' })).toBeTruthy();
    // Every chip target exists and can take focus after the jump.
    for (const id of ['landing-matches', 'landing-news', 'landing-links']) {
      const section = document.getElementById(id);
      expect(section, `missing jump target #${id}`).toBeTruthy();
      expect(section!.getAttribute('tabindex')).toBe('-1');
    }
  });

  it('moves between the status tabs with the keyboard', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [basketball()], leaguesServed: 1 });
    renderNbaScores();

    await screen.findByRole('link', { name: /Sacramento Kings versus Utah Jazz/i });
    const all = screen.getByRole('tab', { name: /^All · / });
    fireEvent.keyDown(all, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: /^Live · / }).getAttribute('aria-selected')).toBe('true');
  });
});
