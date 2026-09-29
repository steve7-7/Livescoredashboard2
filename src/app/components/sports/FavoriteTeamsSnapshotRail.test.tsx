import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const state = vi.hoisted(() => ({ favorites: ['Arsenal'] as string[] }));
vi.mock('@/app/hooks/useFavoriteTeams', () => ({ useFavoriteTeams: () => state }));

import FavoriteTeamsSnapshotRail from './FavoriteTeamsSnapshotRail';
import type { LiveMatch } from '@/app/data/sportsData';

afterEach(() => { cleanup(); state.favorites = ['Arsenal']; });

const base: LiveMatch = {
  id: 1, sport: 'soccer', league: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
  homeScore: 2, awayScore: 1, time: 'FT', status: 'final', homeColor: '#fff', awayColor: '#000',
  homeAbbr: 'ARS', awayAbbr: 'CHE', kickoffAt: '2026-09-28T18:00:00Z',
};

function renderRail(matches: LiveMatch[]) {
  return render(<MemoryRouter><FavoriteTeamsSnapshotRail matches={matches} activeSport="all" /></MemoryRouter>);
}

describe('FavoriteTeamsSnapshotRail', () => {
  it('shows the next fixture and latest result for followed teams', () => {
    renderRail([
      base,
      { ...base, id: 2, homeTeam: 'Liverpool', awayTeam: 'Arsenal', homeScore: 0, awayScore: 0, status: 'scheduled', time: '3:00 PM', kickoffAt: '2026-10-03T15:00:00Z' },
    ]);
    expect(screen.getByText('Arsenal')).toBeTruthy();
    expect(screen.getByText(/Next:/)).toBeTruthy();
    expect(screen.getByText(/Liverpool vs Arsenal/)).toBeTruthy();
    expect(screen.getByText(/Last:/)).toBeTruthy();
    expect(screen.getByText(/Arsenal 2–1 Chelsea/)).toBeTruthy();
  });

  it('prompts users to follow teams when the favorites list is empty', () => {
    state.favorites = [];
    renderRail([]);
    expect(screen.getByText(/Follow teams with the star/)).toBeTruthy();
  });
});
