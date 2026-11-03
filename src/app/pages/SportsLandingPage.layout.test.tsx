// The three-column basketball layout: competition directory on the left,
// live board in the middle, player rail on the right.
//
// The rule this file exists to pin: the layout change is layout only. The
// directory offers only competitions that are actually on the board, tapping one
// moves the board and the leaders together (they share one selection), the rail
// reads the same `/api/leaders` table as the section below it, and the pages
// that did not opt in (`/nfl-scores`, college) render the old single-column
// markup — no empty rail, no second navigation landmark.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { fetchEspnMatches, fetchEspnSlateWindow } from '@/app/services/espnMatches';
import { fetchBasketballMatchesViaServer } from '@/app/services/basketballMatches';
import { fetchLeagueGroups } from '@/app/services/espnStandings';
import type { LiveMatch } from '@/app/data/sportsData';
import { clearLeadersCache } from '@/app/hooks/useLeagueLeaders';
import { SportsLandingPage } from './SportsLandingPage';

vi.mock('@/app/services/espnMatches', () => ({
  fetchEspnMatches: vi.fn(async () => ({ matches: [], source: 'no-events' })),
  fetchEspnSlateWindow: vi.fn(async () => ({ matches: [], daysQueried: [] })),
}));

vi.mock('@/app/services/basketballMatches', () => ({
  fetchBasketballMatchesViaServer: vi.fn(async () => ({ matches: [], leaguesServed: 0 })),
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
  fetchEspnNews: vi.fn(async () => ({ articles: [], leaguesServed: 0 })),
  ESPN_NEWS_LEAGUES_BY_SPORT: {
    soccer: [],
    basketball: [],
    football: [],
    baseball: [],
    hockey: [],
    tennis: [],
  },
}));

vi.mock('@/app/services/espnStandings', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/espnStandings')>(
    '@/app/services/espnStandings',
  );
  return { ...actual, fetchLeagueGroups: vi.fn(async () => []) };
});

const basketballMock = vi.mocked(fetchBasketballMatchesViaServer);
void fetchEspnMatches;
void fetchEspnSlateWindow;
void fetchLeagueGroups;

/**
 * `/api/leaders` answering for whichever league was asked for. The rail and the
 * leaders table both read it, so the payload has to name the league it served
 * (the rail prints that name) and echo the stat it was asked for.
 */
