import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import { formatKickoffTime, formatMatchDay } from '@/app/services/matchTime';
import { matchJoinKey } from '@/app/hooks/useSportPageMatches';
import { SportMatchBrowser, periodLabel, relativeUpdated, type LeagueChip } from './SportMatchBrowser';

vi.mock('@/app/services/matchOdds', () => ({
  fetchOdds: vi.fn(async () => ({
    success: false,
    bookmaker: '',
    oddsType: 'prematch',
    matches: [],
    error: 'mocked',
  })),
}));

/**
 * The odds hook is mocked through an override slot so one case can hand the
 * browser an odds row with spread/total detail. Left null, the real hook
 * runs (which is what every other case needs — demo odds included).
 */
const oddsOverride = vi.hoisted(() => ({ value: null as unknown }));

vi.mock('@/app/hooks/useMatchOdds', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/app/hooks/useMatchOdds')>();
  return {
    ...actual,
    useMatchOdds: (
      matches: Parameters<typeof actual.useMatchOdds>[0],
      demoMode: Parameters<typeof actual.useMatchOdds>[1],
    ) =>
      (oddsOverride.value as ReturnType<typeof actual.useMatchOdds> | null) ??
      actual.useMatchOdds(matches, demoMode),
  };
});

const kickoffAt = new Date(Date.now() + 2 * 3600 * 1000).toISOString();

function match(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 6001,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Manchester City',
    awayTeam: 'Liverpool',
    homeScore: 0,
    awayScore: 0,
    time: '5:30 PM',
    status: 'scheduled',
    homeColor: '#6CABDD',
    awayColor: '#C8102E',
    homeAbbr: 'MCI',
    awayAbbr: 'LIV',
    ...overrides,
  };
}

const FIXTURES: LiveMatch[] = [
  match({
    id: 6001,
    homeTeam: 'Manchester City',
    awayTeam: 'Liverpool',
    homeScore: 2,
    awayScore: 2,
    time: "67'",
    minute: "67'",
    status: 'live',
    kickoffAt,
    leagueLogo: 'https://example.com/epl.png',
  }),
  match({
    id: 6002,
    league: 'La Liga',
    homeTeam: 'Real Madrid',
    awayTeam: 'Barcelona',
    homeScore: 1,
    awayScore: 0,
    time: 'HT',
    status: 'halftime',
    kickoffAt,
    homeAbbr: 'RMA',
    awayAbbr: 'BAR',
  }),
  match({
    id: 6003,
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 2,
    awayScore: 0,
    time: 'FT',
    status: 'final',
    kickoffAt,
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
  }),
  match({
    id: 6004,
    homeTeam: 'Manchester United',
    awayTeam: 'Newcastle',
    time: '5:30 PM',
    status: 'scheduled',
    kickoffAt,
    homeAbbr: 'MUN',
    awayAbbr: 'NEW',
    odds: { home: '2.10', draw: '3.40', away: '3.10' },
  }),
  match({
    id: 6005,
    sport: 'hockey',
    league: 'NHL',
    homeTeam: 'Edmonton Oilers',
    awayTeam: 'Toronto Maple Leafs',
    time: '7:00 PM',
    status: 'scheduled',
    homeAbbr: 'EDM',
    awayAbbr: 'TOR',
    scheduleDate: 'Mar 8',
  }),
];

/**
 * NFL rows carry ESPN's formal league label, which is the whole point of the
 * search cases below: nobody types "National Football League".
 */
const NFL_ROWS: LiveMatch[] = [
  match({
    id: 7101,
    sport: 'football',
    league: 'National Football League',
    homeTeam: 'Kansas City Chiefs',
    awayTeam: 'Buffalo Bills',
    homeScore: 24,
    awayScore: 21,
    time: 'Q3 8:42',
    status: 'live',
    kickoffAt,
    homeAbbr: 'KC',
    awayAbbr: 'BUF',
  }),
  match({
    id: 7102,
    sport: 'football',
    league: 'College Football',
    homeTeam: 'Georgia Bulldogs',
    awayTeam: 'Alabama Crimson Tide',
    time: '8:00 PM',
    status: 'scheduled',
    kickoffAt,
    homeAbbr: 'UGA',
    awayAbbr: 'ALA',
  }),
];

