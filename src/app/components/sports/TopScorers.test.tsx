import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { fetchTopScorers } from '@/app/services/espnScorers';
import TopScorers from './TopScorers';

vi.mock('@/app/services/espnScorers', () => ({
  SCORER_LEAGUES: [
    { sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' },
    { sportPath: 'soccer', slug: 'esp.1', label: 'La Liga' },
  ],
  fetchTopScorers: vi.fn(),
}));

const fetchScorersMock = vi.mocked(fetchTopScorers);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('TopScorers', () => {
  it('renders live scorers with headshots and club crests', async () => {
    fetchScorersMock.mockResolvedValue([
      {
        rank: 1,
        name: 'Erling Haaland',
        athleteId: '253989',
        headshot: 'https://a.espncdn.com/i/headshots/soccer/players/full/253989.png',
        team: 'Man City',
        teamLogo: 'https://a.espncdn.com/382.png',
        goals: 4,
        assists: 0,
        matches: 4,
      },
    ]);
    render(<TopScorers />);

    expect(await screen.findByText('Erling Haaland')).toBeTruthy();
    expect(
      document.querySelector(
        'img[src="https://a.espncdn.com/i/headshots/soccer/players/full/253989.png"]',
      ),
    ).toBeTruthy();
    expect(document.querySelector('img[src="https://a.espncdn.com/382.png"]')).toBeTruthy();
  });

  it('switches leagues through the tabs', async () => {
    fetchScorersMock.mockImplementation(async (ref) =>
      ref.slug === 'esp.1'
        ? [
            {
              rank: 1,
              name: 'Kylian Mbappé',
              athleteId: '9',
              headshot: 'https://x/9.png',
              team: 'Real Madrid',
              goals: 5,
            },
          ]
        : [],
    );
    render(<TopScorers />);
    // Empty EPL response falls back to the cached cross-league snapshot…
    expect(await screen.findByText('Live data unavailable — cached snapshot')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'La Liga' }));
    expect(await screen.findByText('Kylian Mbappé')).toBeTruthy();
  });
});
