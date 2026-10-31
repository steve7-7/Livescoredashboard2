import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { fetchOdds, type MatchOdds, type OddsOptions, type OddsResponse } from '@/app/services/matchOdds';
import type { EspnMatchOdds } from '@/app/services/espnOdds';
import { OddsPanel } from './OddsPanel';

/**
 * OddsPanel behaviour.
 *
 * Only `fetchOdds` is stubbed — the pure helpers the panel renders with
 * (`favouriteLabel`, `impliedProbability`, `formatOdds`) stay real, so a
 * mistake in the odds maths shows up here rather than being mocked away.
 */
vi.mock('@/app/services/matchOdds', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/app/services/matchOdds')>();
  return { ...actual, fetchOdds: vi.fn() };
});

const fetchOddsMock = vi.mocked(fetchOdds);

const espnRow: EspnMatchOdds = {
  id: '401000001',
  sport: 'football',
  homeTeam: 'Seattle Seahawks',
  awayTeam: 'New England Patriots',
  league: 'NFL',
  leaguePath: 'football/nfl',
  kickoffAt: '2026-10-20T17:00:00Z',
  venue: null,
  homeLogo: null,
  awayLogo: null,
  eventId: '401000001',
  competitionId: '401000001-comp',
  providerName: 'ESPN',
  homeOdds: 1.5,
  drawOdds: null,
  awayOdds: 2.6,
  american: { home: '-200', draw: null, away: '+160' },
  spread: { line: -3.5, homeOdds: 1.909, awayOdds: 1.909, homeAmerican: '-110', awayAmerican: '-110' },
  total: { line: 44.5, overOdds: 1.909, underOdds: 1.909, overAmerican: '-110', underAmerican: '-110' },
  homeForm: [],
  awayForm: [],
  homeRecord: null,
  awayRecord: null,
  isPremium: false,
};

const drawRow: MatchOdds = {
  id: '401000002',
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  league: 'Premier League',
  homeOdds: 2.1,
  drawOdds: 3.4,
  awayOdds: 3.1,
};

const ok = (matches: MatchOdds[], bookmaker = 'ESPN'): OddsResponse => ({
  success: true,
  bookmaker,
  oddsType: 'prematch',
  matches,
});

const failed = (error: string): OddsResponse => ({
  success: false,
  bookmaker: '',
  oddsType: 'prematch',
  matches: [],
  error,
});

function stubOdds(response: OddsResponse) {
  fetchOddsMock.mockImplementation(async (_opts: OddsOptions = {}) => response);
}

beforeEach(() => {
  fetchOddsMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('request shape', () => {
  it('asks the feed for the sport, never for the app match id', async () => {
    stubOdds(ok([espnRow]));
    render(<OddsPanel matchId={999} homeTeam="Seattle Seahawks" awayTeam="New England Patriots" sport="football" />);

    await waitFor(() => expect(fetchOddsMock).toHaveBeenCalled());
    const opts = fetchOddsMock.mock.calls[0][0]!;
    expect(opts.sport).toBe('football');
    expect(opts.oddsType).toBe('prematch');
    expect(opts).not.toHaveProperty('providers');
    expect(opts).not.toHaveProperty('matchId');
    expect(opts).not.toHaveProperty('bookmakerName');
  });

  it('shows the feed attribution', async () => {
    stubOdds(ok([espnRow]));
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    expect((await screen.findAllByText('ESPN')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /draftkings/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /stake/i })).toBeNull();
    expect(screen.queryByRole('group', { name: /odds provider/i })).toBeNull();
  });
});

describe('market detail', () => {
  it('renders spread, total and American prices alongside the decimal triple', async () => {
    stubOdds(ok([espnRow]));
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    expect(await screen.findByText('1.50')).toBeTruthy();
    expect(screen.getByText('2.60')).toBeTruthy();
    expect(screen.getByText('-200')).toBeTruthy();
    expect(screen.getByText('+160')).toBeTruthy();

    expect(screen.getByText('Spread')).toBeTruthy();
    expect(screen.getByText('-3.5')).toBeTruthy();
    expect(screen.getByText('+3.5')).toBeTruthy();

    expect(screen.getByText('Total')).toBeTruthy();
    expect(screen.getByText('O 44.5')).toBeTruthy();
    expect(screen.getByText('U 44.5')).toBeTruthy();

    // Implied probability still comes from the real helper, not a mock.
    expect(screen.getByText('67%')).toBeTruthy();
  });

  it('renders the three-way grid for a draw market', async () => {
    stubOdds(ok([drawRow]));
    render(<OddsPanel homeTeam="Arsenal" awayTeam="Chelsea" />);

    expect(await screen.findByText('3.40')).toBeTruthy();
    expect(screen.getByText('Draw')).toBeTruthy();
    expect(screen.queryByText('Spread')).toBeNull();
    expect(screen.queryByText('Total')).toBeNull();
  });

  it('uses a two-column layout when a sport has no draw price', async () => {
    stubOdds(ok([espnRow]));
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);
    const price = await screen.findByText('1.50');
    expect(screen.queryByText('Draw')).toBeNull();
    expect(price.parentElement?.parentElement?.className).toContain('grid-cols-2');
  });
});

