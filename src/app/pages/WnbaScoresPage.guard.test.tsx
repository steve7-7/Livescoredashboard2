/**
 * Guard for the Phase 4.1 WNBA landing page (`/wnba-scores`).
 *
 * This is a NEW URL, so the rules are the strict ones from roadmap §5 Phase 4:
 *   - unique title / description / H1, distinct from `/nba-scores`
 *   - prerendered, served by an explicit Vercel rewrite, lazy-routed
 *   - flips `indexable` only after its prerendered file has been checked; the
 *     sitemap follows `indexable` (pinned below)
 *   - the board and news show WNBA only, never NBA or other sports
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
    id: 9301,
    sport: 'basketball',
    league: 'WNBA',
    homeTeam: 'Las Vegas Aces',
    awayTeam: 'New York Liberty',
    homeScore: 77,
    awayScore: 80,
    time: 'Q4 2:10',
    status: 'live',
    kickoffAt: '2026-10-09T00:30:00.000Z',
    homeColor: '#000000',
    awayColor: '#86CEFA',
    homeAbbr: 'LV',
    awayAbbr: 'NY',
    ...overrides,
  };
}

function renderWnbaScores() {
  return render(
    <MemoryRouter initialEntries={['/wnba-scores']}>
      <SportsLandingPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('/wnba-scores definition (Phase 4.1, new URL)', () => {
  const page = SEO_PAGE_DEFINITIONS['/wnba-scores'];
  const nba = SEO_PAGE_DEFINITIONS['/nba-scores'];

  it('is declared with the pinned path, key and H1', () => {
    expect(page).toBeTruthy();
    expect(page.path).toBe('/wnba-scores');
    expect(page.key).toBe('wnbaScores');
    expect(page.heading).toBe('WNBA Scores');
  });

  it('has a title and description distinct from the NBA page', () => {
    expect(page.title).toBe('WNBA Scores, Fixtures & Results | ScoreHub');
    expect(page.title).not.toBe(nba.title);
    expect(page.description).not.toBe(nba.description);
    expect(page.heading).not.toBe(nba.heading);
  });

  it('is indexable and in the sitemap', () => {
    // Flipped after the launch deploy: the prerendered file was checked and
    // carried a FAQ block. Flipping this back to `false` re-hides the page.
    expect(page.indexable).not.toBe(false);
    expect(getIndexableSeoPages().map((p) => p.path)).toContain('/wnba-scores');
    expect(generateSitemap()).toContain('/wnba-scores');
  });

  it('links to the NBA page and the basketball hub, both of which exist', () => {
    const hrefs = (page.links ?? []).map((link) => link.href);
    expect(hrefs).toContain('/nba-scores');
    expect(hrefs).toContain('/sport/basketball');
    for (const href of hrefs) {
      expect(href.startsWith('/')).toBe(true);
    }
  });

  it('is served from the prerendered document on Vercel', () => {
    const rewrites = vercelConfig.rewrites as { source: string; destination: string }[];
    expect(rewrites).toContainEqual({
      source: '/wnba-scores',
      destination: '/wnba-scores/index.html',
    });
  });

  it('is a declared, lazy route and its head is routed through AppLayout', () => {
    expect(routesSource).toMatch(/\{ path: "wnba-scores", element: <LazyPage><SportsLandingPage \/><\/LazyPage> \}/);
    expect(appLayoutSource).toContain("'/wnba-scores': 'wnbaScores'");
  });

  it('has a client head that matches the prerendered head', () => {
    const meta = seoMetaData.wnbaScores;
    expect(meta.title).toBe(page.title);
    expect(meta.description).toBe(page.description);
    expect(meta.canonicalUrl).toBe(`${SITE_URL}/wnba-scores`);
  });

  it('is reachable from the footer', () => {
    expect(footerSource).toContain("WNBA: '/wnba-scores'");
  });
});

describe('/wnba-scores page rendering', () => {
  it('shows WNBA matches and never NBA or other sports', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        basketball(),
        basketball({
          id: 9302,
          league: 'NBA',
          homeTeam: 'Sacramento Kings',
          awayTeam: 'Utah Jazz',
        }),
        basketball({
          id: 9303,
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
      name: /View match centre for Las Vegas Aces versus New York Liberty/i,
    });
    expect(card.getAttribute('href')).toBe('/match/9301');
    expect(screen.queryByText('Sacramento Kings')).toBeNull();
    expect(screen.queryByText('Real Madrid')).toBeNull();
  });

  it('renders exactly one H1 with the pinned heading', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderWnbaScores();

    const headings = await screen.findAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toBe('WNBA Scores');
  });

  it('lists an empty board honestly instead of seeding scores', async () => {
    // ESPN is healthy (another sport's board carried rows) but WNBA has nothing
    // listed: that is a real answer, not an excuse for demo scores.
    fetchEspnMock.mockResolvedValue({
      matches: [
        basketball({
          id: 9304,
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
