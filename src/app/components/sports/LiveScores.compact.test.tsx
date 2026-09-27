import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
vi.mock('@/app/services/betigoloApi', () => ({
  getBetigoloHistory: async () => ({ data: null, error: null }),
  normalizeBetigoloResult: (row: unknown) => row,
}));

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

    // The shell is a 12-column grid: leagues rail | match feed | widgets.
    const shell = screen.getByTestId('live-scores-dashboard');
    expect(shell.className).toContain('lg:grid-cols-12');
    expect(within(shell).getByRole('navigation', { name: 'Popular leagues' })).toBeTruthy();
    expect(within(shell).getByRole('heading', { name: 'Prediction Pulse' })).toBeTruthy();
    expect(within(shell).getByRole('heading', { name: 'Top headlines' })).toBeTruthy();

    // On phones the feed jumps first (order classes); desktop keeps the
    // DOM order (leagues | feed | widgets).
    const [leaguesRail, feedColumn, widgetsRail] = Array.from(shell.children);
    expect(leaguesRail.className).toContain('order-2');
    expect(leaguesRail.className).toContain('lg:order-1');
    expect(feedColumn.className).toContain('order-1');
    expect(feedColumn.className).toContain('lg:order-2');
    expect(widgetsRail.className).toContain('order-3');
    // The widgets ride along while the feed scrolls — an inner wrapper sticks
    // (grid items stretch, so the sticky can't be the column itself).
    expect((widgetsRail.firstElementChild as HTMLElement).className).toContain('lg:sticky');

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

  it('lays homepage rows out as a strict home | score | away 3-column grid', () => {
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
    const grid = row.querySelector('.grid.grid-cols-12') as HTMLElement;
    expect(grid).toBeTruthy();
    const [home, score, away] = Array.from(grid.children);
    // Strict 5/2/5 split of the 12-column grid…
    expect(home.className).toContain('col-span-5');
    expect(score.className).toContain('col-span-2');
    expect(away.className).toContain('col-span-5');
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
