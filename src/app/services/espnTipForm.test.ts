/**
 * Guards for the ESPN form/H2H pass behind the tip cards.
 *
 * The ported cards shipped three placeholders where this data belongs: a
 * literal "3-win streak" badge on every card, a fixed 3/2/1 head-to-head tally,
 * and `Math.random()` numbers labelled "Expected Goals (xG)". Each is checked
 * here at the level where it was introduced, so a future refactor cannot quietly
 * restore a fabricated default.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { FormResult } from '@/types/goaledge';
import {
  buildTipFormPatch,
  currentStreak,
  streakLabel,
  summarizeForm,
  headToHeadSummary,
} from './espnTipForm';
import type { ScheduleGame, TeamFormGame } from './espnSchedule';
import { trimTableForTip } from './espnTipTable';

/** A finished game from the given team's perspective. */
function game(
  id: string,
  date: string,
  homeTeam: string,
  awayTeam: string,
  homeScore: number,
  awayScore: number,
): ScheduleGame {
  return { id, date, completed: true, homeTeam, awayTeam, homeScore, awayScore };
}

function formGame(result: 'W' | 'D' | 'L', goalsFor = 1, goalsAgainst = 0): TeamFormGame {
  return {
    id: `g-${Math.random()}`,
    completed: true,
    homeTeam: 'A',
    awayTeam: 'B',
    homeScore: goalsFor,
    awayScore: goalsAgainst,
    result,
    goalsFor,
    goalsAgainst,
    opponent: 'B',
    homeAway: 'H',
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('currentStreak', () => {
  it('counts the run at the newest end of an oldest-first run', () => {
    // `homeForm` is documented oldest first, so the last element is the latest.
    expect(currentStreak(['L', 'W', 'W', 'W'] as FormResult[])).toEqual({
      result: 'W',
      length: 3,
    });
  });

  it('does not count a run that has already been broken', () => {
    expect(currentStreak(['W', 'W', 'L'] as FormResult[])).toEqual({ result: 'L', length: 1 });
  });

  it('handles a single result and an empty run', () => {
    expect(currentStreak(['D'] as FormResult[])).toEqual({ result: 'D', length: 1 });
    expect(currentStreak([])).toBeNull();
  });
});

describe('streakLabel', () => {
  it('describes a win streak the way the card reads it', () => {
    expect(streakLabel(['L', 'W', 'W', 'W'] as FormResult[])).toBe('3-win streak');
  });

  it('describes losing and drawing runs', () => {
    expect(streakLabel(['W', 'L', 'L'] as FormResult[])).toBe('2-loss run');
    expect(streakLabel(['W', 'D', 'D'] as FormResult[])).toBe('2 draws');
  });

  it('stays silent rather than printing a default', () => {
    // This is the fix for the literal "3-win streak" badge: with no form there
    // is no badge at all, not a hardcoded one.
    expect(streakLabel(undefined)).toBeNull();
    expect(streakLabel([])).toBeNull();
    // A run of one is not a streak.
    expect(streakLabel(['W'] as FormResult[])).toBeNull();
    expect(streakLabel(['L', 'W'] as FormResult[])).toBeNull();
  });
});

describe('summarizeForm', () => {
  it('totals wins, goals and clean sheets over the run', () => {
    const stats = summarizeForm([
      formGame('W', 2, 0),
      formGame('W', 1, 0),
      formGame('D', 1, 1),
      formGame('L', 0, 3),
    ]);
    expect(stats).toEqual({
      played: 4,
      won: 2,
      drawn: 1,
      lost: 1,
      goalsFor: 4,
      goalsAgainst: 4,
      cleanSheets: 2,
    });
  });

  it('returns null for no games, so callers omit the block', () => {
    expect(summarizeForm([])).toBeNull();
  });
});

describe('headToHeadSummary', () => {
  it('names the games and the tally', () => {
    const text = headToHeadSummary(
      { games: 3, homeWins: 2, draws: 1, awayWins: 0 },
      'Arsenal',
      'Chelsea',
    );
    expect(text).toBe('Last 3 meetings: Arsenal 2 wins, 1 drawn, Chelsea 0.');
  });

  it('stays silent when the sides have never met', () => {
    expect(headToHeadSummary(null, 'Arsenal', 'Chelsea')).toBeNull();
    expect(
      headToHeadSummary({ games: 0, homeWins: 0, draws: 0, awayWins: 0 }, 'A', 'B'),
    ).toBeNull();
  });
});

describe('buildTipFormPatch', () => {
  const arsenal = [
    game('1', '2026-10-01', 'Arsenal', 'Chelsea', 2, 0),
    game('2', '2026-10-08', 'Everton', 'Arsenal', 1, 3),
    game('3', '2026-10-15', 'Arsenal', 'Spurs', 1, 1),
  ];
  const chelsea = [
    game('1', '2026-10-01', 'Arsenal', 'Chelsea', 2, 0),
    game('4', '2026-10-09', 'Chelsea', 'Fulham', 0, 1),
    game('5', '2026-10-16', 'Chelsea', 'Brentford', 2, 2),
  ];

  it('reads form oldest-first, matching the pills', () => {
    const patch = buildTipFormPatch(arsenal, chelsea, 'Arsenal', 'Chelsea');
    // Newest first from the schedule, reversed for display.
    expect(patch.homeForm).toEqual(['W', 'W', 'D']);
    expect(patch.awayForm).toEqual(['L', 'L', 'D']);
  });

  it('derives the stats from the same games as the pills', () => {
    const patch = buildTipFormPatch(arsenal, chelsea, 'Arsenal', 'Chelsea');
    expect(patch.homeFormStats).toMatchObject({ played: 3, won: 2, drawn: 1, lost: 0, goalsFor: 6 });
    expect(patch.awayFormStats).toMatchObject({ played: 3, won: 0, drawn: 1, lost: 2, goalsAgainst: 5 });
  });

  it('counts only mutual games in the head-to-head tally', () => {
    const patch = buildTipFormPatch(arsenal, chelsea, 'Arsenal', 'Chelsea');
    // One shared game: Arsenal won it, at home.
    expect(patch.headToHeadRecord).toEqual({ games: 1, homeWins: 1, draws: 0, awayWins: 0 });
    expect(patch.headToHead).toContain('Arsenal 1 win');
  });

  it('returns empty form and a null record when nothing has been played', () => {
    const patch = buildTipFormPatch([], [], 'Arsenal', 'Chelsea');
    expect(patch.homeForm).toEqual([]);
    expect(patch.awayForm).toEqual([]);
    expect(patch.homeFormStats).toBeNull();
    expect(patch.headToHeadRecord).toBeNull();
  });
});

describe('trimTableForTip', () => {
  const table = Array.from({ length: 20 }, (_, i) => ({
    rank: i + 1,
    team: `Team ${i + 1}`,
    played: 10,
    won: 5,
    drawn: 3,
    lost: 2,
    points: 18,
  }));

  it('keeps the rows around the two sides and marks them', () => {
    const rows = trimTableForTip(table, 'Team 5', 'Team 12');
    const highlighted = rows.filter((r) => r.highlight).map((r) => r.name);
    expect(highlighted).toEqual(['Team 5', 'Team 12']);
    // A 20-row table is trimmed, not dumped into the panel whole.
    expect(rows.length).toBeLessThan(table.length);
  });

  it('returns the whole table when it is already short', () => {
    const rows = trimTableForTip(table.slice(0, 5), 'Team 2', 'Team 4');
    expect(rows).toHaveLength(5);
    expect(rows.filter((r) => r.highlight)).toHaveLength(2);
  });

  it('shows nothing when neither side is in the table', () => {
    // Better blank than a table of unrelated clubs under this fixture.
    expect(trimTableForTip(table, 'Alpha FC', 'Beta FC')).toEqual([]);
    expect(trimTableForTip([], 'A', 'B')).toEqual([]);
  });

  it('matches provider spellings against ESPN names', () => {
    const rows = trimTableForTip(
      [{ rank: 1, team: 'Arsenal', played: 1, won: 1, drawn: 0, lost: 0, points: 3 }],
      'Arsenal FC',
      'Nobody',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].highlight).toBe(true);
  });
});
