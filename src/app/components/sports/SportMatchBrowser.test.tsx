import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import { formatKickoffTime, formatMatchDay } from '@/app/services/matchTime';
import { SportMatchBrowser, relativeUpdated } from './SportMatchBrowser';

vi.mock('@/app/services/matchOdds', () => ({
  fetchOdds: vi.fn(async () => ({
    success: false,
    bookmaker: '',
    oddsType: 'prematch',
    matches: [],
    error: 'mocked',
  })),
}));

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

afterEach(cleanup);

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
