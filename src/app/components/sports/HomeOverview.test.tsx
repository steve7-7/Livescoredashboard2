import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import HomeOverview from './HomeOverview';

// Snapshot rows carry the shared match cards' favorite star; stand in with
// an empty list plus a spy so star clicks are observable without a provider.
const favState = vi.hoisted(() => ({
  favorites: [] as string[],
  replaceFavorites: vi.fn<(next: string[]) => void>(),
}));
vi.mock('@/app/hooks/useFavoriteTeams', () => ({
  useFavoriteTeams: () => favState,
}));

const match: LiveMatch = {
  id: 1, sport: 'soccer', league: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
  homeAbbr: 'ARS', awayAbbr: 'CHE', homeColor: '#c8102e', awayColor: '#144481',
  homeScore: 2, awayScore: 1, status: 'live', time: "57'",
};

function mount(matches: LiveMatch[] = [match], source = 'espn-live', onMatchClick = vi.fn()) {
  return render(<MemoryRouter><HomeOverview matches={matches} source={source} onMatchClick={onMatchClick} /></MemoryRouter>);
}

afterEach(() => {
  cleanup();
  favState.replaceFavorites.mockClear();
});

describe('home match snapshot', () => {
  it('shows provider-backed scores with an action to open the match', () => {
    const open = vi.fn();
    mount([match, { ...match, id: 2, status: 'final' }], 'espn-live', open);

    expect(screen.getByRole('heading', { name: 'Live matches' })).toBeTruthy();
    // The live row sits in the Live Now panel; the finished one moved down to
    // Finished — both keep the plain-language scoreline name.
    const scores = screen.getByTestId('home-overview-live-row-1');
    expect(scores.getAttribute('aria-label')).toBe('Arsenal 2 to 1 Chelsea, 57\'');
    fireEvent.click(scores);
    expect(open).toHaveBeenCalledWith(match);
    expect(screen.getByTestId('home-overview-finished-row-2').getAttribute('aria-label')).toBe('Arsenal 2 to 1 Chelsea, 57\'');
    expect(screen.getByRole('link', { name: /View all live scores/ }).getAttribute('href')).toBe('/matches');
  });

  it('lays the snapshot out as Live | Upcoming | Finished dashboard panels', () => {
    const upcoming: LiveMatch = {
      ...match, id: 3, status: 'scheduled', homeTeam: 'Spurs', awayTeam: 'Leeds',
      homeScore: 0, awayScore: 0, time: '3:00 PM', kickoffAt: '2026-09-27T16:30:00Z',
    };
    const finished: LiveMatch = { ...match, id: 4, status: 'final', homeTeam: 'Villa', awayTeam: 'Everton' };
    const liveTwo: LiveMatch = { ...match, id: 5, homeTeam: 'Brighton', awayTeam: 'Palace' };
    mount([match, finished, upcoming, liveTwo], 'espn-live');

    // The three panels sit side by side, each with its own match rows.
    for (const title of ['Live Now', 'Upcoming', 'Finished']) {
      expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    }
    expect(screen.getByTestId('home-overview-live-row-1')).toBeTruthy();
    expect(screen.getByTestId('home-overview-live-row-5')).toBeTruthy();
    expect(screen.getByTestId('home-overview-upcoming-row-3').textContent).toContain('Spurs');
    expect(screen.getByTestId('home-overview-finished-row-4').textContent).toContain('Villa');
    // Upcoming reads as versus, never as a played scoreline.
    expect(screen.getByTestId('home-overview-upcoming-row-3').getAttribute('aria-label')).toContain('Spurs versus Leeds');
  });

  it('keeps favoriting one tap away on the snapshot rows', () => {
    const open = vi.fn();
    mount([match], 'espn-live', open);
    fireEvent.click(screen.getByRole('button', { name: 'Add to favorites' }));
    expect(open).not.toHaveBeenCalled();
    expect(favState.replaceFavorites).toHaveBeenCalledWith(['Arsenal', 'Chelsea']);
  });

  it('labels fallback scores as examples instead of live facts', () => {
    mount([match], 'fallback-demo');

    expect(screen.getByText('Demo scores')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Demo match: Arsenal/ })).toBeTruthy();
    expect(screen.queryByText('Live', { exact: true })).toBeNull();
  });

  it('shows honest empty and loading states without fabricated match rows', () => {
    mount([], 'loading');
    expect(screen.getByRole('status', { name: 'Checking matches' })).toBeTruthy();
    cleanup();
    mount([], 'espn-live');
    expect(screen.getByText('No matches in play right now')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /vs/ })).toBeNull();
  });

  it('fills empty panels with honest empty copy instead of placeholder rows', () => {
    mount([match], 'espn-live');
    expect(screen.getByText('No upcoming fixtures')).toBeTruthy();
    expect(screen.getByText('No finished matches yet')).toBeTruthy();
  });
});
