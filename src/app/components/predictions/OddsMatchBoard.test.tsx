import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { fetchOdds } from '@/app/services/matchOdds';
import type { EspnMatchOdds } from '@/app/services/espnOdds';
import {
  OddsMatchBoard,
  abbrOf,
  groupByLeague,
  isTwoWaySport,
  toMatchCentreSeed,
} from './OddsMatchBoard';

/**
 * Matches-with-odds board on the predictions page.
 *
 * Only `fetchOdds` is stubbed: the formatters, grouping and Match Centre seed
 * builders stay real, so a regression in any of them fails here rather than
 * being mocked away.
 */
vi.mock('@/app/services/matchOdds', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/app/services/matchOdds')>();
  return { ...actual, fetchOdds: vi.fn() };
});

const oddsMock = vi.mocked(fetchOdds);

const row = (overrides: Partial<EspnMatchOdds> = {}): EspnMatchOdds => ({
  id: '401000001',
  sport: 'soccer',
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  league: 'Premier League',
  leaguePath: 'soccer/eng.1',
  kickoffAt: '2026-10-20T18:30:00Z',
  venue: 'Emirates Stadium',
  homeLogo: null,
  awayLogo: null,
  eventId: '401000001',
  competitionId: '401000001-comp',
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
  ...overrides,
});

const basketballRow = row({
  id: '401000009',
  sport: 'basketball',
  homeTeam: 'Boston Celtics',
  awayTeam: 'New York Knicks',
  league: 'NBA',
  leaguePath: 'basketball/nba',
  kickoffAt: '2026-10-20T23:00:00Z',
  homeOdds: 1.55,
  // A three-way feed can leak a draw price onto a two-way sport — the row must
  // never render it.
  drawOdds: 15,
  awayOdds: 2.6,
  spread: { line: -5.5, homeOdds: 1.91, awayOdds: 1.91, homeAmerican: '-110', awayAmerican: '-110' },
  total: { line: 224.5, overOdds: 1.91, underOdds: 1.91, overAmerican: '-110', underAmerican: '-110' },
});

const ok = (matches: EspnMatchOdds[]) => ({
  success: true as const,
  bookmaker: 'ESPN BET',
  provider: 'espn' as const,
  oddsType: 'prematch',
  matches,
});

const mount = () =>
  render(
    <MemoryRouter>
      <OddsMatchBoard />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  oddsMock.mockReset();
});

