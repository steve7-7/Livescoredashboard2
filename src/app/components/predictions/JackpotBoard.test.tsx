import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fetchOdds } from '@/app/services/matchOdds';
import type { EspnMatchOdds } from '@/app/services/espnOdds';
import { JackpotBoard, slipText } from './JackpotBoard';

vi.mock('@/app/services/matchOdds', () => ({ fetchOdds: vi.fn() }));

const odds = vi.mocked(fetchOdds);

/**
 * The section that answers "jackpot" on the prediction pages.
 *
 * What must stay true: it is only ever built from priced fixtures, it says in
 * plain words that it is not a bookmaker's official list, and it disappears
 * rather than shrinking into a two-leg "jackpot" when the board is quiet.
 */

const future = (hours: number) =>
  new Date(Date.now() + hours * 3600_000).toISOString();

function fixture(index: number, overrides: Partial<EspnMatchOdds> = {}): EspnMatchOdds {
  return {
    id: `ev-${index}`,
    homeTeam: `Home ${index}`,
    awayTeam: `Away ${index}`,
    league: ['Premier League', 'Serie A', 'La Liga'][index % 3],
    kickoffAt: future(2 + index),
    homeOdds: 2.1,
    drawOdds: 3.2,
    awayOdds: 3.6,
    sport: 'soccer',
    ...overrides,
  } as EspnMatchOdds;
}

const respond = (matches: EspnMatchOdds[], overrides: Record<string, unknown> = {}) =>
  odds.mockResolvedValue({
    success: true,
    bookmaker: 'ESPN BET',
    oddsType: 'prematch',
    matches,
    ...overrides,
  } as never);

beforeEach(() => {
  odds.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('JackpotBoard', () => {
  it('numbers a full slip and prices every leg', async () => {
    respond(Array.from({ length: 30 }, (_, i) => fixture(i)));

    render(<JackpotBoard />);

    const legs = await screen.findAllByRole('listitem');
    expect(legs).toHaveLength(13);
    expect(legs[0].getAttribute('data-jackpot-leg')).toBe('1');

    // Numbered, in the slip's own order — the way a jackpot is read.
    expect(legs[12].getAttribute('data-jackpot-leg')).toBe('13');

    // One 1X2 row per leg.
    expect(screen.getAllByText('X')).toHaveLength(13);
  });

  it('says what the section is and what it is not', async () => {
    respond(Array.from({ length: 30 }, (_, i) => fixture(i)));

    render(<JackpotBoard />);

    await screen.findByRole('heading', { name: /jackpot slip/i });
    const copy = document.body.textContent ?? '';
    expect(copy).toContain('not any bookmaker’s official jackpot list');
    expect(copy).toContain('market favourite');
    // Prices are attributed to the feed that published them.
    expect(copy).toContain('ESPN BET');
  });

  it('highlights the shortest price, not a pick of its own', async () => {
    respond([
      ...Array.from({ length: 12 }, (_, i) => fixture(i)),
      fixture(20, { homeOdds: 5.5, drawOdds: 4.0, awayOdds: 1.55, kickoffAt: future(1) }),
    ]);

    render(<JackpotBoard />);

    const legs = await screen.findAllByRole('listitem');
    const highlighted = legs[0].querySelector('.text-accent');
    expect(highlighted?.textContent).toContain('2');
    expect(highlighted?.textContent).toContain('1.55');
  });

  it('renders nothing at all when the board is too thin to be a jackpot', async () => {
    respond([fixture(0), fixture(1), fixture(2)]);

    const { container } = render(<JackpotBoard />);

    await waitFor(() => expect(odds).toHaveBeenCalled());
    expect(container.querySelector('[data-testid="jackpot-slate"]')).toBeNull();
    expect(screen.queryByRole('heading', { name: /jackpot/i })).toBeNull();
  });

  it('stays out of the way when the odds feed fails', async () => {
    odds.mockResolvedValue({
      success: false,
      bookmaker: '',
      oddsType: 'prematch',
      matches: [],
      error: 'upstream down',
    } as never);

    const { container } = render(<JackpotBoard />);

    await waitFor(() => expect(odds).toHaveBeenCalled());
    expect(container.querySelector('[data-testid="jackpot-slate"]')).toBeNull();
  });

  it('drops legs whose fixture has already kicked off', async () => {
    respond([
      ...Array.from({ length: 14 }, (_, i) => fixture(i)),
      // In the past — cannot be backed, so it cannot be a leg.
      fixture(99, { kickoffAt: new Date(Date.now() - 3600_000).toISOString() }),
    ]);

    render(<JackpotBoard />);

    await screen.findAllByRole('listitem');
    expect(screen.queryByText('Home 99')).toBeNull();
  });

  it('copies the slip in the shape a punter can paste into a betslip', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    respond(Array.from({ length: 30 }, (_, i) => fixture(i)));

    render(<JackpotBoard />);
    await screen.findAllByRole('listitem');

    fireEvent.click(screen.getByRole('button', { name: /Copy slip/i }));

    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied.split('\n')).toHaveLength(13);
    expect(copied.split('\n')[0]).toMatch(/^1\. Home \d+ v Away \d+ — [1X2] @ \d\.\d\d$/);
    expect(await screen.findByText('Slip copied')).toBeTruthy();
  });
});

describe('slipText', () => {
  it('marks each leg with the market favourite', () => {
    const text = slipText([
      {
        id: 'a',
        homeTeam: 'Arsenal',
        awayTeam: 'Chelsea',
        league: 'Premier League',
        kickoffAt: future(2),
        prices: { home: 1.72, draw: 3.8, away: 4.5 },
        favourite: 'home',
        favouritePrice: 1.72,
      },
    ]);
    expect(text).toBe('1. Arsenal v Chelsea — 1 @ 1.72');
  });
});