describe('fixture joins', () => {
  it('joins a row by team name when the app matchId cannot match', async () => {
    stubOdds(ok([espnRow]));
    // Our id is 999; ESPN's is 401000001. The join has to be by side names.
    render(<OddsPanel matchId={999} homeTeam="Seattle Seahawks" awayTeam="New England Patriots" sport="football" />);

    expect(await screen.findByText('1.50')).toBeTruthy();
    expect(screen.queryByText(/No odds are posted/i)).toBeNull();
  });

  it('matches sides even when the feed abbreviates them', async () => {
    stubOdds(ok([{ ...espnRow, homeTeam: 'SEA Seahawks', awayTeam: 'NE Patriots' }]));
    render(<OddsPanel matchId={999} homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    expect(await screen.findByText('1.50')).toBeTruthy();
  });

  it('says so when nothing matches, rather than showing the wrong fixture', async () => {
    stubOdds(ok([espnRow]));
    render(<OddsPanel matchId={999} homeTeam="Dallas Cowboys" awayTeam="New York Giants" />);

    const panel = await screen.findByText(/No odds are posted for this match yet/i);
    expect(within(panel.parentElement!).queryByText('1.50')).toBeNull();
  });
});

describe('premium flag', () => {
  it('badges premium rows without hiding their prices', async () => {
    const premiumRow: EspnMatchOdds = { ...espnRow, isPremium: true };
    stubOdds(ok([premiumRow]));
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    expect(await screen.findByText('1.50')).toBeTruthy();
    expect(screen.getByText('Premium')).toBeTruthy();
  });

  it('shows no badge on free rows', async () => {
    stubOdds(ok([espnRow]));
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    expect(await screen.findByText('1.50')).toBeTruthy();
    expect(screen.queryByText('Premium')).toBeNull();
  });
});

describe('failure handling', () => {
  it('explains an unavailable feed instead of rendering empty price boxes', async () => {
    stubOdds(failed('Odds aggregation failed'));
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    expect(await screen.findByText(/Odds are temporarily unavailable/i)).toBeTruthy();
    expect(screen.getByText(/Odds aggregation failed/)).toBeTruthy();
    expect(fetchOddsMock).toHaveBeenCalledTimes(1);
  });

  it('offers a refresh button that re-queries the feed', async () => {
    stubOdds(ok([espnRow]));
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    await waitFor(() => expect(fetchOddsMock).toHaveBeenCalledTimes(1));
    screen.getByRole('button', { name: /refresh/i }).click();
    await waitFor(() => expect(fetchOddsMock).toHaveBeenCalledTimes(2));
  });
});

describe('fair market', () => {
  it('shows no-vig chances and the book margin for a three-way market', async () => {
    // 2.10 / 3.40 / 3.10 implied = 47.6 + 29.4 + 32.3 = 109.3%, i.e. a 9.3%
    // margin. Dividing it out gives 43.6 / 26.9 / 29.5.
    stubOdds(ok([drawRow]));
    render(<OddsPanel homeTeam="Arsenal" awayTeam="Chelsea" />);

    expect(await screen.findByText('Fair chance · no vig')).toBeTruthy();
    expect(screen.getByText('Book margin 9.3%')).toBeTruthy();
    expect(screen.getByText('43.6%')).toBeTruthy();
    expect(screen.getByText('26.9%')).toBeTruthy();
    expect(screen.getByText('29.5%')).toBeTruthy();
  });

  it('splits an over/under market into fair chances', async () => {
    stubOdds(ok([espnRow]));
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    await screen.findByText('O 44.5');
    // 1.909 both ways is a 4.8% margin, so each side is 50.0% once removed.
    expect(screen.getAllByText('50.0% fair')).toHaveLength(2);
    // The 1X2 strip above measures its own market: 1.50 / 2.60 = 105.1%.
    expect(screen.getByText('Book margin 5.1%')).toBeTruthy();
  });

  it('reports line movement from the published opening snapshot', async () => {
    const moved: EspnMatchOdds = {
      ...espnRow,
      total: {
        line: 2.5,
        overOdds: 1.6,
        underOdds: 2.35,
        overAmerican: '-165',
        underAmerican: '+135',
        openLine: 3.5,
        openOverOdds: 2.25,
        openUnderOdds: 1.6,
      },
    };
    stubOdds(ok([moved]));
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    expect(await screen.findByText(/Line opened 3\.5 → now 2\.5/)).toBeTruthy();
    expect(screen.getByText(/Over 2\.25 → 1\.60/)).toBeTruthy();
  });

  it('says nothing about movement when no opening snapshot was published', async () => {
    stubOdds(ok([espnRow]));
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    await screen.findByText('O 44.5');
    expect(screen.queryByText(/Line opened/)).toBeNull();
    expect(screen.queryByText(/→ now/)).toBeNull();
  });

  it('skips the fair strip when only one side is priced', async () => {
    stubOdds(ok([{ ...drawRow, drawOdds: null, awayOdds: null }]));
    render(<OddsPanel homeTeam="Arsenal" awayTeam="Chelsea" />);

    expect(await screen.findByText('2.10')).toBeTruthy();
    expect(screen.queryByText('Fair chance · no vig')).toBeNull();
  });
});
