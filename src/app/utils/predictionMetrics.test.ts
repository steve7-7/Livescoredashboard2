import { describe, expect, it } from 'vitest';
import {
  VALUE_EDGE_MIN,
  confidenceBand,
  confidenceBandLabel,
  impliedProbability,
  marketLabel,
  valueEdgeLabel,
  valueEdgePoints,
} from './predictionMetrics';

describe('impliedProbability', () => {
  it('converts a decimal price into the chance it claims', () => {
    expect(impliedProbability('1.85')).toBe(54);
    expect(impliedProbability(2)).toBe(50);
    expect(impliedProbability('1.22')).toBe(82);
    expect(impliedProbability(4)).toBe(25);
  });

  it('accepts numbers and trimmed strings alike', () => {
    expect(impliedProbability(' 3.40 ')).toBe(29);
    expect(impliedProbability(3.4)).toBe(29);
  });

  it('refuses anything that is not a usable decimal price', () => {
    expect(impliedProbability(null)).toBeNull();
    expect(impliedProbability(undefined)).toBeNull();
    expect(impliedProbability('')).toBeNull();
    expect(impliedProbability('—')).toBeNull();
    expect(impliedProbability('[object Object]')).toBeNull();
    expect(impliedProbability(0)).toBeNull();
    expect(impliedProbability(-2)).toBeNull();
    expect(impliedProbability(1)).toBeNull();
    expect(impliedProbability(1.0)).toBeNull();
    expect(impliedProbability(500)).toBeNull();
  });

  it('rejects American prices instead of turning the sign into a probability', () => {
    // parseFloat('-185') is finite; a negative implied probability would be a
    // silent lie on the card.
    expect(impliedProbability('-185')).toBeNull();
    expect(impliedProbability('+154')).toBeNull();
  });
});

describe('valueEdgePoints', () => {
  it('measures the model against the market in points', () => {
    expect(valueEdgePoints(74, 54)).toBe(20);
    expect(valueEdgePoints(40, 54)).toBe(-14);
    expect(valueEdgePoints(54, 54)).toBe(0);
  });

  it('has no opinion without a price', () => {
    expect(valueEdgePoints(74, null)).toBeNull();
    expect(valueEdgePoints(undefined, 54)).toBeNull();
    expect(valueEdgePoints('not a number', 54)).toBeNull();
  });

  it('reads numeric strings, which is what the feed sends', () => {
    expect(valueEdgePoints('61', 50)).toBe(11);
  });
});

describe('valueEdgeLabel', () => {
  it('stays silent inside the noise band', () => {
    expect(valueEdgeLabel(null)).toBeNull();
    expect(valueEdgeLabel(0)).toBeNull();
    expect(valueEdgeLabel(VALUE_EDGE_MIN - 1)).toBeNull();
    expect(valueEdgeLabel(-(VALUE_EDGE_MIN - 1))).toBeNull();
  });

  it('prints a signed gap at or beyond the threshold', () => {
    expect(valueEdgeLabel(VALUE_EDGE_MIN)).toEqual({ text: `+${VALUE_EDGE_MIN} pts vs market`, above: true });
    expect(valueEdgeLabel(-VALUE_EDGE_MIN)).toEqual({
      text: `-${VALUE_EDGE_MIN} pts vs market`,
      above: false,
    });
  });
});

describe('confidenceBand', () => {
  it('bands at the card thresholds', () => {
    expect(confidenceBand(74)).toBe('strong');
    expect(confidenceBand(70)).toBe('strong');
    expect(confidenceBand(69)).toBe('fair');
    expect(confidenceBand(55)).toBe('fair');
    expect(confidenceBand(54)).toBe('cautious');
    expect(confidenceBand(0)).toBe('cautious');
  });

  it('treats a missing confidence as cautious rather than strong', () => {
    expect(confidenceBand(undefined)).toBe('cautious');
    expect(confidenceBand(null)).toBe('cautious');
    expect(confidenceBand('n/a')).toBe('cautious');
  });

  it('labels every band', () => {
    expect(confidenceBandLabel('strong')).toBe('Strong');
    expect(confidenceBandLabel('fair')).toBe('Fair');
    expect(confidenceBandLabel('cautious')).toBe('Cautious');
  });
});

describe('marketLabel', () => {
  it('names the classic 1X2 family', () => {
    expect(marketLabel('1', 'Feyenoord win')).toBe('Match result');
    expect(marketLabel('X', 'Draw')).toBe('Match result');
    expect(marketLabel('2', 'VVV-Venlo win')).toBe('Match result');
  });

  it('separates double chance from the straight result', () => {
    expect(marketLabel('1X')).toBe('Double chance');
    expect(marketLabel('X2')).toBe('Double chance');
    expect(marketLabel('12')).toBe('Double chance');
  });

  it('recognises goals markets by slug or prose', () => {
    expect(marketLabel(undefined, 'Over 2.5 Goals')).toBe('Total goals');
    expect(marketLabel('over_25')).toBe('Total goals');
    expect(marketLabel(undefined, 'Under 3.5')).toBe('Total goals');
    expect(marketLabel('gg')).toBe('Both teams to score');
    expect(marketLabel(undefined, 'BTTS')).toBe('Both teams to score');
  });

  it('returns nothing rather than inventing a market', () => {
    expect(marketLabel()).toBeUndefined();
    expect(marketLabel('', '')).toBeUndefined();
    expect(marketLabel(undefined, 'Win either half')).toBeUndefined();
  });
});
