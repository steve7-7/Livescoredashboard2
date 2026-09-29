import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import UpcomingKickoffsRail from './UpcomingKickoffsRail';

afterEach(cleanup);

function fixture(overrides: Partial<LiveMatch>): LiveMatch {
  return {
    id: 1,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 0,
    awayScore: 0,
    status: 'scheduled',
    time: '3:00 PM',
    kickoffAt: '2026-10-01T15:00:00Z',
    homeColor: '#fff',
    awayColor: '#000',
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    ...overrides,
  };
}

function mount(matches: LiveMatch[], activeSport: LiveMatch['sport'] | 'all' = 'all', source?: string) {
  return render(<MemoryRouter><UpcomingKickoffsRail matches={matches} activeSport={activeSport} source={source} /></MemoryRouter>);
}

describe('UpcomingKickoffsRail', () => {
  it('shows the next scheduled matches from the active sport and labels demo data', () => {
    mount([
      fixture({ id: 1, homeTeam: 'Later Match', kickoffAt: '2026-10-03T15:00:00Z' }),
      fixture({ id: 2, homeTeam: 'Sooner Match', kickoffAt: '2026-10-02T15:00:00Z' }),
      fixture({ id: 3, sport: 'basketball', homeTeam: 'Different Sport' }),
      fixture({ id: 4, status: 'live', homeTeam: 'Already Live' }),
    ], 'soccer', 'fallback-demo');

    expect(screen.getByText('Demo schedule')).toBeTruthy();
    const rows = screen.getByRole('list').querySelectorAll('li');
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText(/Sooner Match/)).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText(/Later Match/)).toBeTruthy();
    expect(screen.queryByText(/Different Sport/)).toBeNull();
    expect(screen.queryByText(/Already Live/)).toBeNull();
  });

  it('shows a clear empty state and links to Match Center', () => {
    mount([]);
    expect(screen.getByText('No upcoming fixtures in the current score feed.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All matches' }).getAttribute('href')).toBe('/matches');
  });
});
