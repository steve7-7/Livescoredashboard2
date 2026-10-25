// The last-good listing cache: what is kept, what is rejected, and what a bad
// payload does (degrade to "no cache", never throw).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Match } from '@/app/data/mockData';
import {
  STREAM_CACHE_KEY,
  STREAM_CACHE_MAX_AGE_MS,
  STREAM_CACHE_MAX_MATCHES,
  STREAM_CACHE_MAX_UPCOMING,
  clearCachedStreamListing,
  readCachedStreamListing,
  writeCachedStreamListing,
} from './streamListingCache';

function match(overrides: Partial<Match> = {}): Match {
  return {
    id: 'm1',
    sport: 'football',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 1,
    awayScore: 0,
    status: 'live',
    time: "62'",
    league: 'Premier League',
    ...overrides,
  } as Match;
}

const NOW = 1_800_000_000_000;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('readCachedStreamListing', () => {
  it('round-trips a listing with its timestamp', () => {
    writeCachedStreamListing([match()], true, NOW);

    const cached = readCachedStreamListing(NOW + 1000);

    expect(cached).not.toBeNull();
    expect(cached!.matches).toHaveLength(1);
    expect(cached!.matches[0]).toMatchObject({ homeTeam: 'Arsenal', awayTeam: 'Chelsea' });
    expect(cached!.savedAt).toBe(NOW);
    expect(cached!.streamLinksAvailable).toBe(true);
  });

  it('keeps backup-provider cards, including their HLS links', () => {
    writeCachedStreamListing(
      [
        match({
          id: 'alt-lazio-parma',
          streamUrl: 'https://cdn.example.test/lazio.m3u8',
          streamSource: 'fallback',
        }),
      ],
      true,
      NOW,
    );

    const cached = readCachedStreamListing(NOW);

    expect(cached!.matches[0].streamSource).toBe('fallback');
    expect(cached!.matches[0].streamUrl).toContain('.m3u8');
  });

  it('returns nothing once the listing is older than the freshness window', () => {
    writeCachedStreamListing([match()], true, NOW);

    expect(readCachedStreamListing(NOW + STREAM_CACHE_MAX_AGE_MS - 1000)).not.toBeNull();
    expect(readCachedStreamListing(NOW + STREAM_CACHE_MAX_AGE_MS + 1)).toBeNull();
  });

  it('ignores a timestamp from the future (clock jumped backwards)', () => {
    writeCachedStreamListing([match()], true, NOW);

    // Ten minutes in the "future" is implausible; a good listing is not worth
    // trusting from a broken clock.
    expect(readCachedStreamListing(NOW - 10 * 60 * 1000)).toBeNull();
    // Small skew is tolerated — devices are not perfectly synced.
    expect(readCachedStreamListing(NOW - 60 * 1000)).not.toBeNull();
  });

  it('keeps the good rows and drops the malformed ones', () => {
    localStorage.setItem(
      STREAM_CACHE_KEY,
      JSON.stringify({
        savedAt: NOW,
        streamLinksAvailable: true,
        matches: [
          match({ id: 'ok' }),
          { id: 'no-teams' },
          { homeTeam: '', awayTeam: 'X', id: 'blank' },
          'not-an-object',
          { id: 'ok-2', homeTeam: 'Roma', awayTeam: 'Lazio' },
        ],
      }),
    );

    const cached = readCachedStreamListing(NOW);

    expect(cached!.matches.map((m) => m.id)).toEqual(['ok', 'ok-2']);
  });

  it('treats unreadable storage as empty instead of throwing', () => {
    localStorage.setItem(STREAM_CACHE_KEY, '{ not json');

    expect(readCachedStreamListing(NOW)).toBeNull();
  });

  it('rejects a payload with no usable matches', () => {
    localStorage.setItem(
      STREAM_CACHE_KEY,
      JSON.stringify({ savedAt: NOW, matches: [{ nope: true }] }),
    );

    expect(readCachedStreamListing(NOW)).toBeNull();
  });

  it('tolerates localStorage being unavailable', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(readCachedStreamListing(NOW)).toBeNull();
    getItem.mockRestore();
  });
});

