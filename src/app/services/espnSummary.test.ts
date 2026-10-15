import { afterEach, describe, expect, it, vi } from 'vitest';
import { americanToDecimal, classifyEvent, minuteValue, resolveEspnEvent, clearEspnSummaryCache } from './espnSummary';

afterEach(() => {
  vi.unstubAllGlobals();
  clearEspnSummaryCache();
});

it('resolves match events through the same-origin scoreboard proxy', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ events: [{
    id: '123', competitions: [{ competitors: [
      { homeAway: 'home', team: { displayName: 'Arsenal' } },
      { homeAway: 'away', team: { displayName: 'Chelsea' } },
    ] }],
  }] })));
  vi.stubGlobal('fetch', fetchMock);
  expect(await resolveEspnEvent({ homeTeam: 'Arsenal', awayTeam: 'Chelsea', candidateSlugs: ['soccer/eng.1'] }))
    .toEqual({ eventId: '123', sportSlug: 'soccer/eng.1' });
  expect(fetchMock).toHaveBeenCalledWith('/api/matches/scoreboard?league=soccer%2Feng.1', expect.any(Object));
});

describe('ESPN summary helpers', () => {
  describe('americanToDecimal', () => {
    it('converts positive underdogs', () => {
      expect(americanToDecimal(120)).toBeCloseTo(2.2, 2);
      expect(americanToDecimal('+250')).toBeCloseTo(3.5, 2);
    });
    it('converts negative favourites', () => {
      expect(americanToDecimal(-150)).toBeCloseTo(1.67, 2);
      expect(americanToDecimal('-300')).toBeCloseTo(1.33, 2);
    });
    it('handles null/invalid safely', () => {
      expect(americanToDecimal(null)).toBeNull();
      expect(americanToDecimal(undefined)).toBeNull();
      expect(americanToDecimal('abc')).toBeNull();
      expect(americanToDecimal(0)).toBeNull();
    });
  });

  describe('minuteValue', () => {
    it('extracts the leading integer from a clock label', () => {
      expect(minuteValue("67'")).toBe(67);
      expect(minuteValue('45+2')).toBe(45);
      expect(minuteValue('HT')).toBe(-1);
      expect(minuteValue('')).toBe(-1);
    });
  });

  describe('classifyEvent', () => {
    it('detects goals from explicit scoringPlay flag', () => {
      expect(classifyEvent("23'", 'Kane slots it home', '', true)).toBe('goal');
    });

    it('detects red cards from keyword', () => {
      expect(classifyEvent("71'", 'Second yellow — Bissouma is sent off', '')).toBe('red');
      expect(classifyEvent("55'", 'Straight red for a studs-up challenge', '')).toBe('red');
    });

    it('detects yellow cards', () => {
      expect(classifyEvent("31'", 'Booked for a late challenge', '')).toBe('yellow');
    });

    it('detects substitutions', () => {
      expect(classifyEvent("78'", 'Rashford replaces Garnacho', '')).toBe('substitution');
      expect(classifyEvent("82'", 'Comes on for Saka', '')).toBe('substitution');
    });

    it('falls back to "other" for generic commentary', () => {
      expect(classifyEvent("40'", 'Everton sitting deep and absorbing pressure', '')).toBe('other');
    });
  });
});
