import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { fetchEspnMatches, fetchEspnSlateWindow } from '@/app/services/espnMatches';
import { fetchBasketballMatchesViaServer } from '@/app/services/basketballMatches';
import { fetchEspnNews } from '@/app/services/espnNews';
import { LiveMatch } from '@/app/data/sportsData';
import { SportsLandingPage } from './SportsLandingPage';

vi.mock('@/app/services/espnMatches', () => ({
  fetchEspnMatches: vi.fn(),
  // The NFL page reads the surrounding days too; empty by default so every
  // other case keeps exactly the rows its own mock returned.
  fetchEspnSlateWindow: vi.fn(async () => ({ matches: [], daysQueried: [] })),
}));

// The stream-listing supplement is a separate quota-limited product; keep the
// page tests offline with an empty listing.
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

// The per-sport news section below the matches; empty league sets keep the
// hook on seeded headlines so these tests stay offline.
vi.mock('@/app/services/espnNews', () => ({
  fetchEspnNews: vi.fn(async () => ({ articles: [], leaguesServed: 0 })),
  ESPN_NEWS_LEAGUES_BY_SPORT: {
    soccer: [],
    basketball: [
      { path: 'basketball/nba', slug: 'nba', code: 'NBA', label: 'NBA' },
      { path: 'basketball/wnba', slug: 'wnba', code: 'WNBA', label: 'WNBA' },
    ],
    football: [],
    baseball: [],
    hockey: [],
    tennis: [],
  },
}));

vi.mock('@/app/services/basketballMatches', () => ({
  fetchBasketballMatchesViaServer: vi.fn(),
}));
const fetchBasketballMock = vi.mocked(fetchBasketballMatchesViaServer);
const fetchEspnMock = vi.mocked(fetchEspnMatches);
const fetchSlateWindowMock = vi.mocked(fetchEspnSlateWindow);
const fetchNewsMock = vi.mocked(fetchEspnNews);

function live(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 9001,
    sport: 'hockey',
    league: 'NHL',
    homeTeam: 'Edmonton Oilers',
    awayTeam: 'Colorado Avalanche',
    homeScore: 3,
    awayScore: 2,
    time: 'P3 12:00',
    status: 'live',
    kickoffAt: '2026-09-20T16:30:00.000Z',
    homeColor: '#FF4C00',
    awayColor: '#6F263D',
    homeAbbr: 'EDM',
    awayAbbr: 'COL',
    ...overrides,
  };
}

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
  // clearAllMocks keeps implementations, so a case that filled the slate
  // window would otherwise leak its rows into every case after it.
  fetchSlateWindowMock.mockResolvedValue({ matches: [], daysQueried: [] });
});

