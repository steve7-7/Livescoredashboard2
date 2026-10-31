import { describe, expect, it } from 'vitest';
import { toTip, type NormalizedPrediction } from './predictionTips';

const pred = (overrides: Partial<NormalizedPrediction> = {}): NormalizedPrediction => ({
  id: 'p1',
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  homeLogo: '',
  awayLogo: '',
  league: 'Premier League',
  date: '2026-11-01T15:00:00Z',
  prediction: 'Arsenal to win',
  confidence: 70,
  odds: '2.10',
  ...overrides,
});

describe('toTip — kickoff', () => {
  it('keeps the kickoff instant beside the display label', () => {
    // `matchTime` is "1 Nov, 15:00" — no year, no zone — so the fixture
    // resolver upstream cannot use it. The ISO instant is what finds the match.
    const tip = toTip(pred());
    expect(tip.matchTime).toBe('1 Nov, 15:00');
    expect(tip.kickoffAt).toBe('2026-11-01T15:00:00Z');
  });

  it('stores null rather than an unparseable date', () => {
    expect(toTip(pred({ date: 'sometime next week' })).kickoffAt).toBeNull();
  });
});