function renderBrowser(matches: LiveMatch[] = FIXTURES, props: Record<string, unknown> = {}) {
  return render(
    <MemoryRouter>
      <SportMatchBrowser
        sport="soccer"
        matches={matches}
        source="fallback-demo"
        {...props}
      />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  oddsOverride.value = null;
});

describe('SportMatchBrowser tabs', () => {
  it('counts every lifecycle state on its tabs', () => {
    renderBrowser();
    expect(screen.getByRole('tab', { name: 'All · 5' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Live · 1' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Half-time · 1' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Finished · 1' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Upcoming · 2' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Schedule · 2' })).toBeDefined();
  });

  it('presents the tabs as a tablist wired to the match list panel', () => {
    renderBrowser();
    const tablist = screen.getByRole('tablist', { name: 'Filter by match status' });
    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs).toHaveLength(6);
    // Exactly one tab is selected at a time, and it is the only tab stop.
    expect(tabs.filter((t) => t.getAttribute('aria-selected') === 'true')).toHaveLength(1);
    expect(tabs.filter((t) => t.getAttribute('tabindex') === '0')).toHaveLength(1);

    const selected = screen.getByRole('tab', { name: 'All · 5' });
    const panelId = selected.getAttribute('aria-controls');
    expect(panelId).toBeTruthy();
    const panel = document.getElementById(panelId!);
    expect(panel?.getAttribute('role')).toBe('tabpanel');
    expect(panel?.getAttribute('aria-labelledby')).toBe(selected.getAttribute('id'));
  });

  it('moves the selection with Arrow, Home and End keys', () => {
    renderBrowser();
    const all = screen.getByRole('tab', { name: 'All · 5' });
    all.focus();

    fireEvent.keyDown(all, { key: 'ArrowRight' });
    const live = screen.getByRole('tab', { name: 'Live · 1' });
    expect(live.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(live);

    fireEvent.keyDown(live, { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Schedule · 2' }).getAttribute('aria-selected')).toBe('true');

    // Arrow navigation wraps around the end of the tablist.
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Schedule · 2' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'All · 5' }).getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(screen.getByRole('tab', { name: 'All · 5' }), { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Schedule · 2' }).getAttribute('aria-selected')).toBe('true');
  });

  it('filters to one status per tab', () => {
    renderBrowser();
    fireEvent.click(screen.getByRole('tab', { name: 'Finished · 1' }));
    expect(
      screen.getByRole('link', { name: /View match centre for Arsenal versus Chelsea/i }),
    ).toBeDefined();
    expect(
      screen.queryByRole('link', { name: /View match centre for Manchester City versus Liverpool/i }),
    ).toBeNull();
  });

  it('explains an empty tab instead of rendering nothing', () => {
    renderBrowser([FIXTURES[0]]);
    fireEvent.click(screen.getByRole('tab', { name: 'Finished · 0' }));
    expect(screen.getByText('No finished matches')).toBeDefined();
  });
});

describe('SportMatchBrowser feed states', () => {
  it('reserves the list shape while the feed loads', () => {
    renderBrowser([], { source: 'loading' });
    expect(screen.getByText('Checking the match feed…')).toBeDefined();
    // The placeholder is decorative — the status line carries the message.
    expect(screen.getByTestId('match-list-skeleton').getAttribute('aria-hidden')).toBe('true');
  });

  it('lists an empty board honestly when the page asks for it', () => {
    renderBrowser([], { source: 'no-events', showEmptyNotice: true });
    expect(screen.getByText('No Soccer games right now')).toBeDefined();
    expect(screen.getByText(/nothing is guessed/i)).toBeDefined();
    // No seeded scores and no demo badge — nothing failed, there is just no game.
    expect(screen.queryByText('Demo data — live feed unavailable')).toBeNull();
    expect(screen.queryByText(/Lakers/i)).toBeNull();
  });

  it('labels an empty board without the landing-page notice', () => {
    renderBrowser([], { source: 'no-events' });
    expect(screen.getByRole('status').textContent).toMatch(/no games listed right now/i);
  });

  it('keeps the demo badge for a genuine feed failure', () => {
    renderBrowser([], { source: 'fallback-demo', showEmptyNotice: true });
    expect(screen.getByRole('status').textContent).toMatch(/demo data/i);
  });

  it('shows feed freshness with live and upcoming counts', () => {
    renderBrowser(FIXTURES, { source: 'espn-live', updatedAt: Date.now() - 5_000 });
    expect(screen.getByText(/Updated just now/)).toBeDefined();
    expect(screen.getByText(/1 live/)).toBeDefined();
    expect(screen.getByText(/2 upcoming/)).toBeDefined();
  });

  it('renders no freshness line when the page supplies no timestamp', () => {
    renderBrowser(FIXTURES, { source: 'espn-live' });
    expect(screen.queryByText(/Updated /)).toBeNull();
  });
});

describe('relativeUpdated', () => {
  const now = new Date('2026-10-06T12:00:00.000Z').getTime();

  it('describes freshness in the units a visitor thinks in', () => {
    expect(relativeUpdated(now, now)).toBe('just now');
    expect(relativeUpdated(now - 20_000, now)).toBe('just now');
    expect(relativeUpdated(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(relativeUpdated(now - 3 * 3_600_000, now)).toBe('3h ago');
    expect(relativeUpdated(now - 50 * 3_600_000, now)).toBe('2d ago');
  });
});

describe('SportMatchBrowser competition groups', () => {
  it('heads each competition with its flag, crest, country and count', () => {
    const { container } = renderBrowser();
    expect(screen.getByRole('heading', { name: 'Premier League' })).toBeDefined();
    expect(screen.getAllByAltText('England flag')).toHaveLength(1);
    expect(container.querySelector('img[src="https://example.com/epl.png"]')).not.toBeNull();
    expect(screen.getByText('England')).toBeDefined();
    expect(screen.getByText('3 matches')).toBeDefined();
  });

  it('shows both flags for a two-country competition', () => {
    renderBrowser();
    expect(screen.getAllByAltText('USA & Canada flag')).toHaveLength(2);
  });

  it('falls back to a monogram when the feed carries no league crest', () => {
    renderBrowser();
    // La Liga arrives without a leagueLogo in these fixtures.
    expect(screen.getByRole('heading', { name: 'La Liga' })).toBeDefined();
    expect(screen.getByText('LL')).toBeDefined();
  });
});

describe('SportMatchBrowser match rows', () => {
  it('links every row to its match centre page', () => {
    renderBrowser();
    const row = screen.getByRole('link', {
      name: /View match centre for Manchester City versus Liverpool/i,
    });
    expect(row.getAttribute('href')).toBe('/match/6001');
    expect(row.hasAttribute('aria-haspopup')).toBe(false);
  });

  it('shows the minute for live matches and FT for finished ones', () => {
    renderBrowser();
    const liveRow = screen.getByRole('link', {
      name: /View match centre for Manchester City versus Liverpool/i,
    });
    expect(liveRow.textContent).toContain("67'");
    const finalRow = screen.getByRole('link', {
      name: /View match centre for Arsenal versus Chelsea/i,
    });
    expect(finalRow.textContent).toContain('FT');
  });

  it('labels fixtures as upcoming with kickoff date, time and odds', () => {
    renderBrowser();
    const row = screen.getByRole('link', {
      name: /View match centre for Manchester United versus Newcastle/i,
    });
    expect(row.textContent).toContain('Upcoming');
    expect(row.textContent).not.toContain('Live');
    expect(row.textContent).toContain(formatKickoffTime(kickoffAt));
    expect(row.textContent).toContain(formatMatchDay(kickoffAt));
    expect(row.textContent).toContain('2.10');
    expect(row.textContent).toContain('3.40');
    expect(row.textContent).toContain('3.10');
  });

  it('marks demo odds as illustrative, never as live prices', () => {
    renderBrowser();
    expect(screen.getByText(/illustrative demo values/i)).toBeDefined();
  });

  it('finds a competition by the word a visitor types, not the feed’s label', () => {
    // The board publishes ESPN's formal league name. Typing `nfl` used to
    // empty the list and leave the page showing only its empty-state copy.
    renderBrowser(NFL_ROWS, { sport: 'football', searchQuery: 'nfl' });
    expect(
      screen.getByRole('link', { name: /View match centre for Kansas City Chiefs versus Buffalo Bills/i }),
    ).toBeDefined();
    expect(
      screen.queryByRole('link', { name: /View match centre for Georgia Bulldogs/i }),
    ).toBeNull();
  });

  it('finds a team by the abbreviation the feed carries', () => {
    renderBrowser(NFL_ROWS, { sport: 'football', searchQuery: 'buf' });
    expect(
      screen.getByRole('link', { name: /View match centre for Kansas City Chiefs versus Buffalo Bills/i }),
    ).toBeDefined();
  });

  it('keeps a competition page’s list when the keyword matches nothing there', () => {
    renderBrowser(NFL_ROWS, {
      sport: 'football',
      searchQuery: 'lakers',
      keepListOnUnmatchedSearch: true,
    });
    // The games stay on the page…
    expect(
      screen.getByRole('link', { name: /View match centre for Kansas City Chiefs versus Buffalo Bills/i }),
    ).toBeDefined();
    // …and a note says why the search found none of them.
    const note = screen.getByTestId('search-missed-note');
    expect(note.textContent).toContain('lakers');
    expect(note.textContent).toContain('showing every Football match');
  });

  it('still explains an unmatched search on a board that does not keep its list', () => {
    renderBrowser(FIXTURES, { searchQuery: 'lakers' });
    expect(screen.queryByRole('link', { name: /View match centre/i })).toBeNull();
    expect(screen.getByText(/Nothing on this page matches/i).textContent).toContain('lakers');
  });

  it('narrows rows with the global search query', () => {
    renderBrowser(FIXTURES, { searchQuery: 'newcastle' });
    expect(
      screen.getByRole('link', { name: /View match centre for Manchester United versus Newcastle/i }),
    ).toBeDefined();
    expect(
      screen.queryByRole('link', { name: /View match centre for Arsenal versus Chelsea/i }),
    ).toBeNull();
  });
});


/**
 * Basketball rows: quarter linescores, competition chips and the point
 * markets those readers use. Every case here is data-driven — a row without
 * the fields renders exactly what it rendered before Phase 2.
 */
describe('SportMatchBrowser basketball depth', () => {
  const nba = match({
    id: 7001,
    sport: 'basketball',
    league: 'NBA',
    homeTeam: 'Sacramento Kings',
    awayTeam: 'Utah Jazz',
    homeScore: 101,
    awayScore: 98,
    status: 'final',
    time: 'FT',
    homeRecord: '31-24',
    awayRecord: '24-31',
    homePeriods: [24, 30, 22, 25],
    awayPeriods: [28, 25, 20, 25],
  });
  const wnba = match({
    id: 7002,
    sport: 'basketball',
    league: 'WNBA',
    homeTeam: 'Las Vegas Aces',
    awayTeam: 'New York Liberty',
    homeScore: 84,
    awayScore: 79,
    status: 'live',
    time: 'Q4 2:10',
    homePeriods: [20, 22, 20, 22],
    awayPeriods: [18, 21, 19, 21],
  });
  const college = match({
    id: 7003,
    sport: 'basketball',
    league: 'College Basketball',
    homeTeam: 'Duke Blue Devils',
    awayTeam: 'Kansas Jayhawks',
    homeScore: 0,
    awayScore: 0,
    status: 'scheduled',
    scheduleDate: 'Nov 12',
  });
  const chips: LeagueChip[] = [
    { key: 'nba', label: 'NBA', test: (league) => /\bnba\b/i.test(league) && !/wnba/i.test(league) },
    { key: 'wnba', label: 'WNBA', test: (league) => /\bwnba\b/i.test(league) },
    { key: 'college', label: 'College', test: (league) => /college|ncaa/i.test(league) },
  ];
  const basketballSlate = [nba, wnba, college];

  it('renders a quarter linescore for each side on played games', () => {
    renderBrowser([nba], { source: 'espn-live', sport: 'basketball' });
    const row = screen.getByRole('link', {
      name: /View match centre for Sacramento Kings versus Utah Jazz/i,
    });
    // Both sides' quarters, labelled, in order.
    expect(row.textContent).toContain('Q1 24');
    expect(row.textContent).toContain('Q4 25');
    expect(row.textContent).toContain('Q1 28');
    expect(screen.getAllByText('Quarter scores:')).toHaveLength(2);
  });

  it('shows season records next to both teams', () => {
    renderBrowser([nba], { source: 'espn-live', sport: 'basketball' });
    const row = screen.getByRole('link', {
      name: /View match centre for Sacramento Kings versus Utah Jazz/i,
    });
    expect(row.textContent).toContain('31-24');
    expect(row.textContent).toContain('24-31');
  });

  it('shows the last-five run as an accessible W/L strip', () => {
    const inform = match({
      id: 7008,
      sport: 'basketball',
      league: 'NBA',
      homeTeam: 'Boston Celtics',
      awayTeam: 'New York Knicks',
      homeScore: 0,
      awayScore: 0,
      status: 'scheduled',
      scheduleDate: 'Oct 22',
      homeRecord: '2-0',
      awayRecord: '1-1',
      homeForm: 'WWLWW',
      awayForm: 'LLWLL',
    });
    renderBrowser([inform], { source: 'espn-live', sport: 'basketball' });

    // Screen readers get the run in words; the pills are decoration.
    expect(screen.getByText('Last five: W W L W W')).toBeDefined();
    expect(screen.getByText('Last five: L L W L L')).toBeDefined();
    const row = screen.getByRole('link', {
      name: /View match centre for Boston Celtics versus New York Knicks/i,
    });
    expect(row.textContent).toContain('2-0');
    expect(row.textContent).toContain('1-1');
  });

  it('omits the form strip for rows without one', () => {
    renderBrowser([college, nba], { source: 'espn-live', sport: 'basketball' });
    expect(screen.queryByText(/^Last five: /)).toBeNull();
  });

  it('draws no linescore for a scheduled fixture or a row without periods', () => {
    renderBrowser([college], { source: 'espn-live', sport: 'basketball' });
    const row = screen.getByRole('link', {
      name: /View match centre for Duke Blue Devils versus Kansas Jayhawks/i,
    });
    expect(row.textContent).not.toContain('Q1');
    expect(screen.queryByText('Quarter scores:')).toBeNull();
  });

  it('labels overtime periods beyond the fourth', () => {
    expect([0, 1, 2, 3, 4, 5].map(periodLabel)).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'OT', 'OT2']);
  });

  it('offers a chip per competition present in the feed, with counts', () => {
    renderBrowser(basketballSlate, { source: 'espn-live', sport: 'basketball', leagueChips: chips });
    const group = screen.getByRole('group', { name: 'Filter by Basketball competition' });
    expect(within(group).getByRole('button', { name: 'NBA · 1' })).toBeDefined();
    expect(within(group).getByRole('button', { name: 'WNBA · 1' })).toBeDefined();
    expect(within(group).getByRole('button', { name: 'College · 1' })).toBeDefined();
    expect(within(group).getByRole('button', { name: 'All competitions · 3' })).toBeDefined();
  });

  it('narrows the list to one competition and back', () => {
    renderBrowser(basketballSlate, { source: 'espn-live', sport: 'basketball', leagueChips: chips });
    fireEvent.click(screen.getByRole('button', { name: 'WNBA · 1' }));

    expect(screen.getByRole('link', { name: /Las Vegas Aces versus New York Liberty/i })).toBeDefined();
    expect(screen.queryByRole('link', { name: /Sacramento Kings versus Utah Jazz/i })).toBeNull();
    // Tab counts follow the chip scope.
    expect(screen.getByRole('tab', { name: 'All · 1' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'All competitions · 3' }));
    expect(screen.getByRole('tab', { name: 'All · 3' })).toBeDefined();
  });

  it('offers no chip for a competition the feed does not carry', () => {
    renderBrowser([nba], { source: 'espn-live', sport: 'basketball', leagueChips: chips });
    const group = screen.getByRole('group', { name: 'Filter by Basketball competition' });
    // One competition present: no "All competitions" chip and no WNBA/College.
    expect(within(group).queryByRole('button', { name: /WNBA/ })).toBeNull();
    expect(within(group).queryByRole('button', { name: /College/ })).toBeNull();
    expect(within(group).queryByRole('button', { name: /All competitions/ })).toBeNull();
  });

  it('hides the chip row entirely when a page passes no chips', () => {
    renderBrowser([nba], { source: 'espn-live', sport: 'basketball' });
    expect(screen.queryByRole('group', { name: /Filter by .* competition/ })).toBeNull();
  });

  it('never boxes a draw price on a basketball row', () => {
    // A three-way price reaching an NBA fixture (the fuzzy odds join can do
    // that) must not grow an "X" box: basketball games cannot end level.
    const priced = match({
      id: 7004,
      sport: 'basketball',
      league: 'NBA',
      homeTeam: 'Boston Celtics',
      awayTeam: 'New York Knicks',
      status: 'scheduled',
      scheduleDate: 'Oct 22',
      odds: { home: '1.55', draw: '12.00', away: '2.45' },
    });
    renderBrowser([priced], { source: 'espn-live', sport: 'basketball' });

    const row = screen.getByRole('link', {
      name: /View match centre for Boston Celtics versus New York Knicks/i,
    });
    expect(row.textContent).toContain('1.55');
    expect(row.textContent).toContain('2.45');
    expect(row.textContent).not.toContain('12.00');
    expect(screen.queryByText('X')).toBeNull();
  });

  it('keeps the draw box where a draw exists (soccer)', () => {
    const priced = match({
      id: 7007,
      status: 'scheduled',
      scheduleDate: 'Mar 8',
      odds: { home: '2.10', draw: '3.40', away: '3.10' },
    });
    renderBrowser([priced], { source: 'espn-live' });
    expect(screen.getByText('X')).toBeDefined();
    expect(screen.getByText('3.40')).toBeDefined();
  });

  it('shows the spread and total on a basketball fixture when the feed carries them', () => {
    const priced = match({
      id: 7005,
      sport: 'basketball',
      league: 'NBA',
      homeTeam: 'Boston Celtics',
      awayTeam: 'New York Knicks',
      status: 'scheduled',
      scheduleDate: 'Oct 22',
    });
    oddsOverride.value = {
      oddsByKey: new Map([
        [
          matchJoinKey(priced.homeTeam, priced.awayTeam),
          {
            home: '1.55',
            away: '2.45',
            origin: 'remote',
            spread: { line: -6.5, homeOdds: 1.91, awayOdds: 1.91, homeAmerican: '-110', awayAmerican: '-110' },
            total: { line: 224.5, overOdds: 1.95, underOdds: 1.87, overAmerican: '-105', underAmerican: '-115' },
          },
        ],
      ]),
      bookmaker: 'ESPN',
      isDemoOdds: false,
    };

    renderBrowser([priced], { source: 'espn-live', sport: 'basketball' });

    const row = screen.getByRole('link', {
      name: /View match centre for Boston Celtics versus New York Knicks/i,
    });
    expect(row.textContent).toContain('-6.5');
    expect(row.textContent).toContain('O/U 224.5');
    // Screen readers get the markets too, not just the arrows.
    expect(screen.getByLabelText(/Odds: 1 1.55, 2 2.45\. spread -6.5, total 224.5/)).toBeDefined();
  });

  it('leaves the point-market line off a sport without one', () => {
    const priced = match({
      id: 7006,
      status: 'scheduled',
      scheduleDate: 'Mar 8',
      odds: { home: '2.10', draw: '3.40', away: '3.10' },
    });
    renderBrowser([priced], { source: 'espn-live', sport: 'basketball' });
    const row = screen.getByRole('link', {
      name: /View match centre for Manchester City versus Liverpool/i,
    });
    expect(row.textContent).not.toContain('O/U');
  });
});

describe('SportMatchBrowser schedule tab', () => {
  it('groups fixtures by day and names the competition on each row', () => {
    renderBrowser();
    fireEvent.click(screen.getByRole('tab', { name: 'Schedule · 2' }));
    const today = formatMatchDay(kickoffAt)!;
    expect(screen.getByRole('heading', { name: today })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Mar 8' })).toBeDefined();
    const row = screen.getByRole('link', {
      name: /View match centre for Manchester United versus Newcastle/i,
    });
    expect(row.textContent).toContain('Premier League');
  });
});

describe('SportMatchBrowser source badge', () => {
  it('names the feed behind the list', () => {
    const { unmount } = renderBrowser();
    expect(screen.getByRole('status').textContent).toMatch(/demo data/i);
    unmount();

    renderBrowser(FIXTURES, { source: 'espn-live' });
    expect(screen.getByRole('status').textContent).toMatch(/live via espn/i);
  });
});