describe('SportsLandingPage match cards', () => {
  it('shows loading before explicitly labelled sample cards appear', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderAt('/football-live-scores');

    expect(screen.getByText('Updating live data…')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Manchester City versus Liverpool/i })).toBeNull();
    const card = await screen.findByRole('link', {
      name: /View match centre for Manchester City versus Liverpool/i,
    });
    expect(screen.getByText('Demo data — live feed unavailable')).toBeTruthy();

    expect(card).toBeTruthy();
    expect(card.getAttribute('href')).toMatch(/^\/match\//);
  });

  it('replaces the seed snapshot with live feed matches filtered to the page sport', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live(),
        live({
          id: 9002,
          sport: 'basketball',
          league: 'NBA',
          homeTeam: 'Los Angeles Lakers',
          awayTeam: 'Boston Celtics',
        }),
      ],
      leaguesServed: 2,
    });
    renderAt('/nhl-scores');

    // The real feed must be the first result; never flash seed matches before it resolves.
    await waitFor(() => {
      const card = screen.getByRole('link', {
        name: /View match centre for Edmonton Oilers versus Colorado Avalanche/i,
      });
      expect(card.getAttribute('href')).toBe('/match/9001');
    });
    // The NBA match belongs to another page.
    expect(
      screen.queryByRole('link', { name: /Los Angeles Lakers versus Boston Celtics/i }),
    ).toBeNull();
  });

  it('keeps the seed snapshot when the live feed has nothing for the page sport', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({
          id: 9003,
          sport: 'soccer',
          league: 'La Liga',
          homeTeam: 'Real Madrid',
          awayTeam: 'Barcelona',
        }),
      ],
      leaguesServed: 1,
    });
    renderAt('/tennis-scores');

    // ESPN carries no tennis — the seeded tennis snapshot stays put.
    const card = await screen.findByRole('link', {
      name: /View match centre for C\. Alcaraz versus N\. Djokovic/i,
    });
    expect(card).toBeTruthy();
    expect(screen.queryByText(/Real Madrid/)).toBeNull();
  });

  it('shows NFL live-feed matches on the NFL page and excludes college football', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({
          id: 9005,
          sport: 'football',
          // The live feed stamps ESPN's full league name (scoreboard
          // leagues[0].name) — not the short "NFL" label the seeds use.
          league: 'National Football League',
          homeTeam: 'Kansas City Chiefs',
          awayTeam: 'Buffalo Bills',
          homeAbbr: 'KC',
          awayAbbr: 'BUF',
        }),
        live({
          id: 9006,
          sport: 'football',
          league: 'College Football',
          homeTeam: 'Georgia Bulldogs',
          awayTeam: 'Alabama Crimson Tide',
          homeAbbr: 'UGA',
          awayAbbr: 'ALA',
        }),
      ],
      leaguesServed: 2,
    });
    renderAt('/nfl-scores');

    // No seed matchup appears while the real feed is loading.
    await waitFor(() => {
      const card = screen.getByRole('link', {
        name: /View match centre for Kansas City Chiefs versus Buffalo Bills/i,
      });
      expect(card.getAttribute('href')).toBe('/match/9005');
    });
    expect(
      screen.queryByRole('link', { name: /Georgia Bulldogs versus Alabama Crimson Tide/i }),
    ).toBeNull();
  });

  it('reads the surrounding days so the NFL page has finals and fixtures, not just today', async () => {
    // The board answers with the *current* slate. Around a Tuesday that holds
    // nothing but the next Sunday's games, so Finished is empty and the page
    // has less to show than it claims. The window fills both edges.
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 3 });
    fetchSlateWindowMock.mockResolvedValue({
      matches: [
        live({
          id: 9201,
          sport: 'football',
          league: 'National Football League',
          homeTeam: 'Kansas City Chiefs',
          awayTeam: 'Buffalo Bills',
          status: 'final',
          homeScore: 24,
          awayScore: 21,
          time: 'FT',
        }),
        live({
          id: 9202,
          sport: 'football',
          league: 'National Football League',
          homeTeam: 'Dallas Cowboys',
          awayTeam: 'Philadelphia Eagles',
          status: 'scheduled',
          homeScore: 0,
          awayScore: 0,
          time: '4:25 PM',
          kickoffAt: '2026-11-01T21:25:00.000Z',
        }),
      ],
      daysQueried: ['20261028', '20261101'],
    });

    renderAt('/nfl-scores');

    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: /View match centre for Kansas City Chiefs versus Buffalo Bills/i }),
      ).toBeTruthy(),
    );
    expect(
      screen.getByRole('link', { name: /View match centre for Dallas Cowboys versus Philadelphia Eagles/i }),
    ).toBeTruthy();
    // One league, and only its own days — never a fan-out over every league.
    expect(fetchSlateWindowMock).toHaveBeenCalledWith({
      leagues: [{ slug: 'football/nfl', sport: 'football', label: 'NFL' }],
      pastDays: 3,
      futureDays: 3,
    });
  });

  it('describes the rendered NFL slate in the client-side JSON-LD graph', async () => {
    // The prerendered document carries a build-time snapshot, but React
    // replaces that list the moment it mounts — markup left from the build
    // would describe games that are no longer on the page. The page re-emits
    // it from the rows it actually renders, and `setPageMeta` rebuilds the
    // whole graph, so this asserts the client graph really holds the node.
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({ id: 9005, sport: 'football', league: 'National Football League', homeTeam: 'Kansas City Chiefs', awayTeam: 'Buffalo Bills' }),
        live({ id: 9007, sport: 'football', league: 'National Football League', homeTeam: 'Dallas Cowboys', awayTeam: 'Philadelphia Eagles', status: 'final', time: 'Final', homeScore: 24, awayScore: 17 }),
      ],
      leaguesServed: 1,
    });
    renderAt('/nfl-scores');

    await waitFor(() => {
      const script = document.getElementById('scorehub-seo-jsonld');
      const graph = JSON.parse(script?.textContent ?? '{}')['@graph'] ?? [];
      const slate = graph.find((node: Record<string, unknown>) => node['@type'] === 'ItemList');
      expect(slate, 'ItemList node missing from the JSON-LD graph').toBeTruthy();
      const games = (slate.itemListElement as { item: Record<string, unknown> }[]).map(
        (entry) => entry.item,
      );
      expect(games.map((game) => game['@type'])).toEqual(['SportsEvent', 'SportsEvent']);
      expect(games.map((game) => game.name)).toContain(
        'Buffalo Bills at Kansas City Chiefs',
      );
      // A finished game is not advertised as scheduled.
      const eagles = games.find((game) => String(game.name).includes('Eagles'))!;
      expect(eagles.eventStatus).toBeUndefined();
      const chiefs = games.find((game) => String(game.name).includes('Chiefs'))!;
      expect(chiefs.eventStatus).toBe('https://schema.org/EventScheduled');
    });
  });

  it('leaves other landing pages without slate markup', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderAt('/nba-scores');

    await waitFor(() => expect(document.getElementById('scorehub-seo-jsonld')).toBeTruthy());
    const graph = JSON.parse(document.getElementById('scorehub-seo-jsonld')!.textContent!)['@graph'];
    expect(graph.some((node: Record<string, unknown>) => node['@type'] === 'ItemList')).toBe(false);
  });

  it('keeps the NFL list on screen when a keyword matches nothing there', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({
          id: 9301,
          sport: 'football',
          league: 'National Football League',
          homeTeam: 'Kansas City Chiefs',
          awayTeam: 'Buffalo Bills',
        }),
      ],
      leaguesServed: 1,
    });

    render(
      <MemoryRouter initialEntries={['/nfl-scores?q=lakers']}>
        <SportsLandingPage />
      </MemoryRouter>,
    );

    // The fixture stays: the page exists to show NFL games.
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: /View match centre for Kansas City Chiefs versus Buffalo Bills/i }),
      ).toBeTruthy(),
    );
    const note = screen.getByTestId('search-missed-note');
    expect(note.textContent).toContain('lakers');
  });

  it('finds the NFL from the word a visitor searches, not the feed label', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({
          id: 9401,
          sport: 'football',
          league: 'National Football League',
          homeTeam: 'Kansas City Chiefs',
          awayTeam: 'Buffalo Bills',
        }),
        live({
          id: 9402,
          sport: 'football',
          league: 'College Football',
          homeTeam: 'Georgia Bulldogs',
          awayTeam: 'Alabama Crimson Tide',
        }),
      ],
      leaguesServed: 2,
    });

    render(
      <MemoryRouter initialEntries={['/nfl-scores?q=nfl']}>
        <SportsLandingPage />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: /View match centre for Kansas City Chiefs versus Buffalo Bills/i }),
      ).toBeTruthy(),
    );
    expect(
      screen.queryByRole('link', { name: /Georgia Bulldogs versus Alabama Crimson Tide/i }),
    ).toBeNull();
  });

  it('says the NFL slate is empty rather than seeding scores on the landing page', async () => {
    // `/nfl-scores` is the site's biggest search landing page, so most of its
    // visits arrive from Google. When the feed answers healthily but has no NFL
    // rows (between slates, off-season), the page says so. It must not dress
    // the demo slate up as the week's games.
    fetchEspnMock.mockResolvedValue({
      matches: [live({ id: 9101, sport: 'hockey', league: 'NHL' })],
      leaguesServed: 2,
    });
    renderAt('/nfl-scores');

    expect(await screen.findByText(/No Football games right now/)).toBeTruthy();
    expect(screen.queryByText('Demo data — live feed unavailable')).toBeNull();
    // No seeded game card either — the club-link block may name a club, but the
    // board itself must not invent a fixture.
    expect(screen.queryByRole('link', { name: /View match centre for/i })).toBeNull();
  });

  it('leads the NFL board with an honest empty state instead of a guess', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderAt('/nfl-scores');

    // A failed feed is different: the demo slate is allowed, but only while
    // saying plainly that it is demo data.
    expect(await screen.findByText('Demo data — live feed unavailable')).toBeTruthy();
  });

  it('treats live NFL rows as live — whatever label the feed stamps them with', async () => {
    // Regression: the page used to filter with `league === 'NFL'`, which the
    // real feed ("National Football League") never matched — so the NFL page
    // silently stayed on its demo fallback during live games.
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({
          id: 9020,
          sport: 'football',
          league: 'National Football League',
          homeTeam: 'Kansas City Chiefs',
          awayTeam: 'Buffalo Bills',
          homeAbbr: 'KC',
          awayAbbr: 'BUF',
        }),
        live({
          id: 9021,
          sport: 'football',
          league: 'NFL',
          homeTeam: 'Dallas Cowboys',
          awayTeam: 'Philadelphia Eagles',
          homeAbbr: 'DAL',
          awayAbbr: 'PHI',
        }),
      ],
      leaguesServed: 2,
    });
    renderAt('/nfl-scores');

    await waitFor(() => {
      expect(
        screen.getByRole('link', { name: /View match centre for Kansas City Chiefs versus Buffalo Bills/i }),
      ).toBeTruthy();
    });
    expect(
      screen.getByRole('link', { name: /View match centre for Dallas Cowboys versus Philadelphia Eagles/i }),
    ).toBeTruthy();
    // Live rows must not be replaced by the seeded demo slate (e.g. 49ers–Seahawks).
    // Assert the *card*, not the club name: since the NFL club hubs exist, the
    // page links to "San Francisco 49ers headlines…" in its relations block, and
    // a bare name match would now fail for the wrong reason.
    expect(
      screen.queryByRole('link', { name: /View match centre for San Francisco 49ers versus/i }),
    ).toBeNull();
  });

  it('labels scheduled live-feed matches as upcoming instead of live', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({
          id: 9004,
          sport: 'baseball',
          league: 'MLB',
          homeTeam: 'Chicago Cubs',
          awayTeam: 'St. Louis Cardinals',
          homeAbbr: 'CHC',
          awayAbbr: 'STL',
          homeScore: 0,
          awayScore: 0,
          time: '19:05 ET',
          status: 'scheduled',
        }),
      ],
      leaguesServed: 1,
    });
    renderAt('/mlb-scores');

    const card = await screen.findByRole('link', {
      name: /View match centre for Chicago Cubs versus St. Louis Cardinals/i,
    });
    expect(card.textContent).toContain('Upcoming');
    expect(card.textContent).not.toContain('Live');
  });
});

