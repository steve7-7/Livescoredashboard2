import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { EspnMatchOdds } from '../../services/espnOdds';
import type { ProviderQuote } from '../../services/espnBoardQuotes';

const fetchBoardQuotes = vi.fn();

vi.mock('../../services/espnBoardQuotes', () => ({
  boardRefFor: (row: { leaguePath?: string; eventId?: string; competitionId?: string }) => {
    const [sport, league] = (row.leaguePath ?? '').split('/');
    if (!sport || !league || !row.eventId || !row.competitionId) return null;
    return { sport, league, eventId: row.eventId, competitionId: row.competitionId };
  },
  fetchBoardQuotes: (...args: unknown[]) => fetchBoardQuotes(...args),
}));

const { OddsCompareDialog } = await import('./OddsCompareDialog');

const quote = (overrides: Partial<ProviderQuote> = {}): ProviderQuote => ({
  providerId: '2000',
  provider: 'Bet365',
  neutral: false,
  home: null,
  draw: null,
  away: null,
  spreadLine: null,
  homeSpread: null,
  awaySpread: null,
  totalLine: null,
  over: null,
  under: null,
  homeOpen: null,
  awayOpen: null,
  details: null,
  ...overrides,
});

const ROW: EspnMatchOdds = {
  id: '401000001',
  sport: 'soccer',
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  league: 'Premier League',
  leaguePath: 'soccer/eng.1',
  kickoffAt: '2099-10-20T18:30:00Z',
  venue: 'Emirates Stadium',
  homeLogo: null,
  awayLogo: null,
  eventId: '401000001',
  competitionId: '401000001',
  providerName: 'ESPN',
  homeOdds: 2.1,
  drawOdds: 3.4,
  awayOdds: 3.1,
  american: { home: '+110', draw: '+240', away: '+210' },
  spread: null,
  total: null,
  homeForm: [],
  awayForm: [],
  homeRecord: null,
  awayRecord: null,
  isPremium: false,
};

const mount = (onClose = vi.fn(), row: EspnMatchOdds = ROW) =>
  render(<OddsCompareDialog row={row} onClose={onClose} />);

beforeEach(() => {
  fetchBoardQuotes.mockReset();
});

afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
});

describe('OddsCompareDialog', () => {
  it('compares every book and crowns the best price per side', async () => {
    fetchBoardQuotes.mockResolvedValue([
      quote({ provider: 'ESPN', neutral: true, providerId: '100', home: 1.9, draw: 3.5, away: 4 }),
      quote({ provider: 'Bet365', home: 2.05, draw: 3.3, away: 3.8 }),
    ]);
    mount();

    expect(await screen.findByText('2 books')).toBeTruthy();
    const best = screen.getByRole('region', { name: 'Best available prices' });
    // Home is longest at Bet365 (2.05), away at ESPN (4.00).
    expect(within(best).getByText('2.05')).toBeTruthy();
    expect(within(best).getByText('4.00')).toBeTruthy();
    expect(within(best).getByText('+0.15 over worst')).toBeTruthy();

    const table = screen.getByRole('region', { name: 'All books' });
    expect(within(table).getByText('ESPN')).toBeTruthy();
    expect(within(table).getByText('Bet365')).toBeTruthy();
  });

  it('says a single book is a price, not a comparison', async () => {
    fetchBoardQuotes.mockResolvedValue([quote({ provider: 'ESPN', neutral: true, home: 1.9, away: 2.05 })]);
    mount();

    expect(
      await screen.findByText(/Only one book publishes prices for this fixture/),
    ).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Best available prices' })).toBeNull();
  });

  it('falls back to the board’s own price when the read returns nothing', async () => {
    fetchBoardQuotes.mockResolvedValue(null);
    mount();

    expect(await screen.findByText(/Only one set of prices is published/)).toBeTruthy();
    expect(screen.getByText('This fixture')).toBeTruthy();
    // The board's prices, not blanks.
    expect(screen.getByText('2.10')).toBeTruthy();
  });

  it('shows price movement since the opening line', async () => {
    fetchBoardQuotes.mockResolvedValue([
      quote({ provider: 'Bet365', home: 2.05, homeOpen: 1.9 }),
      quote({ provider: 'ESPN', providerId: '100', neutral: true, home: 1.95 }),
    ]);
    mount();

    expect(await screen.findByText('+0.15')).toBeTruthy();
    expect(screen.getByTitle('Opened 1.90')).toBeTruthy();
  });

  it('reports the margin-free fair price and calls it arithmetic', async () => {
    fetchBoardQuotes.mockResolvedValue([quote({ provider: 'ESPN', neutral: true, home: 2.1, draw: 3.4, away: 3.1 })]);
    mount();

    await screen.findByRole('region', { name: 'Fair price' });
    expect(screen.getByText(/not a forecast/)).toBeTruthy();
  });

  it('closes on Escape and on the close button, and locks page scroll while open', async () => {
    fetchBoardQuotes.mockResolvedValue([quote({ provider: 'ESPN', neutral: true, home: 1.9 })]);
    const onClose = vi.fn();
    mount(onClose);

    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Close odds comparison' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('asks for the fixture’s own ESPN event, not the league board', async () => {
    fetchBoardQuotes.mockResolvedValue(null);
    mount();

    await waitFor(() => expect(fetchBoardQuotes).toHaveBeenCalledTimes(1));
    expect(fetchBoardQuotes).toHaveBeenCalledWith({
      sport: 'soccer',
      league: 'eng.1',
      eventId: '401000001',
      competitionId: '401000001',
    });
  });

  it('never offers a draw column on a two-way sport', async () => {
    fetchBoardQuotes.mockResolvedValue([quote({ provider: 'ESPN', neutral: true, home: 1.55, away: 2.6 })]);
    mount(vi.fn(), {
      ...ROW,
      sport: 'basketball',
      league: 'NBA',
      leaguePath: 'basketball/nba',
      homeOdds: 1.55,
      drawOdds: 15,
      awayOdds: 2.6,
    });

    const table = await screen.findByRole('region', { name: 'All books' });
    expect(within(table).queryByRole('columnheader', { name: 'Draw' })).toBeNull();
  });
});
