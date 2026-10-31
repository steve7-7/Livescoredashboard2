import { describe, expect, it } from 'vitest';
import type { EspnMatchOdds } from '@/app/services/espnOdds';
import {
  buildJackpotSlate,
  isPublishableSlip,
  jackpotCandidates,
  JACKPOT_LEGS,
  JACKPOT_MAX_PER_LEAGUE,
  JACKPOT_MIN_LEGS,
  outcomeMark,
} from './jackpotSlate';

/**
 * The jackpot slate is copy that claims a shape ("thirteen legs, like a
 * jackpot") on top of prices the site did not compute. These tests are about
 * the two ways that could go wrong: putting a leg on the slip that nobody can
 * actually back, and letting the slip stop being a jackpot without saying so.
 */

const NOW = new Date('2026-10-31T09:00:00.000Z');

function fixture(overrides: Partial<EspnMatchOdds> = {}): EspnMatchOdds {
  return {
    id: 'espn-1',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    league: 'Premier League',
    kickoffAt: '2026-10-31T15:00:00.000Z',
    homeOdds: 1.9,
    drawOdds: 3.5,
    awayOdds: 4.2,
    sport: 'soccer',
    ...overrides,
  } as EspnMatchOdds;
}

/** n fixtures across `leagues`, all in the future, distinct teams. */
function slate(count: number, leagues: string[] = ['Premier League']): EspnMatchOdds[] {
  return Array.from({ length: count }, (_, i) =>
    fixture({
      id: `ev-${i}`,
      homeTeam: `Home ${i}`,
      awayTeam: `Away ${i}`,
      league: leagues[i % leagues.length],
      kickoffAt: new Date(Date.parse('2026-10-31T12:00:00.000Z') + i * 3600_000).toISOString(),
    }),
  );
}

describe('jackpotCandidates', () => {
  it('keeps only fixtures a punter can still back', () => {
    const rows = [
      fixture({ id: 'future' }),
      // Already kicked off.
      fixture({ id: 'started', kickoffAt: '2026-10-31T08:45:00.000Z' }),
      // No price on one side: a 1X2 slip cannot carry it.
      fixture({ id: 'no-draw', drawOdds: null }),
      // Two-way sports have no draw to call.
      fixture({ id: 'hockey', sport: 'hockey' }),
      // No kickoff: the slip cannot be ordered.
      fixture({ id: 'undated', kickoffAt: undefined }),
    ];

    expect(jackpotCandidates(rows, NOW).map((row) => row.id)).toEqual(['future']);
  });

  it('never lists the same pairing twice', () => {
    const rows = [fixture({ id: 'a' }), fixture({ id: 'b' })];
    expect(jackpotCandidates(rows, NOW)).toHaveLength(1);
  });

  it('orders by kickoff, soonest first', () => {
    const rows = [
      fixture({ id: 'late', kickoffAt: '2026-11-02T20:00:00.000Z' }),
      fixture({ id: 'soon', kickoffAt: '2026-10-31T12:00:00.000Z', homeTeam: 'Spurs', awayTeam: 'Everton' }),
    ];
    expect(jackpotCandidates(rows, NOW).map((row) => row.id)).toEqual(['soon', 'late']);
  });
});

describe('buildJackpotSlate', () => {
  it('builds a full slip from a busy board', () => {
    const legs = buildJackpotSlate(slate(30), { now: NOW });
    expect(legs).toHaveLength(JACKPOT_LEGS);
  });

  it('spreads the slip across competitions before it doubles up on one', () => {
    const legs = buildJackpotSlate(slate(30, ['Premier League', 'Serie A', 'La Liga']), { now: NOW });
    const byLeague = legs.reduce<Record<string, number>>((acc, leg) => {
      acc[leg.league] = (acc[leg.league] ?? 0) + 1;
      return acc;
    }, {});
    // Every competition on the board contributes; none of them takes the slip.
    expect(Object.keys(byLeague)).toHaveLength(3);
    for (const count of Object.values(byLeague)) {
      expect(count).toBeGreaterThanOrEqual(JACKPOT_MAX_PER_LEAGUE);
      expect(count).toBeLessThan(JACKPOT_LEGS);
    }
  });

  it('backfills the cap when there is only one competition on the board', () => {
    // Two-per-league alone would leave a two-leg stub on a one-league board.
    const legs = buildJackpotSlate(slate(30), { now: NOW });
    expect(legs).toHaveLength(JACKPOT_LEGS);
  });

  it('stops at the fixtures it has rather than padding the slip', () => {
    const legs = buildJackpotSlate(slate(4), { now: NOW });
    expect(legs).toHaveLength(4);
    expect(isPublishableSlip(legs)).toBe(false);
  });

  it('marks the shortest price as the market favourite, without tipping', () => {
    const [leg] = buildJackpotSlate(
      [fixture({ homeOdds: 4.2, drawOdds: 3.5, awayOdds: 1.9 })],
      { now: NOW },
    );
    expect(leg.favourite).toBe('away');
    expect(leg.favouritePrice).toBe(1.9);
    expect(outcomeMark(leg.favourite)).toBe('2');
  });

  it('reads in kickoff order', () => {
    const legs = buildJackpotSlate(slate(10), { now: NOW });
    const times = legs.map((leg) => Date.parse(leg.kickoffAt));
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('produces nothing at all when no fixture is backable', () => {
    expect(buildJackpotSlate([], { now: NOW })).toEqual([]);
    expect(
      buildJackpotSlate([fixture({ kickoffAt: '2026-10-30T15:00:00.000Z' })], { now: NOW }),
    ).toEqual([]);
  });
});

describe('isPublishableSlip', () => {
  it('refuses a handful of fixtures under a jackpot heading', () => {
    expect(isPublishableSlip(slate(2).map((row) => row as never))).toBe(false);
    expect(isPublishableSlip(new Array(JACKPOT_MIN_LEGS).fill({}) as never)).toBe(true);
  });
});