/**
 * The basketball landing page carries three competitions at once, so its rows
 * are chipped and its news rail is pinned to NBA stories (the heading says so).
 */
describe('SportsLandingPage basketball depth', () => {
  const nba = live({
    id: 9201,
    sport: 'basketball',
    league: 'NBA',
    homeTeam: 'Boston Celtics',
    awayTeam: 'New York Knicks',
    homeScore: 0,
    awayScore: 0,
    status: 'scheduled',
    time: '7:30 PM',
    scheduleDate: 'Oct 22',
    homeRecord: '2-0',
    awayRecord: '1-1',
    homeForm: 'WWLWW',
    awayForm: 'LLWLL',
  });
  const wnba = live({
    id: 9202,
    sport: 'basketball',
    league: 'WNBA',
    homeTeam: 'Las Vegas Aces',
    awayTeam: 'New York Liberty',
    homeScore: 84,
    awayScore: 79,
    status: 'final',
    time: 'FT',
    homePeriods: [20, 22, 20, 22],
    awayPeriods: [18, 21, 19, 21],
  });
  const college = live({
    id: 9203,
    sport: 'basketball',
    league: "NCAA Men's Basketball",
    homeTeam: 'Duke Blue Devils',
    awayTeam: 'Kansas Jayhawks',
    homeScore: 0,
    awayScore: 0,
    status: 'scheduled',
    time: '9:00 PM',
    scheduleDate: 'Nov 12',
  });

  it('offers NBA / WNBA / Men\'s College chips over one basketball list', async () => {
    fetchBasketballMock.mockResolvedValue({ matches: [nba, wnba, college], leaguesServed: 3 });
    renderAt('/nba-scores');

    const group = await screen.findByRole('group', { name: 'Filter by Basketball competition' });
    expect(within(group).getByRole('button', { name: 'NBA · 1' })).toBeDefined();
    expect(within(group).getByRole('button', { name: 'WNBA · 1' })).toBeDefined();
    expect(within(group).getByRole('button', { name: "Men’s College · 1" })).toBeDefined();

    fireEvent.click(within(group).getByRole('button', { name: 'WNBA · 1' }));
    expect(await screen.findByRole('link', { name: /Las Vegas Aces versus New York Liberty/i })).toBeDefined();
    expect(screen.queryByRole('link', { name: /Boston Celtics versus New York Knicks/i })).toBeNull();
  });

  it('drops a non-NBA story from the NBA-headed news rail', async () => {
    fetchBasketballMock.mockResolvedValue({ matches: [nba], leaguesServed: 1 });
    fetchNewsMock.mockResolvedValue({
      articles: [
        {
          id: 9301,
          title: 'Celtics rest starters before the opener',
          excerpt: 'Boston manages its rotation.',
          image: 'https://cdn.example/nba.jpg',
          category: 'NBA',
          author: 'ESPN',
          time: '20 minutes ago',
          readTime: '2 min read',
          url: 'https://www.espn.com/nba/story/_/id/9301',
          leagueCode: 'NBA',
          league: 'NBA',
        },
        {
          id: 9302,
          title: 'Aces clinch the top seed',
          excerpt: 'Las Vegas rolls into the playoffs.',
          image: 'https://cdn.example/wnba.jpg',
          category: 'WNBA',
          author: 'ESPN',
          time: '1 hour ago',
          readTime: '2 min read',
          url: 'https://www.espn.com/wnba/story/_/id/9302',
          leagueCode: 'WNBA',
          league: 'WNBA',
        },
      ],
      leaguesServed: 2,
    });
    renderAt('/nba-scores');

    expect(
      await screen.findByRole('link', { name: 'Read "Celtics rest starters before the opener"' }),
    ).toBeDefined();
    // "NBA News" must never carry a WNBA headline.
    expect(screen.queryByRole('link', { name: 'Read "Aces clinch the top seed"' })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'NBA News' })).toBeDefined();
  });
});
