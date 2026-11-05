// The league sections on the search landing pages: the table under the board
// and, on the NFL page, the stat leaders rail beside it.
//
// `/nfl-scores` promises "every team's record across the full schedule" and
// `/nba-scores` sells NBA coverage; until now neither page showed a record —
// the table lived on `/matches`, a navigation away from the URL a search visit
// lands on. This pins the wiring: the section is mounted on the pages whose
// competition publishes a table, it follows the selected competition chip, and
// it never invents a row when the feed has none.
//
// Deliberately NOT covered here: `/college-basketball-scores`, whose feed
// splits ~350 teams across roughly thirty conference tables. A picker that long
// is worse than no table, so that page keeps its leaders + news sections only.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { fetchEspnMatches, fetchEspnSlateWindow } from '@/app/services/espnMatches';
import { fetchBasketballMatchesViaServer } from '@/app/services/basketballMatches';
import { fetchLeagueGroups, type ConferenceGroup } from '@/app/services/espnStandings';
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
  return { ...actual, fetchLeagueGroups: vi.fn() };
});

const standingsMock = vi.mocked(fetchLeagueGroups);
const basketballMock = vi.mocked(fetchBasketballMatchesViaServer);

/**
 * The leaders table reads `/api/leaders`. Stubbed here so these cases stay
 * offline and fast; the endpoint has its own suite (`tests/api/leaders/index.test.ts`)
 * and the component has its own (`LeagueLeaders.test.tsx`).
 */
function stubLeaders(players: Array<{ name: string; display: string }> = [{ name: 'Jordan Love', display: '2246' }]) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (!url.includes('/api/leaders')) {
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const stat = new URL(url, 'https://scorehub.test').searchParams.get('stat') ?? 'passingYards';
    return new Response(
      JSON.stringify({
        league: 'nfl',
        name: 'NFL',
        sport: 'football',
        stat,
        label: 'YDS',
        players: players.map((player) => ({
          name: player.name,
          headshot: null,
          position: 'QB',
          team: 'Green Bay Packers',
          team_logo: null,
          display: player.display,
        })),
        available: ['passingYards', 'rushingYards'],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });
  return calls;
}

function row(team: string, abbr: string, overrides: Record<string, unknown> = {}) {
  return {
    rank: 1,
    team,
    shortName: team,
    abbr,
    played: 9,
    won: 7,
    drawn: 0,
    lost: 2,
    gf: 220,
    ga: 180,
    gd: 40,
    points: 0,
    ...overrides,
  };
}

const NFL_TABLE: ConferenceGroup[] = [
  { name: 'AFC', table: { seasonLabel: 'NFL', rows: [row('Kansas City Chiefs', 'KC')] } },
  { name: 'NFC', table: { seasonLabel: 'NFL', rows: [row('Detroit Lions', 'DET')] } },
];

const NBA_TABLE: ConferenceGroup[] = [
  {
    name: 'Eastern Conference',
    table: { seasonLabel: 'NBA', rows: [row('Boston Celtics', 'BOS', { pct: 0.875 })] },
  },
  {
    name: 'Western Conference',
    table: { seasonLabel: 'NBA', rows: [row('Denver Nuggets', 'DEN', { pct: 0.75 })] },
  },
];

const WNBA_TABLE: ConferenceGroup[] = [
  { name: 'WNBA', table: { seasonLabel: 'WNBA', rows: [row('Las Vegas Aces', 'LV')] } },
];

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

/**
 * The standings section, or a failure.
 *
 * Queries are scoped to it on purpose: the board and the seeded news rail also
 * name these clubs, so a document-wide `getByText('Kansas City Chiefs')` finds
 * the wrong element (or three of them) and proves nothing about the table.
 */
function standingsSection(): HTMLElement {
  const section = document.getElementById('landing-standings');
  if (!section) throw new Error('#landing-standings is not on the page');
  return section;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SportsLandingPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  standingsMock.mockReset();
  basketballMock.mockResolvedValue({ matches: [basketball()], leaguesServed: 1 });
  stubLeaders();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // The leaders hook shares one short-lived cache between callers, so a case
  // must never inherit the previous case's payload.
  clearLeadersCache();
  vi.clearAllMocks();
});

