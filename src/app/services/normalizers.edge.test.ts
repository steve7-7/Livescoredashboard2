import { describe, expect, it } from 'vitest';
import { normalizeMatch } from './normalizers';

// Extra edge cases beyond the main suite — the mapping shims used to handle
// these inconsistently; the typed normalizer must be stable.
describe('normalizeMatch edge cases', () => {
  it('handles score as state.score.current with surrounding spaces', () => {
    const m = normalizeMatch({ state: { score: { current: ' 3 - 0 ' } } });
    expect(m!.homeScore).toBe(3);
    expect(m!.awayScore).toBe(0);
  });

  it('handles status as boolean flags object', () => {
    expect(normalizeMatch({ status: { finished: true } })!.status).toBe('final');
    expect(normalizeMatch({ status: { ongoing: true } })!.status).toBe('live');
    expect(normalizeMatch({ status: { started: true } })!.status).toBe('live');
  });

  it('maps state.description for halftime', () => {
    const m = normalizeMatch({ state: { description: 'Half Time' }, status: '2nd Half' });
    expect(m!.status).toBe('halftime');
  });

  it('does not crash on numbers-as-scores or string scores', () => {
    expect(normalizeMatch({ home_score: '2', away_score: '1' })!.homeScore).toBe(2);
    expect(normalizeMatch({ homeScore: 4, awayScore: 3 })!.homeScore).toBe(4);
  });

  it('keeps ids stable across normalized objects', () => {
    const raw = { id: 99, league: 'x', home_team: 'A', away_team: 'B' };
    expect(normalizeMatch(raw)!.id).toBe(99);
    expect(normalizeMatch(raw)!.id).toBe(normalizeMatch(raw)!.id);
  });

  it('derives abbreviations from team names (max 3 chars, uppercase)', () => {
    const m = normalizeMatch({ home_team: 'Manchester United', away_team: 'LA Lakers' })!;
    expect(m.homeAbbr).toBe('MAN');
    expect(m.awayAbbr).toBe('LA ');
  });

  it('treats empty payload as defaults without throwing', () => {
    const m = normalizeMatch({} as never)!;
    expect(typeof m.id).toBe('number');
    expect(m.homeTeam).toBeTruthy();
    expect(m.status).toBe('live');
  });
});