describe('matches-with-odds board', () => {
  it('lists fixtures with real prices, grouped by competition, linking to the match centre', async () => {
    oddsMock.mockResolvedValue(ok([row(), basketballRow]));
    mount();

    const arsenal = await screen.findByRole('link', {
      name: 'View match centre for Arsenal versus Chelsea',
    });
    expect(arsenal.getAttribute('href')).toBe('/match/401000001');

    // Three-way soccer market: home, draw and away boxes with the feed prices.
    expect(within(arsenal).getByLabelText(/Odds: 1 2\.10, X 3\.40, 2 3\.10/)).toBeTruthy();

    // Grouped headings + per-league counts, not one flat list.
    expect(screen.getByRole('heading', { name: 'Premier League' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'NBA' })).toBeTruthy();
    expect(screen.getByText('2 fixtures · ESPN BET')).toBeTruthy();
    expect(screen.getByText(/Pre-match prices via ESPN BET/)).toBeTruthy();
  });

  it('hides the draw box on two-way sports but keeps spread and total lines', async () => {
    oddsMock.mockResolvedValue(ok([basketballRow]));
    mount();

    const nba = await screen.findByRole('link', {
      name: 'View match centre for Boston Celtics versus New York Knicks',
    });
    expect(within(nba).getByLabelText(/Odds: 1 1\.55, 2 2\.60/)).toBeTruthy();
    expect(within(nba).queryByText('X')).toBeNull();
    expect(within(nba).getByText('Spread -5.5 · O/U 224.5')).toBeTruthy();
  });

  it('filters the board by sport without refetching', async () => {
    oddsMock.mockResolvedValue(ok([row(), basketballRow]));
    mount();

    await screen.findByRole('link', { name: 'View match centre for Arsenal versus Chelsea' });
    const nbaChip = screen.getByRole('button', { name: 'Basketball' });
    fireEvent.click(nbaChip);

    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'View match centre for Arsenal versus Chelsea' })).toBeNull();
    });
    expect(
      screen.getByRole('link', { name: 'View match centre for Boston Celtics versus New York Knicks' }),
    ).toBeTruthy();
    expect(nbaChip.getAttribute('aria-pressed')).toBe('true');
    expect(oddsMock).toHaveBeenCalledTimes(1);
  });

  it('holds the grid with skeletons while prices load, instead of a spinner', async () => {
    let release: (value: unknown) => void = () => {};
    oddsMock.mockReturnValue(new Promise((resolve) => {
      release = resolve;
    }));
    const { container } = mount();

    const busy = container.querySelector('[aria-busy="true"]');
    expect(busy).toBeTruthy();
    // Six placeholders — the number of cards a full board shows above the fold.
    expect(busy!.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThanOrEqual(6);
    expect(screen.getByText('Loading pre-match prices…')).toBeTruthy();

    release(ok([row()]));
    expect(
      await screen.findByRole('link', { name: 'View match centre for Arsenal versus Chelsea' }),
    ).toBeTruthy();
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('gives every card a price comparison it can open', async () => {
    oddsMock.mockResolvedValue(ok([row(), basketballRow]));
    mount();

    await screen.findByRole('link', { name: 'View match centre for Arsenal versus Chelsea' });
    expect(screen.getByRole('button', { name: 'Compare prices for Arsenal versus Chelsea' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Compare prices for Boston Celtics versus New York Knicks' }),
    ).toBeTruthy();
  });

  it('shows an honest empty state when the feed has no published prices', async () => {
    oddsMock.mockResolvedValue({
      success: false,
      bookmaker: 'ESPN',
      oddsType: 'prematch',
      matches: [],
      error: 'No usable ESPN odds rows',
    });
    mount();

    expect(await screen.findByText('No pre-match prices available right now')).toBeTruthy();
    expect(screen.queryByText(/temporarily unavailable/i)).toBeNull();
  });

  it('treats an aggregator 200 with zero rows as a quiet slate, not an outage', async () => {
    // What the odds service reports when the board answered but published
    // nothing: success:false with an HTTP-200 error string and no rows.
    oddsMock.mockResolvedValue({
      success: false,
      bookmaker: 'ESPN',
      oddsType: 'prematch',
      matches: [],
      error: 'HTTP 200',
      warnings: ['soccer/eng.1: ESPN scoreboard request failed'],
    });
    mount();

    expect(await screen.findByText('No pre-match prices available right now')).toBeTruthy();
    expect(screen.queryByText('Pre-match odds are temporarily unavailable.')).toBeNull();
  });

  it('reports a real outage and recovers on refresh', async () => {
    oddsMock
      .mockResolvedValueOnce({
        success: false,
        bookmaker: 'ESPN',
        oddsType: 'prematch',
        matches: [],
        error: 'ESPN odds request timed out',
      })
      .mockResolvedValueOnce(ok([row()]));
    mount();

    expect(await screen.findByText('Pre-match odds are temporarily unavailable.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Refresh/ }));

    expect(
      await screen.findByRole('link', { name: 'View match centre for Arsenal versus Chelsea' }),
    ).toBeTruthy();
    expect(screen.queryByText('Pre-match odds are temporarily unavailable.')).toBeNull();
    expect(oddsMock).toHaveBeenCalledTimes(2);
  });
});

describe('odds board helpers', () => {
  it('groups by league, soonest kickoff first, leagues ordered by their first fixture', () => {
    const late = row({ id: '2', eventId: '2', league: 'La Liga', homeTeam: 'Real Madrid', awayTeam: 'Sevilla', kickoffAt: '2026-10-21T20:00:00Z' });
    const early = row({ id: '1', eventId: '1', homeTeam: 'Arsenal', awayTeam: 'Chelsea', kickoffAt: '2026-10-20T18:30:00Z' });
    const later = row({ id: '3', eventId: '3', league: 'La Liga', homeTeam: 'Barcelona', awayTeam: 'Getafe', kickoffAt: '2026-10-22T20:00:00Z' });
    const noKickoff = row({ id: '4', eventId: '4', league: 'Serie A', homeTeam: 'Inter', awayTeam: 'Roma', kickoffAt: undefined });

    const groups = groupByLeague([later, noKickoff, late, early]);
    expect(groups.map((group) => group.league)).toEqual(['Premier League', 'La Liga', 'Serie A']);
    expect(groups[1].rows.map((entry) => entry.homeTeam)).toEqual(['Real Madrid', 'Barcelona']);
  });

  it('never renders a draw for two-way sports', () => {
    expect(isTwoWaySport('basketball')).toBe(true);
    expect(isTwoWaySport('baseball')).toBe(true);
    expect(isTwoWaySport('tennis')).toBe(true);
    expect(isTwoWaySport('mma')).toBe(true);
    expect(isTwoWaySport('soccer')).toBe(false);
    expect(isTwoWaySport('hockey')).toBe(false);
  });

  it('derives short abbreviations from team names', () => {
    expect(abbrOf('Arsenal')).toBe('ARS');
    expect(abbrOf('Boston Celtics')).toBe('BC');
    expect(abbrOf('Real Madrid CF')).toBe('RMC');
  });

  it('seeds the Match Centre with the ESPN event id, kickoff and prices', () => {
    const seed = toMatchCentreSeed(row());
    expect(seed.id).toBe(401000001);
    expect(seed.status).toBe('scheduled');
    expect(seed.espnEventId).toBe('401000001');
    expect(seed.espnLeagueSlug).toBe('soccer/eng.1');
    expect(seed.kickoffAt).toBe('2026-10-20T18:30:00Z');
    expect(seed.odds).toEqual({ home: '2.10', draw: '3.40', away: '3.10' });

    // No moneyline → no fabricated triple on the seed.
    const spreadOnly = toMatchCentreSeed(row({ homeOdds: null, drawOdds: null, awayOdds: null }));
    expect(spreadOnly.odds).toBeUndefined();
  });
});