describe('writeCachedStreamListing', () => {
  it('never caches fabricated demo cards marked unavailable', () => {
    writeCachedStreamListing([match({ streamUnavailable: true, id: 'demo-1' })], false, NOW);

    expect(readCachedStreamListing(NOW)).toBeNull();
  });

  it('keeps only the playable rows when the list mixes dead and live cards', () => {
    writeCachedStreamListing(
      [match({ id: 'dead', streamUnavailable: true }), match({ id: 'live' })],
      true,
      NOW,
    );

    expect(readCachedStreamListing(NOW)!.matches.map((m) => m.id)).toEqual(['live']);
  });

  it('caps how many cards are stored', () => {
    const many = Array.from({ length: STREAM_CACHE_MAX_MATCHES + 40 }, (_unused, index) =>
      match({ id: `m-${index}` }),
    );

    writeCachedStreamListing(many, true, NOW);

    expect(readCachedStreamListing(NOW)!.matches).toHaveLength(STREAM_CACHE_MAX_MATCHES);
  });

  it('does nothing when storage rejects the write', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });

    expect(() => writeCachedStreamListing([match()], true, NOW)).not.toThrow();
    setItem.mockRestore();
  });

  it('ignores an empty list so a failed refresh cannot erase a good cache', () => {
    writeCachedStreamListing([match()], true, NOW);
    writeCachedStreamListing([], true, NOW + 1000);

    expect(readCachedStreamListing(NOW + 1000)!.matches).toHaveLength(1);
  });
});

describe('clearCachedStreamListing', () => {
  it('removes the stored listing', () => {
    writeCachedStreamListing([match()], true, NOW);
    clearCachedStreamListing();

    expect(readCachedStreamListing(NOW)).toBeNull();
  });
});

describe('upcoming fixtures in the cache', () => {
  function upcoming(overrides: Partial<Match> = {}): Match {
    return match({ id: 'up-1', status: 'upcoming', time: '21:00', homeScore: 0, awayScore: 0, ...overrides });
  }

  it('round-trips the upcoming list so the section paints before the fetch', () => {
    writeCachedStreamListing([match()], true, NOW, [upcoming()]);

    const cached = readCachedStreamListing(NOW)!;
    expect(cached.matches).toHaveLength(1);
    expect(cached.upcoming).toHaveLength(1);
    expect(cached.upcoming[0].homeTeam).toBe('Arsenal');
  });

  it('reads a cache written before upcoming fixtures existed', () => {
    // The shape on disk from any earlier version of the app.
    localStorage.setItem(
      STREAM_CACHE_KEY,
      JSON.stringify({ matches: [match()], savedAt: NOW, streamLinksAvailable: true }),
    );

    const cached = readCachedStreamListing(NOW)!;
    expect(cached.matches).toHaveLength(1);
    expect(cached.upcoming).toEqual([]);
  });

  it('caps how many upcoming fixtures are stored', () => {
    const many = Array.from({ length: STREAM_CACHE_MAX_UPCOMING + 10 }, (_unused, index) =>
      upcoming({ id: `up-${index}` }),
    );

    writeCachedStreamListing([match()], true, NOW, many);

    expect(readCachedStreamListing(NOW)!.upcoming).toHaveLength(STREAM_CACHE_MAX_UPCOMING);
  });

  it('drops malformed upcoming rows instead of the whole cache', () => {
    writeCachedStreamListing([match()], true, NOW, [
      upcoming(),
      { id: 'broken' } as unknown as Match,
    ]);

    expect(readCachedStreamListing(NOW)!.upcoming.map((m) => m.id)).toEqual(['up-1']);
  });
});
