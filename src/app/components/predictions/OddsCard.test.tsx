import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { EspnMatchOdds } from '../../services/espnOdds';

const fetchBoardOpinion = vi.fn();
const fetchBoardQuotes = vi.fn();

vi.mock('../../services/espnBoardQuotes', () => ({
  boardRefFor: (row: { leaguePath?: string; eventId?: string; competitionId?: string }) => {
    const [sport, league] = (row.leaguePath ?? '').split('/');
    if (!sport || !league || !row.eventId || !row.competitionId) return null;
    return { sport, league, eventId: row.eventId, competitionId: row.competitionId };
  },
  fetchBoardOpinion: (...args: unknown[]) => fetchBoardOpinion(...args),
  fetchBoardQuotes: (...args: unknown[]) => fetchBoardQuotes(...args),
}));

const { OddsCard } = await import('./OddsCard');

const row = (overrides: Partial<EspnMatchOdds> = {}): EspnMatchOdds => ({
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
  isPremium: false,
  ...overrides,
});

const mount = (overrides: Partial<EspnMatchOdds> = {}) =>
  render(
    <MemoryRouter>
      <OddsCard row={row(overrides)} />
    </MemoryRouter>,
  );

beforeEach(() => {
  fetchBoardOpinion.mockReset().mockResolvedValue(null);
  fetchBoardQuotes.mockReset().mockResolvedValue(null);
});

afterEach(cleanup);

describe('OddsCard', () => {
  it('shows the prices with the implied chance under each one', () => {
    mount();
    expect(screen.getByLabelText('Odds: 1 2.10, X 3.40, 2 3.10')).toBeTruthy();
    // 2.10 → 48%, 3.40 → 29%, 3.10 → 32%.
    expect(screen.getByText('48%')).toBeTruthy();
    expect(screen.getByText('29%')).toBeTruthy();
    expect(screen.getByText('32%')).toBeTruthy();
  });

  it('still links the whole body to the match centre', () => {
    mount();
    const link = screen.getByRole('link', { name: 'View match centre for Arsenal versus Chelsea' });
    expect(link.getAttribute('href')).toBe('/match/401000001');
  });

  it('hides the draw on two-way sports and keeps the point markets', () => {
    mount({
      sport: 'basketball',
      league: 'NBA',
      leaguePath: 'basketball/nba',
      homeOdds: 1.55,
      drawOdds: 15,
      awayOdds: 2.6,
      spread: { line: -5.5, homeOdds: 1.91, awayOdds: 1.91, homeAmerican: '-110', awayAmerican: '-110' },
      total: { line: 224.5, overOdds: 1.91, underOdds: 1.91, overAmerican: '-110', underAmerican: '-110' },
    });
    expect(screen.getByLabelText('Odds: 1 1.55, 2 2.60')).toBeTruthy();
    expect(screen.queryByText('X')).toBeNull();
    expect(screen.getByText('Spread -5.5 · O/U 224.5')).toBeTruthy();
  });

  it('reads ESPN’s model for the fixture and labels it honestly', async () => {
    fetchBoardOpinion.mockResolvedValue({
      home: 58,
      draw: 22,
      away: 20,
      favorite: 'home',
      source: 'predictor',
      eventId: '401000001',
    });
    mount();

    expect(await screen.findByText('ESPN model')).toBeTruthy();
    expect(screen.getByText('1 58%')).toBeTruthy();
    expect(screen.getByText('X 22%')).toBeTruthy();
    expect(screen.getByText('2 20%')).toBeTruthy();
    expect(fetchBoardOpinion).toHaveBeenCalledWith({
      sport: 'soccer',
      league: 'eng.1',
      eventId: '401000001',
      competitionId: '401000001',
    });
  });

  it('labels the fallback source differently from the predictor', async () => {
    fetchBoardOpinion.mockResolvedValue({
      home: 44,
      draw: null,
      away: 56,
      favorite: 'away',
      source: 'probabilities',
      eventId: '401000001',
    });
    mount();

    expect(await screen.findByText('ESPN win prob.')).toBeTruthy();
    expect(screen.getByText('2 56%')).toBeTruthy();
    expect(screen.queryByText(/^X /)).toBeNull();
  });

  it('renders no model strip when ESPN publishes nothing', async () => {
    mount();
    await waitFor(() => expect(fetchBoardOpinion).toHaveBeenCalled());
    expect(screen.queryByText('ESPN model')).toBeNull();
    expect(screen.queryByText('ESPN win prob.')).toBeNull();
  });

  it('skips the model read entirely when the row cannot name an ESPN event', async () => {
    mount({ competitionId: null });
    expect(fetchBoardOpinion).not.toHaveBeenCalled();
    expect(screen.queryByText('ESPN model')).toBeNull();
  });

  it('states the bookmaker margin instead of implying the prices are fair', () => {
    mount();
    // 2.10 / 3.40 / 3.10 → 109.3% → 9.3% margin over a fair book.
    expect(screen.getByText('ESPN · 9.3% margin')).toBeTruthy();
  });

  it('offers a comparison for the fixture', () => {
    mount();
    const compare = screen.getByRole('button', { name: 'Compare prices for Arsenal versus Chelsea' });
    expect(within(compare).getByText('Compare')).toBeTruthy();
  });
});
