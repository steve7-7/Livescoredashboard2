import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const state = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('@/app/services/espnScorers', () => ({
  SCORER_LEAGUES: [{ sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' }],
  fetchTopScorers: state.fetch,
}));

import TopScorersSnapshotRail from './TopScorersSnapshotRail';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

function mount() {
  return render(<MemoryRouter><TopScorersSnapshotRail /></MemoryRouter>);
}

describe('TopScorersSnapshotRail', () => {
  it('shows three goal leaders and their totals', async () => {
    state.fetch.mockResolvedValue([
      { rank: 1, name: 'Erling Haaland', athleteId: '1', headshot: '', team: 'Man City', goals: 7 },
      { rank: 2, name: 'Mohamed Salah', athleteId: '2', headshot: '', team: 'Liverpool', goals: 5 },
    ]);
    mount();
    expect(await screen.findByText('Erling Haaland')).toBeTruthy();
    expect(screen.getByText('Mohamed Salah')).toBeTruthy();
    expect(screen.getByLabelText('7 goals')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All scorers' }).getAttribute('href')).toBe('/#standings');
  });

  it('shows an unavailable state if the live leaders feed is empty', async () => {
    state.fetch.mockResolvedValue([]);
    mount();
    await waitFor(() => expect(screen.getByText('Goal-leader data is unavailable right now.')).toBeTruthy());
  });
});
