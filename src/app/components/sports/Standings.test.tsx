import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { fetchLeagueTable } from '@/app/services/espnStandings';
import { standings } from '@/app/data/sportsData';
import Standings from './Standings';

vi.mock('@/app/services/espnStandings', () => ({
  TABLE_LEAGUES: [
    { sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' },
    { sportPath: 'soccer', slug: 'esp.1', label: 'La Liga' },
  ],
  fetchLeagueTable: vi.fn(),
}));

const fetchTableMock = vi.mocked(fetchLeagueTable);

function table(seasonLabel: string, team: string) {
  return {
    seasonLabel,
    rows: [
      {
        rank: 1,
        team,
        shortName: team,
        abbr: 'TST',
        logo: 'https://a.espncdn.com/crest.png',
        played: 5,
        won: 5,
        drawn: 0,
        lost: 0,
        gf: 13,
        ga: 5,
        gd: 8,
        points: 15,
        zone: 'Champions League',
        zoneColor: '#81D6AC',
      },
    ],
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Standings', () => {
  it('renders the live table with crests and zone legend', async () => {
    fetchTableMock.mockResolvedValue(table('2026-2027', 'Manchester City'));
    render(<Standings standings={standings} />);

    expect(await screen.findByText('Manchester City')).toBeTruthy();
    expect(screen.getByText('2026-2027 · Live')).toBeTruthy();
    const crest = document.querySelector('img[src="https://a.espncdn.com/crest.png"]');
    expect(crest).toBeTruthy();
    expect(screen.getByText('Champions League')).toBeTruthy();
  });

  it('switches leagues through the tabs', async () => {
    fetchTableMock.mockImplementation(async (ref) =>
      ref.slug === 'esp.1' ? table('2026-2027', 'Real Madrid') : table('2026-2027', 'Manchester City'),
    );
    render(<Standings standings={standings} />);
    await screen.findByText('Manchester City');

    fireEvent.click(screen.getByRole('tab', { name: 'La Liga' }));
    expect(await screen.findByText('Real Madrid')).toBeTruthy();
    expect(fetchTableMock).toHaveBeenCalledTimes(2);
  });

  it('falls back to the cached snapshot for the Premier League only', async () => {
    fetchTableMock.mockResolvedValue(null);
    render(<Standings standings={standings} />);

    // The EPL snapshot keeps the section useful…
    expect(await screen.findByText('Live table unavailable — cached snapshot')).toBeTruthy();
    expect(screen.getByText('Manchester City')).toBeTruthy();

    // …but other leagues must not show wrong-league data.
    fireEvent.click(screen.getByRole('tab', { name: 'La Liga' }));
    expect(await screen.findByText(/Couldn't load the La Liga table/)).toBeTruthy();
  });
});
