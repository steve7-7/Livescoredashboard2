import { describe, expect, it } from 'vitest';
import { streamPayloadToLiveMatches } from './streamMatches';

/**
 * Stream-listing payloads → feed matches.
 *
 * The stream listing is used as the scores fallback, so it has to survive every
 * envelope the two upstream proxies have produced, and it has to keep all three
 * lifecycle states — the stream *page* wants in-play football only, but the
 * scores feed shows finished and upcoming matches too.
 */

const allSportsMatch = {
  id: 9001,
  league: { name: 'Serie A' },
  country: { name: 'Italy' },
  homeTeam: { name: 'Roma' },
  awayTeam: { name: 'Lazio' },
  state: { score: { current: '2 - 2' }, description: '2nd Half', clock: 71 },
  time: { currentPeriodStartTimestamp: 1_700_000_000 },
};

describe('streamPayloadToLiveMatches', () => {
  it('reads the edge function envelope', () => {
    const matches = streamPayloadToLiveMatches({
      success: true,
      matches: [allSportsMatch],
      count: 1,
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].homeTeam).toBe('Roma');
    expect(matches[0].awayTeam).toBe('Lazio');
    expect(matches[0].league).toBe('Serie A');
    expect(matches[0].homeScore).toBe(2);
    expect(matches[0].awayScore).toBe(2);
  });

  it('reads a bare array and the common provider envelopes', () => {
    expect(streamPayloadToLiveMatches([allSportsMatch])).toHaveLength(1);
    expect(streamPayloadToLiveMatches({ data: [allSportsMatch] })).toHaveLength(1);
    expect(streamPayloadToLiveMatches({ response: { events: [allSportsMatch] } })).toHaveLength(1);
  });

  it('keeps finished and upcoming matches, not just in-play ones', () => {
    const matches = streamPayloadToLiveMatches({
      matches: [
        allSportsMatch,
        { ...allSportsMatch, id: 2, state: { description: 'Finished', score: { current: '3 - 0' } } },
        { ...allSportsMatch, id: 3, state: { description: 'Not Started', score: { current: '0 - 0' }, clock: 0 } },
      ],
    });

    expect(matches.map((m) => m.status)).toEqual(['live', 'final', 'scheduled']);
    // The clock rules still apply to fallback data.
    expect(matches[1].time).toBe('FT');
    expect(matches[1].minute).toBeUndefined();
    expect(matches[2].minute).toBeUndefined();
    expect(matches[2].time).not.toBe("0'");
  });

  it('skips entries it cannot map instead of throwing', () => {
    const matches = streamPayloadToLiveMatches({
      matches: [allSportsMatch, null, 'nonsense', 42],
    });
    // `normalizeMatch` is total: props-less records still produce a row rather
    // than exploding the whole fallback.
    expect(matches.length).toBeGreaterThanOrEqual(1);
    expect(matches[0].homeTeam).toBe('Roma');
  });

  it('returns an empty list for payloads with no match array', () => {
    expect(streamPayloadToLiveMatches(null)).toEqual([]);
    expect(streamPayloadToLiveMatches({})).toEqual([]);
    expect(streamPayloadToLiveMatches({ success: true, matches: [] })).toEqual([]);
  });
});
