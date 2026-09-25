import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearStreamListingCache,
  fetchStreamListingMatches,
  mergeStreamListingMatches,
  streamPayloadToLiveMatches,
} from './streamMatches';
import { getLiveStreamMatches } from './streamApi';

/**
 * Stream-listing payloads → feed matches, plus the shared cached listing used
 * to supplement the ESPN-backed scores feeds.
 *
 * The stream listing is used as the scores fallback, so it has to survive
 * every envelope the two upstream proxies have produced, and it has to keep
 * all three lifecycle states — the stream *page* wants in-play football only,
 * but the scores feed shows finished and upcoming matches too.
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

// Only the network boundary is mocked; the payload extractors stay real.
vi.mock('./streamApi', async () => {
  const actual = await vi.importActual<typeof import('./streamApi')>('./streamApi');
  return { ...actual, getLiveStreamMatches: vi.fn() };
});

const fetchMock = vi.mocked(getLiveStreamMatches);

/**
 * AllSports-shaped listing payload (same shape the stream page receives) —
 * already parsed, exactly like `getLiveStreamMatches` resolves it.
 */
function listingPayload(extra: Array<Record<string, unknown>> = []): Record<string, unknown> {
  return {
    success: true,
    matches: [allSportsMatch, ...extra],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  clearStreamListingCache();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(listingPayload());
});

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

describe('mergeStreamListingMatches', () => {
  const base = [
    { homeTeam: 'Manchester City', awayTeam: 'Liverpool', id: 1 },
  ];

  it('returns the base unchanged for an empty listing', () => {
    expect(mergeStreamListingMatches(base, [])).toBe(base);
  });

  it('appends listing rows that the base does not carry, after the base rows', () => {
    const listing = [
      { homeTeam: 'Roma', awayTeam: 'Lazio', id: 2 },
      { homeTeam: 'SJK', awayTeam: 'HIFK', id: 3 },
    ];
    const merged = mergeStreamListingMatches(base, listing);
    expect(merged.map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('drops listing rows whose team pair duplicates a base row (case/punctuation-insensitive)', () => {
    const listing = [{ homeTeam: 'manchester  city!', awayTeam: 'Liverpool.', id: 2 }];
    expect(mergeStreamListingMatches(base, listing)).toBe(base);
  });

  it('keeps an empty base intact and returns the listing rows', () => {
    const listing = [{ homeTeam: 'Roma', awayTeam: 'Lazio', id: 2 }];
    const merged = mergeStreamListingMatches([], listing);
    expect(merged.map((m) => m.id)).toEqual([2]);
  });

  it('dedupes repeated team pairs within the listing itself', () => {
    const listing = [
      { homeTeam: 'Roma', awayTeam: 'Lazio', id: 2 },
      { homeTeam: 'ROMA', awayTeam: 'lazio', id: 3 },
    ];
    expect(mergeStreamListingMatches(base, listing).map((m) => m.id)).toEqual([1, 2]);
  });
});

describe('fetchStreamListingMatches', () => {
  it('resolves the listing as feed matches', async () => {
    const matches = await fetchStreamListingMatches();
    expect(matches.map((m) => m.homeTeam)).toEqual(['Roma']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('coalesces concurrent callers into one upstream call', async () => {
    let resolveListing!: (value: unknown) => void;
    fetchMock.mockReset();
    fetchMock.mockReturnValue(
      new Promise((resolve) => {
        resolveListing = resolve;
      }),
    );

    // Both callers get the same in-flight promise; do not await it yet — the
    // listing is still pending by design.
    const both = Promise.all([fetchStreamListingMatches(), fetchStreamListingMatches()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveListing(listingPayload());
    const [a, b] = await both;
    expect(a).toBe(b);
  });

  it('serves repeat calls from the TTL cache', async () => {
    await fetchStreamListingMatches();
    await fetchStreamListingMatches();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries immediately after a failed listing (failures are not cached)', async () => {
    fetchMock.mockRejectedValueOnce(new Error('quota'));
    expect(await fetchStreamListingMatches()).toEqual([]);

    expect(await fetchStreamListingMatches()).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('never throws when the listing endpoint rejects', async () => {
    fetchMock.mockRejectedValue(new Error('boom'));
    await expect(fetchStreamListingMatches()).resolves.toEqual([]);
  });
});
