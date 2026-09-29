import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import PopularLeagueCards from './PopularLeagueCards';

vi.mock('@/app/hooks/useSportFilter', () => ({
  useSportFilter: vi.fn(() => ({ sport: 'all', searchQuery: '', setSport: vi.fn(), setSearchQuery: vi.fn() })),
}));

import { useSportFilter } from '@/app/hooks/useSportFilter';
const setSportFilterSport = (sport: string) => {
  (useSportFilter as ReturnType<typeof vi.fn>).mockReturnValue({ sport, searchQuery: '', setSport: vi.fn(), setSearchQuery: vi.fn() });
};

afterEach(cleanup);

const feed: LiveMatch[] = [
  {
    id: 1, sport: 'soccer', league: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
    homeAbbr: 'ARS', awayAbbr: 'CHE', homeColor: '#c8102e', awayColor: '#144481',
    homeScore: 1, awayScore: 0, status: 'live', time: "20'", espnLeagueSlug: 'soccer/eng.1',
  },
  {
    id: 2, sport: 'soccer', league: 'Premier League', homeTeam: 'Spurs', awayTeam: 'Leeds',
    homeAbbr: 'TOT', awayAbbr: 'LEE', homeColor: '#fff', awayColor: '#000',
    homeScore: 0, awayScore: 0, status: 'scheduled', time: '3:00 PM', espnLeagueSlug: 'soccer/eng.1',
  },
  {
    id: 3, sport: 'football', league: 'National Football League', homeTeam: 'Chiefs', awayTeam: 'Raiders',
    homeAbbr: 'KC', awayAbbr: 'LV', homeColor: '#e31837', awayColor: '#000',
    homeScore: 7, awayScore: 3, status: 'live', time: 'Q2', espnLeagueSlug: 'football/nfl',
  },
];

describe('popular league cards', () => {
  it('renders every league as a card linked to its scores page', () => {
    render(<MemoryRouter><PopularLeagueCards matches={[]} /></MemoryRouter>);

    expect(screen.getByRole('navigation', { name: 'Popular leagues' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Popular Leagues' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Premier League/ }).getAttribute('href')).toBe('/premier-league-live-scores');
    expect(screen.getByRole('link', { name: /NFL/ }).getAttribute('href')).toBe('/nfl-scores');
    expect(screen.getByRole('link', { name: /NBA/ }).getAttribute('href')).toBe('/nba-scores');
    expect(screen.getByRole('link', { name: /Formula 1/ }).getAttribute('href')).toBe('/f1-scores');
  });

  it('uses the match-panel card chrome and scrolls on phones', () => {
    render(<MemoryRouter><PopularLeagueCards matches={[]} /></MemoryRouter>);
    const row = screen.getByTestId('popular-league-cards');
    // Phones scroll sideways; lg settles into the six-column grid.
    expect(row.className).toContain('overflow-x-auto');
    expect(row.className).toContain('lg:grid-cols-6');
    for (const link of [...row.querySelectorAll('a')].slice(0, 4)) {
      expect(link.className).toContain('rounded-xl border');
      expect(link.className).toContain('bg-card');
    }
  });

  it('counts board rows per league and highlights the selected sport', () => {
    setSportFilterSport('soccer');
    try {
      render(<MemoryRouter><PopularLeagueCards matches={feed} /></MemoryRouter>);

      // Two feed rows on the Premier League board slug, one on the NFL slug.
      expect(screen.getByRole('link', { name: /Premier League/ }).textContent).toContain('2 matches');
      expect(screen.getByRole('link', { name: /NFL/ }).textContent).toContain('1 match');
      // The accessible name carries the count; the visible line shows 0 too.
      expect(screen.getByRole('link', { name: /NBA — 0 matches/ })).toBeTruthy();

      // Soccer leagues light up with the soccer filter on; the NFL card doesn't.
      expect(screen.getByRole('link', { name: /Premier League/ }).className).toContain('bg-accent/10');
      expect(screen.getByRole('link', { name: /NFL/ }).className).not.toContain('bg-accent/10');
    } finally {
      setSportFilterSport('all');
    }
  });
});