describe('NFL standings on /nfl-scores', () => {
  it('shows the AFC/NFC table under the board, from the feed', async () => {
    standingsMock.mockResolvedValue(NFL_TABLE);
    renderAt('/nfl-scores');

    expect(await screen.findByRole('heading', { level: 2, name: 'NFL standings' })).toBeTruthy();
    const section = within(standingsSection());
    expect(await section.findByText('Kansas City Chiefs')).toBeTruthy();

    // Group names are the feed's own.
    const picker = screen.getByRole('group', { name: 'Standings group' });
    expect(within(picker).getByRole('button', { name: 'AFC' })).toBeTruthy();
    fireEvent.click(within(picker).getByRole('button', { name: 'NFC' }));
    expect(await section.findByText('Detroit Lions')).toBeTruthy();

    // It asks ESPN for the NFL's table, once, and not for another league's.
    const asked = standingsMock.mock.calls.map(([ref]) => `${ref.sportPath}/${ref.slug}`);
    expect(asked).toEqual(['football/nfl']);
  });

  it('is a real jump target on the enhanced page', async () => {
    standingsMock.mockResolvedValue(NFL_TABLE);
    renderAt('/nfl-scores');

    await within(standingsSection()).findByText('Kansas City Chiefs');
    const section = document.getElementById('landing-standings');
    expect(section).toBeTruthy();
    expect(section!.getAttribute('tabindex')).toBe('-1');
    expect(
      screen.getByRole('navigation', { name: 'Jump to section' }).textContent,
    ).toContain('Standings');
  });

  it('carries the passing/rushing stat leaders under the table', async () => {
    standingsMock.mockResolvedValue(NFL_TABLE);
    const calls = stubLeaders();
    renderAt('/nfl-scores');

    expect(await screen.findByRole('heading', { name: 'NFL League Leaders' })).toBeTruthy();
    expect(await screen.findByText('Jordan Love')).toBeTruthy();
    // It is a jump target on the enhanced page, and the query names the NFL.
    expect(screen.getByRole('navigation', { name: 'Jump to section' }).textContent).toContain('Leaders');
    expect(document.getElementById('landing-leaders')).toBeTruthy();
    expect(calls.some((url) => url.includes('league=nfl'))).toBe(true);
    // The football tabs are offered, not the basketball ones.
    expect(screen.getByRole('tab', { name: 'Pass yds' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'PPG' })).toBeNull();
  });

  it('says the table is unavailable rather than seeding one', async () => {
    standingsMock.mockResolvedValue(null);
    renderAt('/nfl-scores');

    expect(await screen.findByText(/The NFL table is not available right now/)).toBeTruthy();
    const section = within(standingsSection());
    expect(section.queryByText('Kansas City Chiefs')).toBeNull();
    expect(section.queryByRole('table')).toBeNull();
  });
});

describe('standings on the basketball pages', () => {
  it('shows the NBA’s conference table on /nba-scores', async () => {
    standingsMock.mockResolvedValue(NBA_TABLE);
    renderAt('/nba-scores');

    expect(await screen.findByRole('heading', { level: 2, name: 'NBA standings' })).toBeTruthy();
    expect(await within(standingsSection()).findByText('Boston Celtics')).toBeTruthy();
    expect(standingsMock.mock.calls[0][0]).toMatchObject({ slug: 'nba' });
  });

  it('follows the WNBA chip, because that is what the board is showing', async () => {
    standingsMock.mockImplementation(async (ref) => (ref.slug === 'wnba' ? WNBA_TABLE : NBA_TABLE));
    basketballMock.mockResolvedValue({
      matches: [
        basketball(),
        basketball({
          id: 9502,
          league: 'WNBA',
          homeTeam: 'Las Vegas Aces',
          awayTeam: 'New York Liberty',
          homeAbbr: 'LV',
          awayAbbr: 'NY',
        }),
      ],
      leaguesServed: 2,
    });
    renderAt('/nba-scores');

    await within(standingsSection()).findByText('Boston Celtics');
    const wnbaChip = await screen.findByRole('button', { name: /^WNBA · / });
    fireEvent.click(wnbaChip);

    expect(await screen.findByRole('heading', { level: 2, name: 'WNBA standings' })).toBeTruthy();
    expect(await within(standingsSection()).findByText('Las Vegas Aces')).toBeTruthy();
    expect(standingsMock.mock.calls.at(-1)?.[0]).toMatchObject({ slug: 'wnba' });
  });

  it('keeps the page’s own league when the chip has no table of its own', async () => {
    standingsMock.mockResolvedValue(NBA_TABLE);
    basketballMock.mockResolvedValue({
      matches: [
        basketball(),
        basketball({
          id: 9503,
          league: 'NBA G League',
          homeTeam: 'Rio Grande Valley Vipers',
          awayTeam: 'Austin Spurs',
        }),
      ],
      leaguesServed: 2,
    });
    renderAt('/nba-scores');

    await within(standingsSection()).findByText('Boston Celtics');
    const gleague = await screen.findByRole('button', { name: /^G League · / });
    fireEvent.click(gleague);

    // The heading still names the competition the table belongs to, so nothing
    // is mislabelled and the jump bar's Standings target never goes dead.
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 2, name: 'NBA standings' })).toBeTruthy(),
    );
    expect(document.getElementById('landing-standings')).toBeTruthy();
  });

  it('shows the WNBA’s own table on /wnba-scores', async () => {
    standingsMock.mockResolvedValue(WNBA_TABLE);
    renderAt('/wnba-scores');

    expect(await screen.findByRole('heading', { level: 2, name: 'WNBA standings' })).toBeTruthy();
    expect(await within(standingsSection()).findByText('Las Vegas Aces')).toBeTruthy();
    expect(standingsMock.mock.calls[0][0]).toMatchObject({ slug: 'wnba' });
  });
});

describe('pages without a published table', () => {
  it('leaves the college page to its leaders and news', async () => {
    standingsMock.mockResolvedValue(null);
    renderAt('/college-basketball-scores');

    // No table section is mounted at all — an empty frame would be worse than
    // none, and ~30 conference tables is not a page.
    expect(screen.queryByRole('heading', { level: 2, name: /standings/i })).toBeNull();
    expect(document.getElementById('landing-standings')).toBeNull();
    expect(standingsMock).not.toHaveBeenCalled();
  });
});