function stubLeaders() {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (!url.includes('/api/leaders')) {
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const params = new URL(url, 'https://scorehub.test').searchParams;
    const league = params.get('league') ?? 'nba';
    const stat = params.get('stat') ?? 'points';
    const names: Record<string, string> = {
      nba: 'Luka Doncic',
      wnba: 'A’ja Wilson',
      ncaam: 'Cooper Flagg',
    };
    return new Response(
      JSON.stringify({
        league,
        name: league === 'nba' ? 'NBA' : league === 'wnba' ? 'WNBA' : 'NCAA Men',
        sport: 'basketball',
        stat,
        label: stat === 'points' ? 'PPG' : stat.toUpperCase(),
        players: [
          {
            name: names[league] ?? 'Leader',
            headshot: null,
            position: 'F',
            team: 'Somewhere',
            team_logo: null,
            display: '30.1',
          },
        ],
        available: ['points', 'rebounds', 'assists'],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });
  return calls;
}

function basketball(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 9501,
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

const BOARD: LiveMatch[] = [
  basketball({ id: 9501, league: 'NBA' }),
  basketball({
    id: 9502,
    league: 'WNBA',
    homeTeam: 'Las Vegas Aces',
    awayTeam: 'New York Liberty',
    homeAbbr: 'LV',
    awayAbbr: 'NY',
  }),
  basketball({
    id: 9503,
    league: 'NCAA Men’s Basketball',
    homeTeam: 'Duke Blue Devils',
    awayTeam: 'Kansas Jayhawks',
    homeAbbr: 'DUKE',
    awayAbbr: 'KU',
  }),
];

function directory(): HTMLElement | null {
  return screen.queryByRole('navigation', { name: 'Basketball competitions' });
}

/** The directory appears with the board, so wait for it before asserting. */
async function findDirectory(): Promise<HTMLElement> {
  return screen.findByRole('navigation', { name: 'Basketball competitions' });
}

function spotlight(): HTMLElement | null {
  return screen.queryByTestId('player-spotlight');
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SportsLandingPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  basketballMock.mockResolvedValue({ matches: BOARD, leaguesServed: 3 });
  stubLeaders();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearLeadersCache();
});

describe('basketball landing layout', () => {
  it('puts the competition directory beside the board on /nba-scores', async () => {
    renderAt('/nba-scores');

    const nav = await findDirectory();
    // Exactly one navigation landmark — a desktop copy plus a phone copy would
    // break this (and every `getByRole('navigation')` on the page).
    expect(screen.getAllByRole('navigation', { name: 'Basketball competitions' })).toHaveLength(1);

    // The directory describes the board it sits next to.
    expect(within(nav).getByRole('button', { name: /^NBA — 1 game/ })).toBeTruthy();
    expect(within(nav).getByRole('button', { name: /^WNBA — 1 game/ })).toBeTruthy();
    expect(within(nav).getByRole('button', { name: /^Men’s College — 1 game/ })).toBeTruthy();
  });

  it('offers only competitions that have games on the board', async () => {
    // A board with no WNBA game must not offer a WNBA link that filters to
    // nothing — the same rule the chip strip follows.
    basketballMock.mockResolvedValue({ matches: [BOARD[0]], leaguesServed: 1 });
    renderAt('/nba-scores');

    const nav = await findDirectory();
    expect(within(nav).getByRole('button', { name: /^NBA/ })).toBeTruthy();
    expect(within(nav).queryByRole('button', { name: /^WNBA/ })).toBeNull();
  });

  it('moves the board and the players together when a competition is picked', async () => {
    renderAt('/nba-scores');

    const rail = spotlight();
    expect(rail).toBeTruthy();
    // The page's own competition leads the rail.
    expect(await within(rail!).findByText('Luka Doncic')).toBeTruthy();

    fireEvent.click(within(directory()!).getByRole('button', { name: /^WNBA/ }));

    // The board narrows to the WNBA game…
    await waitFor(() => {
      expect(screen.queryByText('Duke Blue Devils')).toBeNull();
    });
    expect(screen.getByText('Las Vegas Aces')).toBeTruthy();

    // …and the rail follows the same selection rather than staying on the NBA.
    expect(await within(spotlight()!).findByText('A’ja Wilson')).toBeTruthy();
    expect(within(spotlight()!).queryByText('Luka Doncic')).toBeNull();
  });

  it('moves the directory when the chip strip is used instead', async () => {
    // The selection is shared, so it works in both directions: picking a
    // competition from the strip above the board lights up the same entry in
    // the directory and moves the player rail with it.
    renderAt('/nba-scores');

    const nav = await findDirectory();
    const strip = within(screen.getByTestId('league-layout'))
      .getAllByRole('button', { name: /^WNBA/ })
      .filter((button) => !nav.contains(button));
    expect(strip).toHaveLength(1);

    fireEvent.click(strip[0]);

    await waitFor(() =>
      expect(within(nav).getByRole('button', { name: /^WNBA/ }).getAttribute('aria-pressed')).toBe('true'),
    );
    expect(await within(spotlight()!).findByText('A’ja Wilson')).toBeTruthy();
  });

  it('carries the same three-column layout on /wnba-scores', async () => {
    renderAt('/wnba-scores');

    expect(await findDirectory()).toBeTruthy();
    const rail = spotlight();
    expect(rail).toBeTruthy();
    expect(await within(rail!).findByText('A’ja Wilson')).toBeTruthy();
  });

  it('leaves pages that did not opt in exactly as they were', async () => {
    // /nfl-scores and the college page share this component; they get the bare
    // board, with no rail and no directory.
    const { unmount } = renderAt('/nfl-scores');
    // The board has painted before the absence is asserted, so "no directory"
    // means "this page never renders one", not "matches have not loaded yet".
    await waitFor(() => expect(document.body.textContent).toContain('NFL'));
    expect(directory()).toBeNull();
    expect(spotlight()).toBeNull();
    unmount();

    cleanup();
    clearLeadersCache();
    basketballMock.mockResolvedValue({ matches: [BOARD[2]], leaguesServed: 1 });
    renderAt('/college-basketball-scores');
    expect(await screen.findByText('Duke Blue Devils')).toBeTruthy();
    expect(directory()).toBeNull();
    expect(spotlight()).toBeNull();
  });

  it('does not leave an empty directory column when the feed has no games', async () => {
    basketballMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderAt('/nba-scores');

    const layout = screen.getByTestId('league-layout');
    // Board + player rail, and no directory column standing empty beside them.
    expect(directory()).toBeNull();
    expect(layout.children).toHaveLength(2);
    expect(layout.className).not.toContain('212px');
  });

  it('shows the rail’s heading even before the leaders land', async () => {
    renderAt('/nba-scores');
    const rail = spotlight();
    expect(rail).toBeTruthy();
    expect(within(rail!).getByRole('heading', { name: /player details/i })).toBeTruthy();
  });
});
