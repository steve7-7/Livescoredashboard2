/**
 * Guard for the Phase 4.2 college basketball landing page (`/college-basketball-scores`).
 *
 * This is a NEW URL, so the rules are the strict ones from roadmap §5 Phase 4:
 *   - unique title / description / H1, distinct from `/nba-scores`
 *   - prerendered, served by an explicit Vercel rewrite, lazy-routed
 *   - flips `indexable` only after its prerendered file has been checked; the
 *     sitemap follows `indexable` (pinned below)
 *   - the board and news show college basketball only, never NBA, WNBA or other sports
 *
 * Value pins are deliberate: changing any of them is a roadmap decision.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { fetchBasketballMatchesViaServer } from '@/app/services/basketballMatches';
import type { LiveMatch } from '@/app/data/sportsData';
import { SEO_PAGE_DEFINITIONS, getIndexableSeoPages } from '@/utils/seoPages';
import { SITE_URL } from '@/utils/siteUrl';
import { seoMetaData } from '@/utils/seoMeta';
import { generateSitemap } from '@/utils/sitemapGenerator';
import routesSource from '@/app/routes.tsx?raw';
import appLayoutSource from '@/app/components/sports/AppLayout.tsx?raw';
import footerSource from '@/app/components/sports/Footer.tsx?raw';
import vercelConfig from '../../../vercel.json';
import { SportsLandingPage } from './SportsLandingPage';

vi.mock('@/app/services/basketballMatches', () => ({
  fetchBasketballMatchesViaServer: vi.fn(),
}));

vi.mock('@/app/services/streamMatches', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/streamMatches')>(
    '@/app/services/streamMatches',
  );
  return { ...actual, fetchStreamListingMatches: vi.fn().mockResolvedValue([]) };
});

vi.mock('@/app/services/matchOdds', () => ({
  fetchOdds: vi.fn(async () => ({
    success: false,
    bookmaker: '',
    oddsType: 'prematch',
    matches: [],
    error: 'mocked',
  })),
}));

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
    id: 9401,
    sport: 'basketball',
    league: 'College Basketball',
    homeTeam: 'Duke Blue Devils',
    awayTeam: 'North Carolina Tar Heels',
    homeScore: 77,
    awayScore: 80,
    time: '2nd Half 2:10',
    status: 'live',
    kickoffAt: '2026-10-09T00:30:00.000Z',
    homeColor: '#000000',
    awayColor: '#86CEFA',
    homeAbbr: 'DUKE',
    awayAbbr: 'UNC',
    ...overrides,
  };
}

function renderWnbaScores() {
  return render(
    <MemoryRouter initialEntries={['/college-basketball-scores']}>
      <SportsLandingPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('/college-basketball-scores definition (Phase 4.2, new URL)', () => {
  const page = SEO_PAGE_DEFINITIONS['/college-basketball-scores'];
  const nba = SEO_PAGE_DEFINITIONS['/nba-scores'];
  const wnba = SEO_PAGE_DEFINITIONS['/wnba-scores'];

  it('is declared with the pinned path, key and H1', () => {
    expect(page).toBeTruthy();
    expect(page.path).toBe('/college-basketball-scores');
    expect(page.key).toBe('collegeBasketballScores');
    expect(page.heading).toBe('College Basketball Scores');
  });

  it('has a title and description distinct from the NBA page', () => {
    expect(page.title).toBe('College Basketball Scores — NCAA Men’s & Women’s Hoops | ScoreHub');
    expect(page.title).not.toBe(nba.title);
    expect(page.title).not.toBe(wnba.title);
    expect(page.description).not.toBe(nba.description);
    expect(page.description).not.toBe(wnba.description);
    expect(page.heading).not.toBe(nba.heading);
    expect(page.heading).not.toBe(wnba.heading);
  });

  it('is indexable and in the sitemap', () => {
    // Flipped after the launch deploy: the prerendered file was checked and
    // carried a FAQ block. Flipping this back to `false` re-hides the page.
    expect(page.indexable).not.toBe(false);
    expect(getIndexableSeoPages().map((p) => p.path)).toContain('/college-basketball-scores');
    expect(generateSitemap()).toContain('/college-basketball-scores');
  });

  it('links to the NBA page and the basketball hub, both of which exist', () => {
    const hrefs = (page.links ?? []).map((link) => link.href);
    expect(hrefs).toContain('/nba-scores');
    expect(hrefs).toContain('/wnba-scores');
    expect(hrefs).toContain('/sport/basketball');
    for (const href of hrefs) {
      expect(href.startsWith('/')).toBe(true);
    }
  });

  it('is served from the prerendered document on Vercel', () => {
    const rewrites = vercelConfig.rewrites as { source: string; destination: string }[];
    expect(rewrites).toContainEqual({
      source: '/college-basketball-scores',
      destination: '/college-basketball-scores/index.html',
    });
  });

  it('is a declared, lazy route and its head is routed through AppLayout', () => {
    expect(routesSource).toMatch(/\{ path: "college-basketball-scores", element: <LazyPage><SportsLandingPage \/><\/LazyPage> \}/);
    expect(appLayoutSource).toContain("'/college-basketball-scores': 'collegeBasketballScores'");
  });

  it('has a client head that matches the prerendered head', () => {
    const meta = seoMetaData.collegeBasketballScores;
    expect(meta.title).toBe(page.title);
    expect(meta.description).toBe(page.description);
    expect(meta.canonicalUrl).toBe(`${SITE_URL}/college-basketball-scores`);
  });

  it('is reachable from the footer', () => {
    expect(footerSource).toContain("'College Basketball': '/college-basketball-scores'");
  });
});

describe('/college-basketball-scores page rendering', () => {
  it('shows college basketball matches and never NBA, WNBA or other sports', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        basketball(),
        basketball({
          id: 9402,
          league: 'NBA',
          homeTeam: 'Sacramento Kings',
          awayTeam: 'Utah Jazz',
        }),
        basketball({
          id: 9403,
          league: 'WNBA',
          homeTeam: 'Las Vegas Aces',
          awayTeam: 'New York Liberty',
        }),
        basketball({
          id: 9404,
          sport: 'soccer',
          league: 'La Liga',
          homeTeam: 'Real Madrid',
          awayTeam: 'Barcelona',
        }),
      ],
      leaguesServed: 3,
    });
    renderWnbaScores();

    const card = await screen.findByRole('link', {
      name: /View match centre for Duke Blue Devils versus North Carolina Tar Heels/i,
    });
    expect(card.getAttribute('href')).toBe('/match/9401');
    expect(screen.queryByText('Sacramento Kings')).toBeNull();
    expect(screen.queryByText('Las Vegas Aces')).toBeNull();
    expect(screen.queryByText('Real Madrid')).toBeNull();
  });

  it('renders exactly one H1 with the pinned heading', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderWnbaScores();

    const headings = await screen.findAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toBe('College Basketball Scores');
  });

  it('lists an empty board honestly instead of seeding scores', async () => {
    // ESPN is healthy (another sport's board carried rows) but college basketball has nothing
    // listed: that is a real answer, not an excuse for demo scores.
    fetchEspnMock.mockResolvedValue({
      matches: [
        basketball({
          id: 9405,
          sport: 'soccer',
          league: 'La Liga',
          homeTeam: 'Real Madrid',
          awayTeam: 'Barcelona',
        }),
      ],
      leaguesServed: 1,
    });
    renderWnbaScores();

    // The enhanced landing page says the board is empty, rather than showing
    // NBA or demo rows. (The empty copy is sport-level: "No Basketball games".)
    expect(await screen.findByText('No Basketball games right now')).toBeTruthy();
    expect(screen.queryByText('Demo data — live feed unavailable')).toBeNull();
    expect(screen.queryByText('Real Madrid')).toBeNull();
  });
});
