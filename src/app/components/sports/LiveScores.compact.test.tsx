import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import LiveScores from './LiveScores';
import { LiveMatch } from '@/app/data/sportsData';
import { WORLD_COUNTRIES } from '@/app/data/worldCountries';
import { formatKickoffTime, formatMatchDay } from '@/app/services/matchTime';

// The board's favoriting flows through the favorites context; stand in with
// an empty list plus a spy so star clicks are observable without a provider.
const favState = vi.hoisted(() => ({
  favorites: [] as string[],
  replaceFavorites: vi.fn<(next: string[]) => void>(),
}));
vi.mock('@/app/hooks/useFavoriteTeams', () => ({
  useFavoriteTeams: () => favState,
}));

// The dashboard shell's rails fetch headlines and settled wins; keep them
// quiet and deterministic in board tests.
vi.mock('@/app/components/sports/useNewsHook', () => ({
  useNews: () => ({ articles: [], source: 'espn-live', loading: false }),
}));
vi.mock('@/app/components/sports/useTransfersHook', () => ({
  useTransfers: () => ({ stories: [], source: 'empty', loading: false }),
}));
vi.mock('@/app/services/betigoloApi', () => ({
  getBetigoloHistory: async () => ({ data: null, error: null }),
  normalizeBetigoloResult: (row: unknown) => row,
}));
vi.mock('@/app/services/espnStandings', () => ({
  TABLE_LEAGUES: [{ sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' }],
  fetchLeagueTable: async () => ({ seasonLabel: '2025-26', rows: [] }),
}));
vi.mock('@/app/services/espnScorers', () => ({
  SCORER_LEAGUES: [{ sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' }],
  fetchTopScorers: async () => [],
}));

const desktopState = vi.hoisted(() => ({ enabled: false }));
vi.mock('@/app/hooks/useDesktopScoreboard', () => ({
  useDesktopScoreboard: () => desktopState.enabled,
}));
const summaryMock = vi.hoisted(() => vi.fn(() => ({
  state: 'unavailable', summary: null, error: null, refresh: async () => {},
})));
vi.mock('@/app/hooks/useEspnSummary', () => ({ useEspnSummary: summaryMock }));

function makeMatches(n: number): LiveMatch[] {
  return Array.from({ length: n }, (_, i) => ({
    id: 100 + i,
    sport: 'soccer' as const,
    league: 'Premier League',
    homeTeam: `Home ${i + 1}`,
    awayTeam: `Away ${i + 1}`,
    homeScore: i % 3,
    awayScore: i % 2,
    time: `${20 + i}'`,
    status: 'live' as const,
    homeColor: '#fff',
    awayColor: '#000',
    homeAbbr: `H${i + 1}`,
    awayAbbr: `A${i + 1}`,
  }))
    // Newest-first would interleave; keep it deterministic as given.
    .sort((a, b) => a.id - b.id);
}

function renderBoard() {
  const onMatchClick = vi.fn();
  const utils = render(
    <MemoryRouter>
      <LiveScores
        matches={makeMatches(10)}
        activeSport="all"
        searchQuery=""
        onMatchClick={onMatchClick}
      />
    </MemoryRouter>
  );
  return { onMatchClick, ...utils };
}

function makeHomepageMatch(overrides: Partial<LiveMatch>): LiveMatch {
  return {
    ...makeMatches(1)[0],
    ...overrides,
  };
}

beforeEach(() => {
  desktopState.enabled = false;
  summaryMock.mockClear();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  if (typeof globalThis.ResizeObserver === 'undefined') {
    class ResizeObserverMock implements ResizeObserver {
      constructor(_callback: ResizeObserverCallback) {}
      observe(_target: Element): void {}
      unobserve(_target: Element): void {}
      disconnect(): void {}
    }
    globalThis.ResizeObserver = ResizeObserverMock;
  }
});

afterEach(() => {
  cleanup();
  favState.replaceFavorites.mockClear();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('LiveScores — compact mobile board', () => {
  it('caps the phone list at six rows with a show-all control', () => {
    renderBoard();
    const list = screen.getByTestId('board-compact-list');
    expect(list.querySelectorAll('[role="button"]')).toHaveLength(6);
    expect(screen.getByRole('button', { name: 'Show all 10 matches' })).toBeTruthy();
  });

  it('expands and collapses without touching the card grid', () => {
    renderBoard();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 10 matches' }));
    expect(screen.getByTestId('board-compact-list').querySelectorAll('[role="button"]')).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.getByTestId('board-compact-list').querySelectorAll('[role="button"]')).toHaveLength(6);
    // The desktop card grid always shows everything; the cap is mobile copy.
    expect(screen.getByTestId('board-cards').children).toHaveLength(10);
  });

  it('collapses again when the visible set changes', () => {
    const { rerender } = renderBoard();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 10 matches' }));
    expect(screen.getByTestId('board-compact-list').querySelectorAll('[role="button"]')).toHaveLength(10);
    rerender(
      <MemoryRouter>
        <LiveScores
          matches={makeMatches(10)}
          activeSport="all"
          searchQuery="Home 3"
          onMatchClick={vi.fn()}
        />
      </MemoryRouter>
    );
    // Filtered result is small enough to fit uncapped — the expanded flag is
    // cleared so the next unfiltered load starts collapsed.
    expect(
      screen.queryByRole('button', { name: 'Show all 10 matches' })
    ).toBeNull();
  });

  it('finds a competition by the name visitors type, not the feed’s formal label', () => {
    // The dashboard narrows by substring over the published strings, so `nfl`
    // never matched "National Football League" and the board announced
    // "No matches found" while NFL games were in the feed.
    const rows: LiveMatch[] = [
      makeHomepageMatch({
        id: 501,
        sport: 'football',
        league: 'National Football League',
        homeTeam: 'Kansas City Chiefs',
        awayTeam: 'Buffalo Bills',
        homeAbbr: 'KC',
        awayAbbr: 'BUF',
      }),
      makeHomepageMatch({ id: 502, homeTeam: 'Home Nine', awayTeam: 'Away Nine' }),
    ];
    render(
      <MemoryRouter>
        <LiveScores matches={rows} activeSport="all" searchQuery="nfl" onMatchClick={vi.fn()} />
      </MemoryRouter>
    );
    expect(screen.getByTestId('board-compact-list').textContent).toContain('Kansas City Chiefs');
    expect(screen.getByTestId('board-compact-list').textContent).not.toContain('Home Nine');
  });

  it('rows open the match modal and keep favoriting one tap away', () => {
    const { onMatchClick } = renderBoard();
    const firstRow = screen.getByTestId('board-compact-list').querySelector('[role="button"]')!;
    expect(firstRow.textContent).toContain("20'");
    expect(firstRow.textContent).toContain('Home 1');
    expect(firstRow.textContent).toContain('0-0');
    expect(firstRow.textContent).toContain('Premier League');
    fireEvent.click(firstRow);
    expect(onMatchClick).toHaveBeenCalledTimes(1);

    // Enter key works too (rows are keyboard-operable).
    fireEvent.keyDown(firstRow, { key: 'Enter' });
    expect(onMatchClick).toHaveBeenCalledTimes(2);

    const favBtn = screen.getAllByRole('button', { name: 'Add to favorites' })[0];
    fireEvent.click(favBtn);
    expect(onMatchClick).toHaveBeenCalledTimes(2); // star tap must not open the modal
    // Favoriting follows both teams of the starred row.
    expect(favState.replaceFavorites).toHaveBeenCalledWith(['Home 1', 'Away 1']);
  });

  it('rows carry team crests and fall back to colored initials', () => {
    const rows = makeMatches(2).map((match, i) => ({
      ...match,
      id: 500 + i,
      homeLogo: 'https://example.com/home-crest.png',
      awayLogo: undefined,
      homeColor: '#123456',
    }));
    render(
      <MemoryRouter>
        <LiveScores matches={rows} activeSport="all" searchQuery="" onMatchClick={vi.fn()} />
      </MemoryRouter>
    );
    const firstRow = screen
      .getByTestId('board-compact-list')
      .querySelector('[role="button"]')!;
    const imgs = firstRow.querySelectorAll('img');
    // Home crest from the feed; the away side ships none, so no broken img.
    expect(imgs).toHaveLength(1);
    expect(imgs[0].getAttribute('src')).toBe('https://example.com/home-crest.png');
    expect(firstRow.textContent).toContain('A1'); // abbreviation chip fallback
  });

  it('renders the homepage as Live, Upcoming, Finished lists with countries A–Z in each group', () => {
    const matches = [
      makeHomepageMatch({ id: 601, status: 'final', league: 'Bundesliga', homeTeam: 'Finished Germany' }),
      makeHomepageMatch({
        id: 602,
        status: 'scheduled',
        league: 'La Liga',
        homeTeam: 'Upcoming Spain',
        kickoffAt: '2026-09-27T16:30:00Z',
      }),
      makeHomepageMatch({ id: 603, status: 'live', league: 'Bundesliga', homeTeam: 'Live Germany' }),
      makeHomepageMatch({ id: 607, status: 'live', league: 'Unlisted Cup', country: 'Albania', homeTeam: 'Live Albania' }),
      makeHomepageMatch({ id: 604, status: 'halftime', league: 'Premier League', homeTeam: 'Live England' }),
      makeHomepageMatch({ id: 605, status: 'scheduled', league: 'Premier League', homeTeam: 'Upcoming England' }),
      makeHomepageMatch({ id: 606, status: 'final', league: 'Ligue 1', homeTeam: 'Finished France' }),
    ];

    render(
      <MemoryRouter>
        <LiveScores
          matches={matches}
          activeSport="all"
          searchQuery=""
          onMatchClick={vi.fn()}
          presentation="homepage"
        />
      </MemoryRouter>
    );

    const list = screen.getByTestId('board-home-country-list');
    expect(screen.queryByTestId('board-cards')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Filter by country' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Filter by league' })).toBeTruthy();
    expect(
      Array.from(list.querySelectorAll('[data-testid^="home-section-"]')).map((section) => section.getAttribute('data-testid'))
    ).toEqual(['home-section-live', 'home-section-upcoming', 'home-section-finished']);
    expect(
      Array.from(list.querySelectorAll('[data-testid="home-country-group"]')).map((group) => group.getAttribute('data-country'))
    ).toEqual(['Albania', 'England', 'Germany', 'England', 'Spain', 'France', 'Germany']);
    expect(
      Array.from(list.querySelectorAll('[data-testid^="home-match-row-"]')).map((row) => row.textContent?.match(/(?:Live|Upcoming|Finished) (?:Albania|England|Germany|Spain|France)/)?.[0])
    ).toEqual([
      'Live Albania',
      'Live England',
      'Live Germany',
      'Upcoming England',
      'Upcoming Spain',
      'Finished France',
      'Finished Germany',
    ]);

    const upcomingSpainRow = screen.getByTestId('home-match-row-602');
    expect(upcomingSpainRow.textContent).toContain('Upcoming');
    expect(upcomingSpainRow.textContent).toContain(formatKickoffTime('2026-09-27T16:30:00Z'));
    expect(upcomingSpainRow.textContent).toContain(formatMatchDay('2026-09-27T16:30:00Z'));
    expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true');

    const navigation = screen.getByRole('navigation', { name: 'Jump to match status' });
    const liveSection = screen.getByTestId('home-section-live');
    const scrollSpy = vi.fn();
    liveSection.scrollIntoView = scrollSpy;
    fireEvent.click(within(navigation).getByRole('button', { name: 'Jump to Live Now section, 3 matches' }));
    expect(scrollSpy).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }));
    expect(within(navigation).getByRole('button', { name: 'Jump to Upcoming section, 2 matches' })).toBeTruthy();
    expect(within(navigation).getByRole('button', { name: 'Jump to Finished section, 2 matches' })).toBeTruthy();

    const liveEnglandGroup = liveSection.querySelector('[data-testid="home-country-group"][data-country="England"]') as HTMLElement;
    const upcomingEnglandGroup = screen
      .getByTestId('home-section-upcoming')
      .querySelector('[data-testid="home-country-group"][data-country="England"]') as HTMLElement;
    const collapseEngland = within(liveEnglandGroup).getByRole('button', { name: 'Collapse England matches in Live Now, 1 match' });
    const liveMatchesId = collapseEngland.getAttribute('aria-controls')!;

    fireEvent.click(collapseEngland);
    expect(collapseEngland.getAttribute('aria-expanded')).toBe('false');
    expect(collapseEngland.getAttribute('aria-label')).toBe('Expand England matches in Live Now, 1 match');
    expect(document.getElementById(liveMatchesId)?.hidden).toBe(true);
    expect(within(upcomingEnglandGroup).getByRole('button', { name: 'Collapse England matches in Upcoming, 1 match' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('wraps the homepage board in the dashboard shell — leagues | feed | widgets', () => {
    render(
      <MemoryRouter>
        <LiveScores
          matches={[
            makeHomepageMatch({ id: 901, status: 'live', homeTeam: 'Panel Live' }),
            makeHomepageMatch({ id: 902, status: 'scheduled', homeTeam: 'Panel Upcoming', time: '2:00 PM' }),
            makeHomepageMatch({ id: 903, status: 'final', homeTeam: 'Panel Finished' }),
          ]}
          activeSport="all"
          searchQuery=""
          onMatchClick={vi.fn()}
          presentation="homepage"
        />
      </MemoryRouter>
    );

    // At desktop width, predictions | feed | news become three columns.
    // Below desktop, the feed stays first and insight cards sit beneath it.
    const shell = screen.getByTestId('live-scores-dashboard');
    expect(shell.className).toContain('sm:grid-cols-2');
    expect(shell.className).toContain('lg:grid-cols-12');
    expect(within(shell).queryByRole('navigation', { name: 'Popular leagues' })).toBeNull();
    expect(within(shell).getByRole('heading', { name: 'Prediction Pulse' })).toBeTruthy();
    expect(within(shell).getByRole('heading', { name: 'Standings' })).toBeTruthy();
    expect(within(shell).getByRole('heading', { name: 'Top scorers' })).toBeTruthy();
    expect(within(shell).getByRole('heading', { name: 'Favorite teams' })).toBeTruthy();
    expect(within(shell).getByRole('heading', { name: 'Top headlines' })).toBeTruthy();
    expect(within(shell).getByRole('heading', { name: 'Transfers & team news' })).toBeTruthy();
    expect(within(shell).getByRole('heading', { name: 'Upcoming kickoffs' })).toBeTruthy();

    const [feedColumn, predictionsRail, newsRail] = Array.from(shell.children) as HTMLElement[];
    expect(feedColumn.className).toContain('order-1');
    expect(feedColumn.className).toContain('lg:order-2');
    expect(feedColumn.className).toContain('lg:col-span-6');
    expect(predictionsRail.className).toContain('order-2');
    expect(predictionsRail.className).toContain('lg:order-1');
    expect(predictionsRail.className).toContain('lg:col-span-3');
    expect(newsRail.className).toContain('order-3');
    expect(newsRail.className).toContain('lg:order-3');
    expect(newsRail.className).toContain('lg:col-span-3');
    expect((predictionsRail.firstElementChild as HTMLElement).className).toContain('lg:sticky');
    expect((predictionsRail.firstElementChild as HTMLElement).className).toContain('lg:h-[calc(100vh-6rem)]');
    expect((newsRail.firstElementChild as HTMLElement).className).toContain('lg:sticky');
    expect((newsRail.firstElementChild as HTMLElement).className).toContain('lg:h-[calc(100vh-6rem)]');
    expect(within(predictionsRail).getByRole('heading', { name: 'Standings' })).toBeTruthy();
    expect(within(predictionsRail).getByRole('heading', { name: 'Top scorers' })).toBeTruthy();
    expect(within(predictionsRail).getByRole('heading', { name: 'Favorite teams' })).toBeTruthy();
    expect(within(newsRail).getByRole('heading', { name: 'Transfers & team news' })).toBeTruthy();
    expect(within(newsRail).getByRole('heading', { name: 'Upcoming kickoffs' })).toBeTruthy();

    // The lifecycle feed stays in the center — panels stacked so the
    // home | score | away match cards always keep their full width.
    const liveSection = screen.getByTestId('home-section-live');
    const feed = liveSection.parentElement as HTMLElement;
    expect(feed.className).toContain('space-y-4');
    expect(feed.className).not.toContain('grid-cols-3');
    expect(Array.from(feed.children).map((child) => child.getAttribute('data-testid'))).toEqual([
      'home-section-live',
      'home-section-upcoming',
      'home-section-finished',
    ]);
  });

  it('caps each homepage panel at six rows on phones with a Show all control', () => {
    // Pin the phone viewport by shadowing window.matchMedia directly (the
    // hook reads window.matchMedia and treats "no matchMedia" as desktop).
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', {
      value: vi.fn(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
      writable: true,
      configurable: true,
    });

    render(
      <MemoryRouter>
        <LiveScores
          matches={makeMatches(10)}
          activeSport="all"
          searchQuery=""
          onMatchClick={vi.fn()}
          presentation="homepage"
        />
      </MemoryRouter>
    );

    const livePanel = screen.getByTestId('home-section-live');
    const rowCount = () => livePanel.querySelectorAll('[data-testid^="home-match-row-"]').length;
    expect(rowCount()).toBe(6);

    fireEvent.click(screen.getByRole('button', { name: 'Show all 10 matches' }));
    expect(screen.getByRole('button', { name: 'Show less' }).getAttribute('aria-expanded')).toBe('true');
    expect(rowCount()).toBe(10);

    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(rowCount()).toBe(6);
    Object.defineProperty(window, 'matchMedia', {
      value: originalMatchMedia,
      writable: true,
      configurable: true,
    });
  });

  it('lays homepage rows out as a home | score | away 3-column grid', () => {
    render(
      <MemoryRouter>
        <LiveScores
          matches={[
            makeHomepageMatch({
              id: 801,
              status: 'live',
              homeTeam: 'Grid Home',
              awayTeam: 'Grid Away',
              homeScore: 1,
              awayScore: 0,
              league: 'Premier League',
              country: 'England',
            }),
          ]}
          activeSport="all"
          searchQuery=""
          onMatchClick={vi.fn()}
          presentation="homepage"
        />
      </MemoryRouter>
    );

    const row = screen.getByTestId('home-match-row-801');
    const grid = row.querySelector('.grid-cols-\\[minmax\\(0\\,1fr\\)_auto_minmax\\(0\\,1fr\\)\\]') as HTMLElement;
    expect(grid).toBeTruthy();
    const [home, score, away] = Array.from(grid.children);
    // Equal flexible flanks around an auto-sized score column, so the score
    // can never overlap the team names on narrow phones…
    expect(grid.className).toContain('grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]');
    expect(score.className).toContain('min-w-[56px]');
    // …with each side anchored against the centered score.
    expect(home.className).toContain('justify-end');
    expect(away.className).toContain('justify-start');
    expect(home.textContent).toContain('Grid Home');
    expect(score.textContent).toContain('1 - 0');
    expect(away.textContent).toContain('Grid Away');
    const rowText = row.textContent ?? '';
    expect(rowText.indexOf('Grid Home')).toBeLessThan(rowText.indexOf('1 - 0'));
    expect(rowText.indexOf('1 - 0')).toBeLessThan(rowText.indexOf('Grid Away'));
    // Everything the row already carried is still on it.
    expect(row.textContent).toContain('Premier League');
    expect(row.querySelector('button[aria-label="Add to favorites"]')).toBeTruthy();
  });

  it('filters by country and league, then keeps pinned leagues as quick filters', async () => {
    const matches = [
      makeHomepageMatch({ id: 701, status: 'live', league: 'Premier League', country: 'England', homeTeam: 'English match' }),
      makeHomepageMatch({ id: 702, status: 'live', league: 'Bundesliga', country: 'Germany', homeTeam: 'German match' }),
      makeHomepageMatch({ id: 703, status: 'live', league: 'La Liga', country: 'Spain', homeTeam: 'Spanish match' }),
    ];
    const mount = () => render(
      <MemoryRouter>
        <LiveScores
          matches={matches}
          activeSport="all"
          searchQuery=""
          onMatchClick={vi.fn()}
          presentation="homepage"
        />
      </MemoryRouter>
    );

    mount();
    const list = screen.getByTestId('board-home-country-list');
    const countryFilter = screen.getByRole('combobox', { name: 'Filter by country' });
    const leagueFilter = screen.getByRole('combobox', { name: 'Filter by league' });
    expect(list.querySelectorAll('[data-testid^="home-match-row-"]')).toHaveLength(3);

    fireEvent.click(countryFilter);
    const countrySearch = screen.getByPlaceholderText('Search countries and regions…');
    const countryListbox = screen.getByRole('listbox', { name: 'Suggestions' });
    fireEvent.change(countrySearch, { target: { value: 'Kenya' } });
    const kenyaOption = within(countryListbox).getByRole('option', { name: /Kenya/ });
    expect(kenyaOption.querySelector('img')?.getAttribute('src')).toBe('https://flagcdn.com/w20/ke.png');
    expect(within(countryListbox).getAllByRole('option')).toHaveLength(1);

    fireEvent.change(countrySearch, { target: { value: '' } });
    const allCountryOptions = within(countryListbox).getAllByRole('option');
    expect(WORLD_COUNTRIES).toHaveLength(250);
    expect(allCountryOptions.length).toBeGreaterThanOrEqual(WORLD_COUNTRIES.length + 1);
    fireEvent.click(within(countryListbox).getByRole('option', { name: /Germany/ }));
    expect(list.querySelectorAll('[data-testid^="home-match-row-"]')).toHaveLength(1);
    expect(list.querySelector('[data-testid^="home-match-row-"]')?.textContent).toContain('German match');

    fireEvent.click(countryFilter);
    const resetListbox = screen.getByRole('listbox', { name: 'Suggestions' });
    fireEvent.click(within(resetListbox).getByRole('option', { name: /All countries/ }));
    fireEvent.change(leagueFilter, { target: { value: 'Bundesliga' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pin Bundesliga' }));
    expect(JSON.parse(localStorage.getItem('scorehub.pinned-leagues') ?? '[]')).toEqual(['Bundesliga']);

    cleanup();
    mount();
    const pinned = screen.getByRole('group', { name: 'Pinned league quick filters' });
    const pinnedLeagueFilter = within(pinned).getByRole('button', { name: 'Bundesliga' });
    fireEvent.click(pinnedLeagueFilter);
    expect(pinnedLeagueFilter.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('board-home-country-list').querySelectorAll('[data-testid^="home-match-row-"]')).toHaveLength(1);

    fireEvent.click(within(pinned).getByRole('button', { name: 'Unpin Bundesliga' }));
    expect(JSON.parse(localStorage.getItem('scorehub.pinned-leagues') ?? '[]')).toEqual([]);
    expect(screen.queryByRole('group', { name: 'Pinned league quick filters' })).toBeNull();
  }, 15_000);
});

describe('LiveScores — workspace layout', () => {
  function workspace(matches = makeMatches(3)) {
    return render(<MemoryRouter><LiveScores matches={matches} activeSport="all" searchQuery="" onMatchClick={vi.fn()} presentation="homepage" /></MemoryRouter>);
  }

  it('toggles focus mode, preserves scores and remembers the preference', () => {
    const view = workspace();
    const dashboard = screen.getByTestId('live-scores-dashboard');
    expect(dashboard.querySelectorAll('aside')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Focus mode' }));
    expect(dashboard.getAttribute('data-layout')).toBe('focus');
    expect(dashboard.querySelectorAll('aside')).toHaveLength(0);
    expect(screen.getByTestId('home-match-row-100')).toBeTruthy();
    expect(localStorage.getItem('scorehub.scoreboard.focus')).toBe('true');
    view.unmount();
    workspace();
    expect(screen.getByRole('button', { name: 'Focus mode' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Focus mode' }));
    expect(screen.getByTestId('live-scores-dashboard').querySelectorAll('aside')).toHaveLength(2);
  });

  it('keeps navigation and filter recovery available for empty results', () => {
    workspace();
    fireEvent.click(screen.getByRole('button', { name: 'Favorites' }));
    expect(screen.getByText('No matches found')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Jump to match status' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Favorites filter' }));
    expect(screen.getByTestId('home-match-row-100')).toBeTruthy();
  });

  it('still toggles focus when storage writes fail', () => {
    workspace();
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Focus mode' }));
      expect(screen.getByTestId('live-scores-dashboard').getAttribute('data-layout')).toBe('focus');
    } finally { storage.mockRestore(); }
  });
});


describe('LiveScores — desktop match preview', () => {
  function preview(matches = makeMatches(3), source = 'api-live') {
    const onMatchClick = vi.fn();
    const element = (next: LiveMatch[]) => <MemoryRouter><LiveScores matches={next} activeSport="all" searchQuery="" onMatchClick={onMatchClick} presentation="homepage" source={source} /></MemoryRouter>;
    const view = render(element(matches));
    return { ...view, onMatchClick, update: (next: LiveMatch[]) => view.rerender(element(next)) };
  }

  it('opens inline on desktop, follows refreshed scores, switches matches and restores focus on close', async () => {
    desktopState.enabled = true;
    const view = preview();
    const first = screen.getByTestId('home-match-row-100');
    fireEvent.click(first);
    const panel = await screen.findByRole('region', { name: 'Match preview' });
    expect(view.onMatchClick).not.toHaveBeenCalled();
    expect(first.getAttribute('aria-expanded')).toBe('true');
    view.update(makeMatches(3).map((match) => match.id === 100 ? { ...match, homeScore: 5 } : match));
    expect(within(panel).getByLabelText('Score: Home 1 5, Away 1 0')).toBeTruthy();
    fireEvent.click(screen.getByTestId('home-match-row-101'));
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Match preview' })).getByLabelText('Score: Home 2 1, Away 2 1')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Full Match Centre' }));
    expect(view.onMatchClick).toHaveBeenCalledWith(expect.objectContaining({ id: 101 }));
    fireEvent.keyDown(screen.getByRole('region', { name: 'Match preview' }), { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Match preview' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('home-match-row-101'));
    expect(screen.getByTestId('live-scores-dashboard').querySelectorAll('aside')).toHaveLength(2);
  });

  it('keeps the full-page flow below desktop width', () => {
    const view = preview();
    fireEvent.click(screen.getByTestId('home-match-row-100'));
    expect(view.onMatchClick).toHaveBeenCalledWith(expect.objectContaining({ id: 100 }));
    expect(screen.queryByLabelText('Selected match details')).toBeNull();
  });

  it('clears selection when the match disappears or the viewport shrinks', async () => {
    desktopState.enabled = true;
    const view = preview();
    fireEvent.click(screen.getByTestId('home-match-row-100'));
    await screen.findByRole('region', { name: 'Match preview' });
    view.update(makeMatches(3).slice(1));
    expect(screen.queryByLabelText('Selected match details')).toBeNull();
    fireEvent.click(screen.getByTestId('home-match-row-101'));
    await screen.findByRole('region', { name: 'Match preview' });
    desktopState.enabled = false;
    view.update(makeMatches(3));
    expect(screen.queryByLabelText('Selected match details')).toBeNull();
  });

  it('supports focus mode, follow controls and demo-safe sections', async () => {
    desktopState.enabled = true;
    preview(makeMatches(3), 'fallback-demo');
    fireEvent.click(screen.getByRole('button', { name: 'Focus mode' }));
    fireEvent.click(screen.getByTestId('home-match-row-100'));
    const panel = await screen.findByRole('region', { name: 'Match preview' });
    expect(screen.getByTestId('live-scores-dashboard').querySelectorAll('aside')).toHaveLength(1);
    expect(summaryMock).toHaveBeenLastCalledWith(expect.objectContaining({ id: 100 }), expect.objectContaining({ disabled: true }));
    fireEvent.click(within(panel).getByRole('button', { name: 'Follow teams' }));
    expect(favState.replaceFavorites).toHaveBeenCalled();
    fireEvent.click(within(panel).getByRole('button', { name: 'stats' }));
    expect(within(panel).getByText('Statistics unavailable')).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'lineups' }));
    expect(within(panel).getByText(/unavailable for demo fixtures/i)).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'Close match preview' }));
    expect(screen.getByTestId('live-scores-dashboard').querySelectorAll('aside')).toHaveLength(0);
  });
});

describe('LiveScores — pinned match tray', () => {
  function board(source = 'api-live') {
    const onMatchClick = vi.fn();
    const element = (matches: LiveMatch[], feedSource = source) => <MemoryRouter><LiveScores
      matches={matches} activeSport="all" searchQuery="" onMatchClick={onMatchClick}
      source={feedSource} presentation="homepage" /></MemoryRouter>;
    const view = render(element(makeMatches(5)));
    return { onMatchClick, update: (matches: LiveMatch[], feedSource?: string) => view.rerender(element(matches, feedSource)) };
  }
  const tray = () => screen.getByRole('region', { name: 'Pinned matches' });
  const pin = (id: number) => fireEvent.click(screen.getByRole('button', { name: `Pin match: Home ${id} vs Away ${id}` }));

  it('pins separately from favorites and match navigation, enforces the limit, and frees slots', () => {
    const view = board();
    for (let id = 1; id <= 4; id++) pin(id);
    expect(within(tray()).getAllByTestId('pinned-match-card')).toHaveLength(4);
    expect(favState.replaceFavorites).not.toHaveBeenCalled();
    expect(view.onMatchClick).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Pin match: Home 5 vs Away 5' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(tray()).getByRole('button', { name: 'Unpin Home 1 vs Away 1' }));
    pin(5);
    expect(within(tray()).getAllByTestId('pinned-match-card')).toHaveLength(4);
    fireEvent.click(within(tray()).getByRole('button', { name: 'Clear pins' }));
    expect(within(tray()).queryByTestId('pinned-match-card')).toBeNull();
  });

  it('keeps pins across filters and opens a filtered-out pinned match in the desktop preview', async () => {
    desktopState.enabled = true;
    board();
    pin(1);
    fireEvent.click(screen.getByRole('button', { name: 'Finished' }));
    expect(screen.getByText('No matches found')).toBeTruthy();
    fireEvent.click(within(tray()).getByRole('button', { name: 'Open pinned match: Home 1 vs Away 1' }));
    expect(await screen.findByRole('region', { name: 'Match preview' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Focus mode' }));
    expect(within(tray()).getAllByTestId('pinned-match-card')).toHaveLength(1);
  });

  it('uses current scores only and reports missing matches rather than keeping stale scores', () => {
    const view = board();
    pin(1);
    view.update(makeMatches(5).map((match) => match.id === 100 ? { ...match, homeScore: 9, status: 'final' } : match));
    expect(within(tray()).getByText('9–0')).toBeTruthy();
    expect(within(tray()).getByText('Finished')).toBeTruthy();
    view.update([]);
    expect(within(tray()).queryByText('9–0')).toBeNull();
    expect(within(tray()).getByText('Not in the current feed')).toBeTruthy();
    expect((within(tray()).getByRole('button', { name: 'Open pinned match: Home 1 vs Away 1' }) as HTMLButtonElement).disabled).toBe(true);
    view.update(makeMatches(5));
    fireEvent.click(within(tray()).getByRole('button', { name: 'Open pinned match: Home 1 vs Away 1' }));
    expect(view.onMatchClick).toHaveBeenCalledWith(expect.objectContaining({ id: 100, homeScore: 0 }));
  });

  it('never relabels demo pins as live or displays invented scores for upcoming matches', () => {
    const view = board('fallback-demo');
    pin(1);
    expect(within(tray()).getByText('Demo')).toBeTruthy();
    view.update(makeMatches(5), 'api-live');
    expect(within(tray()).getByText('Not in the current feed')).toBeTruthy();
    fireEvent.click(within(tray()).getByRole('button', { name: 'Clear pins' }));
    view.update(makeMatches(5).map((match) => ({ ...match, status: 'scheduled', time: '18:00' })), 'api-live');
    pin(1);
    expect(within(tray()).getByText('Upcoming')).toBeTruthy();
    expect(within(tray()).getByText('vs')).toBeTruthy();
    expect(within(tray()).getByText('18:00')).toBeTruthy();
  });
});

describe('LiveScores — row density', () => {
  it('changes row spacing without resetting pins, filters, focus mode or the selected match', async () => {
    desktopState.enabled = true;
    render(<MemoryRouter><LiveScores matches={makeMatches(3)} activeSport="all" searchQuery=""
      onMatchClick={vi.fn()} presentation="homepage" source="api-live" /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Pin match: Home 1 vs Away 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Focus mode' }));
    fireEvent.click(screen.getByTestId('home-match-row-100'));
    await screen.findByRole('region', { name: 'Match preview' });
    fireEvent.click(screen.getByRole('radio', { name: 'Comfortable' }));
    expect(screen.getByTestId('home-match-row-100').getAttribute('data-density')).toBe('comfortable');
    expect(screen.getByTestId('home-match-row-100').className).toContain('sm:py-5');
    expect(screen.getByTestId('live-scores-dashboard').getAttribute('data-layout')).toBe('focus');
    expect(screen.getByRole('region', { name: 'Match preview' })).toBeTruthy();
    expect(screen.getAllByTestId('pinned-match-card')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Finished' }));
    expect(screen.getByText('No matches found')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Compact' }));
    expect(screen.getByText('No matches found')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Finished' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByTestId('home-match-row-100').getAttribute('data-density')).toBe('compact');
    expect(screen.getByTestId('home-match-row-100').className).toContain('sm:py-3');
    const pinButton = screen.getByRole('button', { name: 'Unpin match: Home 1 vs Away 1' });
    expect(pinButton.className).toContain('min-h-11');
  });

  it('does not add dashboard density controls to the standard match board', () => {
    localStorage.setItem('scorehub.scoreboard.density', 'comfortable');
    renderBoard();
    expect(screen.queryByRole('radio', { name: 'Comfortable' })).toBeNull();
    expect(screen.getByTestId('board-compact-list').querySelector('[data-density]')).toBeNull();
  });
});

describe('LiveScores — grouping modes', () => {
  const changeGrouping = (value: string) => fireEvent.change(screen.getByRole('combobox', { name: 'Group matches' }), { target: { value } });
  function renderGrouped(matches = makeMatches(3)) {
    return render(<MemoryRouter><LiveScores matches={matches} activeSport="all" searchQuery=""
      onMatchClick={vi.fn()} presentation="homepage" source="api-live" /></MemoryRouter>);
  }

  it('groups by league with pinned leagues first and separates matching names across countries and sports', () => {
    localStorage.setItem('scorehub.pinned-leagues', JSON.stringify(['Z League']));
    renderGrouped([
      makeHomepageMatch({ id: 1, league: 'A League', country: 'England' }),
      makeHomepageMatch({ id: 2, league: 'Z League', country: 'Spain' }),
      makeHomepageMatch({ id: 3, league: 'A League', country: 'Kenya' }),
      makeHomepageMatch({ id: 4, league: 'A League', country: 'England', sport: 'basketball' }),
    ]);
    changeGrouping('league');
    const groups = screen.getAllByTestId('home-league-group');
    expect(groups).toHaveLength(4);
    expect(groups[0].getAttribute('data-group-label')).toBe('Z League · Spain · soccer');
    expect(new Set(groups.map((group) => group.getAttribute('data-group-label'))).size).toBe(4);
    expect(screen.queryByTestId('home-country-group')).toBeNull();
    fireEvent.click(within(groups[0]).getByRole('button', { name: /Collapse Z League/ }));
    expect(within(groups[0]).getByRole('button', { name: /Expand Z League/ }).getAttribute('aria-expanded')).toBe('false');
    changeGrouping('flat');
    expect(screen.queryByTestId('home-league-toggle')).toBeNull();
    expect(screen.getAllByTestId(/^home-match-row-/)).toHaveLength(4);
    changeGrouping('league');
    expect(screen.getByRole('button', { name: /Expand Z League/ }).getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps preview, pins, density, focus and filters when changing grouping', async () => {
    desktopState.enabled = true;
    renderGrouped();
    fireEvent.click(screen.getByRole('button', { name: 'Pin match: Home 1 vs Away 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Focus mode' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Comfortable' }));
    fireEvent.click(screen.getByTestId('home-match-row-100'));
    await screen.findByRole('region', { name: 'Match preview' });
    changeGrouping('league');
    expect(screen.getByRole('region', { name: 'Match preview' })).toBeTruthy();
    expect(screen.getByTestId('live-scores-dashboard').getAttribute('data-layout')).toBe('focus');
    expect(screen.getByTestId('home-match-row-100').getAttribute('data-density')).toBe('comfortable');
    expect(screen.getAllByTestId('pinned-match-card')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Finished' }));
    changeGrouping('flat');
    expect(screen.getByText('No matches found')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Finished' }).getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('scorehub.scoreboard.grouping')).toBe('flat');
  });

  it('orders flat rows by kickoff within their lifecycle section', () => {
    renderGrouped([
      makeHomepageMatch({ id: 1, status: 'scheduled', kickoffAt: '2026-09-28T20:00:00Z' }),
      makeHomepageMatch({ id: 2, status: 'scheduled', kickoffAt: '2026-09-28T18:00:00Z' }),
      makeHomepageMatch({ id: 3, status: 'scheduled', kickoffAt: undefined }),
      makeHomepageMatch({ id: 4, status: 'final' }),
    ]);
    changeGrouping('flat');
    expect(within(screen.getByTestId('home-section-upcoming')).getAllByTestId(/^home-match-row-/)
      .map((row) => row.getAttribute('data-testid'))).toEqual(['home-match-row-2', 'home-match-row-1', 'home-match-row-3']);
    expect(within(screen.getByTestId('home-section-finished')).getByTestId('home-match-row-4')).toBeTruthy();
  });

  it('retains the mobile row budget and show-all behavior in league and flat modes', () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia;
    try {
      renderGrouped(makeMatches(10));
      changeGrouping('league');
      expect(screen.getAllByTestId(/^home-match-row-/)).toHaveLength(6);
      fireEvent.click(screen.getByRole('button', { name: 'Show all 10 matches' }));
      expect(screen.getAllByTestId(/^home-match-row-/)).toHaveLength(10);
      changeGrouping('flat');
      expect(screen.getAllByTestId(/^home-match-row-/)).toHaveLength(10);
      fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
      expect(screen.getAllByTestId(/^home-match-row-/)).toHaveLength(6);
    } finally { window.matchMedia = original; }
  });
});

describe('LiveScores — Matchday mode', () => {
  it('preserves dashboard settings, pins and filters after exiting', async () => {
    render(<MemoryRouter><LiveScores matches={makeMatches(3)} activeSport="all" searchQuery=""
      onMatchClick={vi.fn()} presentation="homepage" source="api-live" /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Pin match: Home 1 vs Away 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Focus mode' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Comfortable' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Group matches' }), { target: { value: 'flat' } });
    fireEvent.click(screen.getByRole('button', { name: 'Finished' }));
    fireEvent.click(screen.getByRole('button', { name: 'Matchday mode' }));
    await screen.findByRole('main', { name: 'Matchday scores' });
    const dialog = screen.getByRole('dialog', { name: 'Matchday board' });
    expect(within(dialog).getByText('No matches in this view')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Pinned matches (1)' }));
    expect(within(dialog).getByText('Home 1')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Exit matchday' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('live-scores-dashboard').getAttribute('data-layout')).toBe('focus');
    expect(screen.getByTestId('live-scores-dashboard').getAttribute('data-density')).toBe('comfortable');
    expect((screen.getByRole('combobox', { name: 'Group matches' }) as HTMLSelectElement).value).toBe('flat');
    expect(screen.getByRole('button', { name: 'Finished' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByTestId('pinned-match-card')).toHaveLength(1);
  });
});

describe('LiveScores — mobile filter sheet', () => {
  let originalMatchMedia: typeof window.matchMedia;
  beforeEach(() => {
    originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => { window.matchMedia = originalMatchMedia; });

  function mobileBoard() {
    return render(<MemoryRouter><LiveScores matches={[
      makeHomepageMatch({ id: 901, country: 'England', league: 'Premier League', status: 'live' }),
      makeHomepageMatch({ id: 902, country: 'England', league: 'Premier League', status: 'final' }),
      makeHomepageMatch({ id: 903, country: 'Spain', league: 'La Liga', status: 'live' }),
    ]} activeSport="all" searchQuery="" onMatchClick={vi.fn()} presentation="homepage" source="api-live" /></MemoryRouter>);
  }

  it('moves controls into the sheet and composes status with country and league', async () => {
    mobileBoard();
    expect(screen.queryByRole('combobox', { name: 'Filter by country' })).toBeNull();
    const trigger = screen.getByRole('button', { name: 'Filters, 0 active' });
    trigger.focus();
    fireEvent.click(trigger);
    const sheet = screen.getByRole('dialog', { name: 'Score filters' });
    fireEvent.click(within(sheet).getByRole('combobox', { name: 'Filter by country' }));
    const search = screen.getByPlaceholderText('Search countries and regions…');
    fireEvent.change(search, { target: { value: 'England' } });
    fireEvent.click(screen.getByRole('option', { name: /England/ }));
    fireEvent.change(within(sheet).getByRole('combobox', { name: 'Filter by league' }), { target: { value: 'Premier League' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Finished' }));
    expect(within(sheet).getByRole('combobox', { name: 'Filter by country' }).textContent).toContain('England');
    expect((within(sheet).getByRole('combobox', { name: 'Filter by league' }) as HTMLSelectElement).value).toBe('Premier League');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Show 1 match' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const filteredTrigger = screen.getByRole('button', { name: 'Filters, 3 active' });
    await waitFor(() => expect(document.activeElement).toBe(filteredTrigger));
    expect(screen.getByTestId('home-match-row-902')).toBeTruthy();
    expect(screen.queryByTestId('home-match-row-901')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Finished filter' }));
    expect(screen.getByRole('button', { name: 'Filters, 2 active' })).toBeTruthy();
    expect(screen.getByTestId('home-match-row-901')).toBeTruthy();
    expect(screen.queryByTestId('home-match-row-903')).toBeNull();
  });

  it('supports zero-result recovery, reset and Escape without clearing chosen filters', async () => {
    mobileBoard();
    fireEvent.click(screen.getByRole('button', { name: 'Filters, 0 active' }));
    const sheet = screen.getByRole('dialog', { name: 'Score filters' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Favorites' }));
    expect(within(sheet).getByRole('button', { name: 'Show 0 matches' })).toBeTruthy();
    fireEvent.keyDown(sheet, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('No matches found')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Filters, 1 active' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show 3 matches' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: 'Filters, 0 active' })).toBeTruthy();
    expect(screen.getAllByTestId(/^home-match-row-/)).toHaveLength(3);
  });
});

describe('LiveScores — desktop insight personalization', () => {
  function workspace() {
    desktopState.enabled = true;
    const element = () => <MemoryRouter><LiveScores matches={makeMatches(3)} activeSport="all" searchQuery=""
      onMatchClick={vi.fn()} presentation="homepage" source="api-live" /></MemoryRouter>;
    const view = render(element());
    return { ...view, resize: (desktop: boolean) => { desktopState.enabled = desktop; view.rerender(element()); } };
  }
  const choose = (value: string) => fireEvent.change(screen.getByRole('combobox', { name: 'Desktop insights' }), { target: { value } });

  it('shows only the selected widgets and expands the feed when both are hidden', () => {
    workspace();
    expect(screen.getByRole('heading', { name: 'Top headlines' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Prediction Pulse' })).toBeTruthy();
    choose('headlines');
    expect(screen.getByRole('heading', { name: 'Top headlines' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Prediction Pulse' })).toBeNull();
    expect(screen.getByRole('complementary', { name: 'News' })).toBeTruthy();
    expect(screen.queryByRole('complementary', { name: 'Predictions' })).toBeNull();
    const feed = screen.getByTestId('live-scores-dashboard').children[0];
    expect(feed.className).toContain('lg:col-span-9');
    choose('predictions');
    expect(screen.queryByRole('heading', { name: 'Top headlines' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Prediction Pulse' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Predictions' })).toBeTruthy();
    expect(screen.queryByRole('complementary', { name: 'News' })).toBeNull();
    expect(feed.className).toContain('lg:order-2');
    choose('none');
    expect(screen.queryByRole('complementary', { name: 'Predictions' })).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'News' })).toBeNull();
    expect(feed.className).toContain('lg:col-span-12');
    expect(screen.getByTestId('home-match-row-100')).toBeTruthy();
    choose('both');
    expect(feed.className).toContain('lg:col-span-6');
    expect(screen.getByRole('complementary', { name: 'Predictions' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'News' })).toBeTruthy();
  });

  it('restores the choice after closing a match preview and toggling Focus mode', async () => {
    workspace();
    choose('headlines');
    fireEvent.click(screen.getByTestId('home-match-row-100'));
    await screen.findByRole('region', { name: 'Match preview' });
    expect(screen.queryByRole('complementary', { name: 'Predictions' })).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'News' })).toBeNull();
    choose('predictions');
    expect(screen.getByRole('region', { name: 'Match preview' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close match preview' }));
    expect(screen.getByRole('heading', { name: 'Prediction Pulse' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Top headlines' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Focus mode' }));
    expect(screen.queryByRole('complementary', { name: 'Predictions' })).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'News' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Focus mode' }));
    expect(screen.getByRole('heading', { name: 'Prediction Pulse' })).toBeTruthy();
    expect(localStorage.getItem('scorehub.scoreboard.insights')).toBe('predictions');
  });

  it('keeps smaller-screen news accessible without overwriting the desktop choice', () => {
    const view = workspace();
    choose('none');
    view.resize(false);
    expect(screen.queryByRole('combobox', { name: 'Desktop insights' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Top headlines' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Prediction Pulse' })).toBeTruthy();
    expect(localStorage.getItem('scorehub.scoreboard.insights')).toBe('none');
    view.resize(true);
    expect(screen.queryByRole('complementary', { name: 'Predictions' })).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'News' })).toBeNull();
  });

  it('does not reset pins, filters, grouping or density', () => {
    workspace();
    fireEvent.click(screen.getByRole('button', { name: 'Pin match: Home 1 vs Away 1' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Comfortable' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Group matches' }), { target: { value: 'league' } });
    fireEvent.click(screen.getByRole('button', { name: 'Finished' }));
    choose('none');
    expect(screen.getByRole('button', { name: 'Finished' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('No matches found')).toBeTruthy();
    expect(screen.getByTestId('live-scores-dashboard').getAttribute('data-density')).toBe('comfortable');
    expect((screen.getByRole('combobox', { name: 'Group matches' }) as HTMLSelectElement).value).toBe('league');
    expect(screen.getAllByTestId('pinned-match-card')).toHaveLength(1);
  });
});

describe('LiveScores — bulk group controls and navigation', () => {
  function board(matches: LiveMatch[]) {
    return render(<MemoryRouter><LiveScores matches={matches} activeSport="all" searchQuery=""
      onMatchClick={vi.fn()} presentation="homepage" source="api-live" /></MemoryRouter>);
  }
  const fixtures = () => [
    makeHomepageMatch({ id: 801, country: 'England', league: 'Premier League', status: 'live' }),
    makeHomepageMatch({ id: 802, country: 'Spain', league: 'La Liga', status: 'live' }),
    makeHomepageMatch({ id: 803, country: 'England', league: 'Premier League', status: 'scheduled' }),
  ];

  it('collapses and expands all lifecycle groups without resetting other settings', () => {
    board(fixtures());
    fireEvent.click(within(screen.getByTestId('home-match-row-801')).getByRole('button', { name: /^Pin match:/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Comfortable' }));
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all groups' }));
    for (const toggle of screen.getAllByTestId('home-country-toggle')) expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect((screen.getByRole('button', { name: 'Collapse all groups' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByTestId('pinned-match-card')).toHaveLength(1);
    expect(screen.getByTestId('live-scores-dashboard').getAttribute('data-density')).toBe('comfortable');
    fireEvent.click(screen.getByRole('button', { name: 'Expand all groups' }));
    for (const toggle of screen.getAllByTestId('home-country-toggle')) expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('distinguishes the same country across lifecycle sections and focuses the requested group', () => {
    board(fixtures());
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all groups' }));
    const select = screen.getByRole('combobox', { name: 'Jump to group' });
    const targetOption = within(select).getByRole('option', { name: 'Upcoming — England (1)' }) as HTMLOptionElement;
    fireEvent.change(select, { target: { value: targetOption.value } });
    const target = screen.getByRole('button', { name: /Collapse England matches in Upcoming/ });
    expect(document.activeElement).toBe(target);
    expect(target.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }));
    expect(screen.getByRole('button', { name: /Expand England matches in Live Now/ }).getAttribute('aria-expanded')).toBe('false');
    expect((select as HTMLSelectElement).value).toBe('');
  });

  it('works for league grouping, disappears in flat mode and reflects filters', () => {
    board(fixtures());
    fireEvent.change(screen.getByRole('combobox', { name: 'Group matches' }), { target: { value: 'league' } });
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all groups' }));
    expect(screen.getAllByTestId('home-league-toggle').every((toggle) => toggle.getAttribute('aria-expanded') === 'false')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Upcoming' }));
    const select = screen.getByRole('combobox', { name: 'Jump to group' });
    expect(within(select).getAllByRole('option')).toHaveLength(2);
    fireEvent.change(screen.getByRole('combobox', { name: 'Group matches' }), { target: { value: 'flat' } });
    expect(screen.queryByRole('group', { name: 'Match group navigation' })).toBeNull();
    expect(screen.getByTestId('home-match-row-803')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'Group matches' }), { target: { value: 'country' } });
    fireEvent.click(screen.getByRole('button', { name: 'Finished' }));
    expect(screen.queryByRole('group', { name: 'Match group navigation' })).toBeNull();
  });

  it('reveals phone groups beyond the six-row cap and respects reduced motion', () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia;
    try {
      board([...makeMatches(7).map((match) => ({ ...match, country: 'England' })),
        makeHomepageMatch({ id: 999, country: 'Spain', league: 'La Liga' })]);
      expect(screen.queryByTestId('home-match-row-999')).toBeNull();
      const select = screen.getByRole('combobox', { name: 'Jump to group' });
      const option = within(select).getByRole('option', { name: 'Live Now — Spain (1)' }) as HTMLOptionElement;
      fireEvent.change(select, { target: { value: option.value } });
      expect(screen.getByTestId('home-match-row-999')).toBeTruthy();
      const target = screen.getByRole('button', { name: /Collapse Spain matches in Live Now/ });
      expect(document.activeElement).toBe(target);
      expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
      fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
      fireEvent.click(screen.getByRole('button', { name: 'Collapse all groups' }));
      expect(screen.getAllByTestId('home-country-toggle')).toHaveLength(2);
      fireEvent.click(screen.getByRole('button', { name: 'Expand all groups' }));
      expect(screen.getAllByTestId(/^home-match-row-/)).toHaveLength(8);
    } finally { window.matchMedia = original; }
  });
});
