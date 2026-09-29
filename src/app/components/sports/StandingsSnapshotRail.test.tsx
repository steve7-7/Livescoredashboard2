import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const state = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('@/app/services/espnStandings', () => ({
  TABLE_LEAGUES: [{ sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' }],
  fetchLeagueTable: state.fetch,
}));

import StandingsSnapshotRail from './StandingsSnapshotRail';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const table = {
  seasonLabel: '2025-26',
  rows: [
    { rank: 1, team: 'Arsenal', shortName: 'Arsenal', points: 18 },
    { rank: 2, team: 'Manchester City', shortName: 'Man City', points: 16 },
  ],
};

function mount() {
  return render(<MemoryRouter><StandingsSnapshotRail /></MemoryRouter>);
}

describe('StandingsSnapshotRail', () => {
  it('shows a compact live Premier League top five and links to the full table', async () => {
    state.fetch.mockResolvedValue(table);
    mount();
    expect(await screen.findByText('Arsenal')).toBeTruthy();
    expect(screen.getByText('Man City')).toBeTruthy();
    expect(screen.getByText('2025-26')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Full table' }).getAttribute('href')).toBe('/matches#standings');
  });

  it('shows an honest unavailable state when no table is returned', async () => {
    state.fetch.mockResolvedValue(null);
    mount();
    await waitFor(() => expect(screen.getByText('Standings are unavailable right now.')).toBeTruthy());
  });
});
