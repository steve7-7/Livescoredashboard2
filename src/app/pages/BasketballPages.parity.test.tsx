/**
 * One basketball page, three covers.
 *
 * `/nba-scores`, `/wnba-scores` and `/college-basketball-scores` are separate
 * URLs with separate heads, but a visitor moving between NBA, WNBA and college
 * coverage should not be moving between three different layouts. This test
 * pins the skeleton they share — heading, competition chips, stat leaders,
 * jump bar, news, FAQ, exits — and the one thing that must stay different:
 * each page's board is still its own competition's.
 *
 * The guard tests next to each page pin its SEO surface. This one pins the
 * parity, so a section added to one page and forgotten on the others fails
 * here rather than being noticed by eye months later.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { fetchBasketballMatchesViaServer } from '@/app/services/basketballMatches';
import type { LiveMatch } from '@/app/data/sportsData';
import { SportsLandingPage } from './SportsLandingPage';

vi.mock('@/app/services/basketballMatches', () => ({
  fetchBasketballMatchesViaServer: vi.fn(),
}));

// The stream-listing supplement is a separate quota-limited product; keep these
// tests offline with an empty listing.
vi.mock('@/app/services/streamMatches', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/streamMatches')>(
    '@/app/services/streamMatches',
  );
  return { ...actual, fetchStreamListingMatches: vi.fn().mockResolvedValue([]) };
});

// The browser's odds hook polls an edge function; odds have their own tests.
vi.mock('@/app/services/matchOdds', () => ({
  fetchOdds: vi.fn(async () => ({
    success: false,
    bookmaker: '',
    oddsType: 'prematch',
    matches: [],
    error: 'mocked',
  })),
}));

// An empty league set keeps the news rail on its seeded headlines, so each page
// still renders the heading its filter names.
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

const fetchBasketballMock = vi.mocked(fetchBasketballMatchesViaServer);

function basketball(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 9401,
    sport: 'basketball',
    league: 'NBA',
    homeTeam: 'Boston Celtics',
    awayTeam: 'Miami Heat',
    homeScore: 88,
    awayScore: 84,
    time: 'Q3 4:02',
    status: 'live',
    kickoffAt: '2026-10-20T23:30:00.000Z',
    homeColor: '#007A33',
    awayColor: '#98002E',
    homeAbbr: 'BOS',
    awayAbbr: 'MIA',
    ...overrides,
  };
}

/** One row per competition, so every page has something in its own scope. */
const FEED = {
  matches: [
    basketball({ id: 9401, league: 'NBA' }),
    basketball({
      id: 9402,
      league: 'WNBA',
      homeTeam: 'Las Vegas Aces',
      awayTeam: 'New York Liberty',
      homeAbbr: 'LV',
      awayAbbr: 'NY',
      homeColor: '#000000',
      awayColor: '#86CEFA',
    }),
    basketball({
      id: 9403,
      league: 'NCAA Men’s Basketball',
      homeTeam: 'Duke Blue Devils',
      awayTeam: 'North Carolina Tar Heels',
      homeAbbr: 'DUKE',
      awayAbbr: 'UNC',
    }),
    basketball({
      id: 9404,
      league: 'NCAA Women’s Basketball',
      homeTeam: 'South Carolina Gamecocks',
      awayTeam: 'Iowa Hawkeyes',
      homeAbbr: 'SC',
      awayAbbr: 'IOWA',
    }),
  ],
  leaguesServed: 4,
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SportsLandingPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fetchBasketballMock.mockResolvedValue(FEED);
});

fetchBasketballMock.mockResolvedValue(FEED);

const PAGES = [
  { path: '/nba-scores', heading: 'NBA Scores', news: 'NBA News', leaders: 'NBA League Leaders' },
  { path: '/wnba-scores', heading: 'WNBA Scores', news: 'WNBA News', leaders: 'WNBA League Leaders' },
  {
    path: '/college-basketball-scores',
    heading: 'College Basketball Scores',
    news: 'College Basketball News',
    leaders: 'NCAA Men League Leaders',
  },
];

describe('every basketball landing page carries the same skeleton', () => {
  for (const page of PAGES) {
    it(`${page.path} renders heading, chips, leaders, jump bar, news and FAQ`, async () => {
      renderAt(page.path);

      // The H1 the page is defined by.
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(page.heading);

      // Competition chips — the same component on all three pages. It lists the
      // competitions the feed actually has for this page's scope.
      await screen.findByRole('group', { name: 'Filter by Basketball competition' });

      // Stat leaders, named for this page's league.
      const leaders = document.getElementById('landing-leaders');
      expect(leaders, 'stat leaders section is missing').toBeTruthy();
      expect(screen.getByRole('heading', { name: page.leaders })).toBeTruthy();

      // The phone jump bar reaches every section, leaders included.
      const jump = screen.getByRole('navigation', { name: 'Jump to section' }).textContent ?? '';
      for (const label of ['Matches', 'Leaders', 'News', 'FAQs', 'More']) {
        expect(jump, `jump bar is missing "${label}"`).toContain(label);
      }

      // News and the FAQ block.
      expect(screen.getByRole('heading', { level: 2, name: page.news })).toBeTruthy();
      expect(
        screen.getByRole('heading', { level: 2, name: 'Frequently asked questions' }),
      ).toBeTruthy();
      expect(screen.getByRole('heading', { level: 2, name: 'More from ScoreHub' })).toBeTruthy();
    });
  }
});

describe('the chips stay inside each page’s scope', () => {
  const chipLabels = () =>
    Array.from(
      screen.getByRole('group', { name: 'Filter by Basketball competition' }).querySelectorAll('button'),
    ).map((button) => button.textContent ?? '');

  it('offers every competition on the NBA page, which covers them all', async () => {
    renderAt('/nba-scores');
    await screen.findByRole('group', { name: 'Filter by Basketball competition' });
    const labels = chipLabels().join(' | ');
    for (const league of ['NBA', 'WNBA', 'Men’s College', 'Women’s College']) {
      expect(labels).toContain(league);
    }
  });

  it('offers only the WNBA on the WNBA page', async () => {
    renderAt('/wnba-scores');
    await screen.findByRole('group', { name: 'Filter by Basketball competition' });
    // The board is WNBA-only, so a chip for another competition could only ever
    // lead to an empty view. (The WNBA chip's label contains "NBA", so compare
    // the whole list rather than a substring.)
    expect(chipLabels()).toEqual(['WNBA · 1']);
  });

  it('offers both college competitions on the college page', async () => {
    renderAt('/college-basketball-scores');
    await screen.findByRole('group', { name: 'Filter by Basketball competition' });
    const labels = chipLabels().join(' | ');
    expect(labels).toContain('Men’s College');
    expect(labels).toContain('Women’s College');
  });
});

describe('the leaders table follows the selected competition', () => {
  it('switches to NCAA Women when the college page picks that chip', async () => {
    renderAt('/college-basketball-scores');
    const women = await screen.findByRole('button', { name: /Women’s College/ });
    expect(screen.getByRole('heading', { name: 'NCAA Men League Leaders' })).toBeTruthy();

    fireEvent.click(women);

    // Same section, same place on the page — the table now answers the question
    // the list above it is answering.
    expect(document.getElementById('landing-leaders')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'NCAA Women League Leaders' })).toBeTruthy(),
    );
  });

  it('keeps the page’s own league when no chip is selected', async () => {
    renderAt('/wnba-scores');
    await screen.findByRole('group', { name: 'Filter by Basketball competition' });
    expect(screen.getByRole('heading', { name: 'WNBA League Leaders' })).toBeTruthy();
  });
});
