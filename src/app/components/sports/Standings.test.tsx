import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { fetchConferenceTables, fetchLeagueTable } from '@/app/services/espnStandings';
import { standings } from '@/app/data/sportsData';
import Standings from './Standings';

vi.mock('@/app/services/espnStandings', () => ({
  TABLE_LEAGUES: [
    { sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' },
    { sportPath: 'soccer', slug: 'esp.1', label: 'La Liga' },
    { sportPath: 'hockey', slug: 'mens-college-hockey', label: 'NCAA M Hockey' },
  ],
  CONFERENCE_TABLE_LEAGUES: [{ sportPath: 'basketball', slug: 'nba', label: 'NBA' }],
  fetchLeagueTable: vi.fn(),
  fetchConferenceTables: vi.fn(),
}));

const fetchTableMock = vi.mocked(fetchLeagueTable);
const fetchConferenceMock = vi.mocked(fetchConferenceTables);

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

  it('swaps the D column for OT on hockey tables', async () => {
    fetchTableMock.mockImplementation(async (ref) =>
      ref.slug === 'mens-college-hockey'
        ? {
            seasonLabel: '2026-27',
            rows: [
              {
                rank: 1,
                team: 'Denver Pioneers',
                shortName: 'Denver',
                abbr: 'DU',
                played: 30,
                won: 20,
                drawn: 0,
                otl: 3,
                lost: 7,
                gf: 88,
                ga: 51,
                gd: 37,
                points: 43,
              },
            ],
          }
        : table('2026-2027', 'Manchester City'),
    );
    render(<Standings standings={standings} />);
    await screen.findByText('Manchester City');
    // Soccer uses the D header…
    expect(screen.getByText('D')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'NCAA M Hockey' }));
    expect(await screen.findByText('Denver Pioneers')).toBeTruthy();
    // …hockey relabels the slot OT and shows overtime losses (3).
    expect(screen.queryByText('D')).toBeNull();
    expect(screen.getByText('OT')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    // GA renders its own column (regression: it used to repeat GF's 88).
    expect(screen.getByText('51')).toBeTruthy();
    expect(screen.getByText('88')).toBeTruthy();
  });

  it('shows the NBA as conference tables with an East/West picker', async () => {
    fetchTableMock.mockResolvedValue(table('2026-2027', 'Manchester City'));
    fetchConferenceMock.mockResolvedValue({
      groups: [
        { name: 'Eastern Conference', table: table('2026-27', 'Boston Celtics') },
        { name: 'Western Conference', table: table('2026-27', 'Denver Nuggets') },
      ],
    });
    render(<Standings standings={standings} />);
    await screen.findByText('Manchester City');

    fireEvent.click(screen.getByRole('tab', { name: 'NBA' }));
    expect(await screen.findByText('Boston Celtics')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Eastern Conference' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Western Conference' }));
    expect(await screen.findByText('Denver Nuggets')).toBeTruthy();
    expect(screen.queryByText('Boston Celtics')).toBeNull();
    expect(screen.getByRole('button', { name: 'Western Conference' }).getAttribute('aria-pressed')).toBe('true');
    expect(fetchConferenceMock).toHaveBeenCalledTimes(1);
  });

  it('does not show a conference picker for single-table leagues', async () => {
    fetchTableMock.mockResolvedValue(table('2026-2027', 'Manchester City'));
    render(<Standings standings={standings} />);
    await screen.findByText('Manchester City');
    expect(screen.queryByRole('group', { name: 'Conference' })).toBeNull();
  });
});
