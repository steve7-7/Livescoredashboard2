import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import { formatKickoffTime, formatMatchDay } from '@/app/services/matchTime';
import { SportMatchBrowser } from './SportMatchBrowser';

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
    expect(screen.getByRole('button', { name: 'All · 5' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Live · 1' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Half-time · 1' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Finished · 1' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Upcoming · 2' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Schedule · 2' })).toBeDefined();
  });

  it('filters to one status per tab', () => {
    renderBrowser();
    fireEvent.click(screen.getByRole('button', { name: 'Finished · 1' }));
    expect(
      screen.getByRole('link', { name: /View match centre for Arsenal versus Chelsea/i }),
    ).toBeDefined();
    expect(
      screen.queryByRole('link', { name: /View match centre for Manchester City versus Liverpool/i }),
    ).toBeNull();
  });

  it('explains an empty tab instead of rendering nothing', () => {
    renderBrowser([FIXTURES[0]]);
    fireEvent.click(screen.getByRole('button', { name: 'Finished · 0' }));
    expect(screen.getByText('No finished matches')).toBeDefined();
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
    fireEvent.click(screen.getByRole('button', { name: 'Schedule · 2' }));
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
