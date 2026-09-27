import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import PopularLeaguesRail from './PopularLeaguesRail';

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

describe('popular leagues rail', () => {
  it('links every league to its scores page in a sticky nav', () => {
    render(<MemoryRouter><PopularLeaguesRail matches={[]} /></MemoryRouter>);

    const nav = screen.getByRole('navigation', { name: 'Popular leagues' });
    expect(nav.className).toContain('lg:sticky');
    expect(screen.getByRole('heading', { name: 'Popular Leagues' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Premier League/ }).getAttribute('href')).toBe('/premier-league-live-scores');
    expect(screen.getByRole('link', { name: /NFL/ }).getAttribute('href')).toBe('/nfl-scores');
    expect(screen.getByRole('link', { name: /NBA/ }).getAttribute('href')).toBe('/nba-scores');
    expect(screen.getByRole('link', { name: /Formula 1/ }).getAttribute('href')).toBe('/f1-scores');
  });

  it('counts board rows per league and highlights the selected sport', () => {
    const { container } = render(
      <MemoryRouter><PopularLeaguesRail matches={feed} activeSport="soccer" /></MemoryRouter>,
    );
    // One nav per breakpoint, identical links — scope to the first.
    const nav = within(container.querySelector('nav')!);

    // Two feed rows on the Premier League board slug, one on the NFL slug.
    expect(nav.getByRole('link', { name: /Premier League/ }).textContent).toContain('2');
    expect(nav.getByRole('link', { name: /NFL/ }).textContent).toContain('1');
    expect(nav.getByRole('link', { name: /NBA/ }).textContent).toContain('0');

    // Soccer leagues light up with the soccer filter on; the NFL row doesn't.
    expect(nav.getByRole('link', { name: /Premier League/ }).className).toContain('bg-accent/10');
    expect(nav.getByRole('link', { name: /NFL/ }).className).not.toContain('bg-accent/10');
  });
});
