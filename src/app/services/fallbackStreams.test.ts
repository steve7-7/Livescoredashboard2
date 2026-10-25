import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearUpcomingFallbackCache,
  FallbackStreamError,
  hasPlayableStream,
  isPlayableStreamUrl,
  loadFallbackStreams,
  loadUpcomingFallbackStreams,
  normalizeFallbackStreams,
  normalizeUpcomingFallbackStreams,
  pickPlayableServers,
  toFallbackMatch,
  toUpcomingFallbackMatch,
} from './fallbackStreams';

/** A row exactly as the backup provider sends it (captured 2026-10-23). */
const providerRow = {
  match_time: '1792790400',
  match_status: 'live',
  home_team_name: 'Independiente del Valle',
  away_team_name: 'CD Universidad Católica',
  homeTeamScore: '0',
  awayTeamScore: '0',
  league_name: 'LigaPro Serie A',
  servers: [
    {
      name: 'Server 1',
      type: 'referer',
      url: 'https://pull.fmp.live/sla/1-6abe.m3u8?auth_key=1792816201-0-0-55a884',
      header: { referer: 'https://example.test/', 'user-agent': 'Mozilla/5.0' },
    },
    {
      name: 'Server 2',
      type: 'direct',
      url: 'https://pull.niues.live/live/stream-626841_lsd.m3u8?auth_key=1792798206-0-0-144aee',
      header: { 'user-agent': 'Mozilla/5.0' },
    },
    {
      name: 'DRM',
      type: 'drm',
      url: 'https://drm.example.test/live/manifest.mpd|drmScheme=clearkey',
    },
  ],
};

describe('isPlayableStreamUrl', () => {
  it('accepts https HLS links that carry an auth query string', () => {
    expect(
      isPlayableStreamUrl('https://pull.fmp.live/sla/1-6abe.m3u8?auth_key=1792-0-0-abc'),
    ).toBe(true);
  });

  it('accepts progressive mp4', () => {
    expect(isPlayableStreamUrl('https://cdn.example.test/live/clip.mp4')).toBe(true);
  });

  it('rejects everything the browser player cannot open', () => {
    expect(isPlayableStreamUrl('http://pull.example.test/live.m3u8')).toBe(false); // mixed content
    expect(isPlayableStreamUrl('https://drm.example.test/manifest.mpd')).toBe(false); // DRM/DASH
    expect(isPlayableStreamUrl('https://cdn.example.test/live.flv')).toBe(false); // needs a flash/FLV player
    expect(isPlayableStreamUrl('javascript:alert(1)')).toBe(false);
    expect(isPlayableStreamUrl('not a url')).toBe(false);
    expect(isPlayableStreamUrl('')).toBe(false);
    expect(isPlayableStreamUrl(null)).toBe(false);
    expect(isPlayableStreamUrl(42)).toBe(false);
  });
});

describe('pickPlayableServers', () => {
  it('drops DRM and non-https links, and orders direct before referer', () => {
    const servers = pickPlayableServers(providerRow.servers);

    expect(servers.map((server) => server.name)).toEqual(['Server 2', 'Server 1']);
    expect(servers.every((server) => server.url.includes('.m3u8'))).toBe(true);
    // The provider's `header` block is dropped: a browser cannot set Referer.
    expect(servers[0]).not.toHaveProperty('header');
  });

  it('collapses duplicate URLs', () => {
    const duplicated = [
      { name: 'A', type: 'direct', url: 'https://cdn.example.test/s.m3u8' },
      { name: 'B', type: 'direct', url: 'https://cdn.example.test/s.m3u8' },
    ];
    expect(pickPlayableServers(duplicated)).toHaveLength(1);
  });

  it('returns an empty list for junk input', () => {
    expect(pickPlayableServers(undefined)).toEqual([]);
    expect(pickPlayableServers('nope')).toEqual([]);
    expect(pickPlayableServers([null, 7, { url: '' }])).toEqual([]);
  });
});

describe('toFallbackMatch', () => {
  it('maps a provider row into a playable card', () => {
    const match = toFallbackMatch(providerRow, 0);

    expect(match).not.toBeNull();
    expect(match!.homeTeam).toBe('Independiente del Valle');
    expect(match!.awayTeam).toBe('CD Universidad Católica');
    expect(match!.league).toBe('LigaPro Serie A');
    expect(match!.homeScore).toBe(0);
    expect(match!.status).toBe('live');
    expect(match!.streamSource).toBe('fallback');
    expect(match!.streamUnavailable).toBe(false);
    // Best link first — the direct one.
    expect(match!.streamUrl).toContain('pull.niues.live');
    expect(match!.streamServers).toHaveLength(2);
    expect(match!.kickoffAt).toBe(new Date(1792790400 * 1000).toISOString());
  });

  it('gives the same fixture a stable id across refreshes', () => {
    const first = toFallbackMatch(providerRow, 0)!;
    const again = toFallbackMatch({ ...providerRow }, 1)!;
    expect(first.id).toBe(again.id);
  });

  it('refuses rows with no playable link — a dead card is worse than no card', () => {
    expect(
      toFallbackMatch(
        { ...providerRow, servers: [{ name: 'DRM', type: 'drm', url: 'https://x.test/a.mpd' }] },
        0,
      ),
    ).toBeNull();
    expect(toFallbackMatch({ ...providerRow, servers: [] }, 0)).toBeNull();
  });

  it('refuses rows without both team names', () => {
    expect(toFallbackMatch({ ...providerRow, away_team_name: '' }, 0)).toBeNull();
    expect(toFallbackMatch(null, 0)).toBeNull();
  });
});

describe('normalizeFallbackStreams', () => {
  it('keeps playable rows and de-duplicates the same fixture', () => {
    const payload = {
      success: true,
      matches: [providerRow, { ...providerRow }, { ...providerRow, home_team_name: '' }],
    };

    const matches = normalizeFallbackStreams(payload);
    expect(matches).toHaveLength(1);
    expect(matches[0].streamServers.length).toBeGreaterThan(0);
  });

  it('returns an empty list rather than throwing on a malformed payload', () => {
    expect(normalizeFallbackStreams(null)).toEqual([]);
    expect(normalizeFallbackStreams({})).toEqual([]);
    expect(normalizeFallbackStreams({ matches: 'nope' })).toEqual([]);
  });
});

describe('hasPlayableStream', () => {
  it('accepts either provider source', () => {
    expect(hasPlayableStream({ streamId: 'abc' })).toBe(true);
    expect(hasPlayableStream({ streamUrl: 'https://cdn.example.test/s.m3u8' })).toBe(true);
  });

  it('never offers video on a card the probe marked unavailable', () => {
    expect(
      hasPlayableStream({
        streamId: 'abc',
        streamUrl: 'https://cdn.example.test/s.m3u8',
        streamUnavailable: true,
      }),
    ).toBe(false);
    expect(hasPlayableStream({ streamUrl: 'https://cdn.example.test/s.mpd' })).toBe(false);
    expect(hasPlayableStream({})).toBe(false);
  });
});

describe('loadFallbackStreams', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch(payload: unknown, status = 200) {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(typeof payload === 'string' ? payload : JSON.stringify(payload), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
  }

  it('returns cards from a healthy response', async () => {
    stubFetch({ success: true, provider: '1xapi', matches: [providerRow] });

    const matches = await loadFallbackStreams();
    expect(matches).toHaveLength(1);
    expect(matches[0].homeTeam).toBe('Independiente del Valle');
  });

  it('surfaces the server message when the backup service reports a failure', async () => {
    stubFetch({ success: false, error: "The backup stream provider's request quota is exhausted." }, 502);

    await expect(loadFallbackStreams()).rejects.toMatchObject({
      name: 'FallbackStreamError',
      kind: 'provider',
      status: 502,
      message: expect.stringMatching(/quota is exhausted/),
    });
  });

  it('classifies a dead connection as a network error, not "no streams"', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));

    const error = await loadFallbackStreams().catch((err) => err);
    expect(error).toBeInstanceOf(FallbackStreamError);
    expect(error.kind).toBe('network');
  });

  it('rejects an invalid JSON body instead of silently showing nothing', async () => {
    stubFetch('<html>gateway error</html>', 200);

    await expect(loadFallbackStreams()).rejects.toMatchObject({ kind: 'provider' });
  });
});

describe('loadFallbackStreams — pagination', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A provider row with a unique fixture name, so ids stay distinct. */
  function row(home: string, away: string) {
    return { ...providerRow, home_team_name: home, away_team_name: away };
  }

  /**
   * Serve per-page payloads keyed off the `page` query param. Every call is
   * recorded so the tests can assert which pages were actually requested.
   */
  function stubPages(pages: Record<number, unknown>, options: { failPage?: number } = {}) {
    const requested: number[] = [];
    vi.stubGlobal('fetch', (input: string) => {
      const page = Number(new URL(input).searchParams.get('page') ?? '1');
      requested.push(page);

      if (options.failPage === page) {
        return Promise.resolve(
          new Response(JSON.stringify({ success: false, error: 'upstream exploded' }), {
            status: 502,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }

      return Promise.resolve(
        new Response(JSON.stringify(pages[page] ?? { success: true, matches: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });
    return requested;
  }

  function listing(rows: unknown[], totalPages: number) {
    return { success: true, provider: '1xapi', matches: rows, pagination: { page: 1, totalPages } };
  }

  it('reads every page so the backup covers the whole live list', async () => {
    const requested = stubPages({
      1: listing([row('A United', 'B City'), row('C Town', 'D Rovers')], 3),
      2: listing([row('E Athletic', 'F Wanderers'), row('G County', 'H Albion')], 3),
      3: listing([row('I Rangers', 'J Thistle')], 3),
    });

    const matches = await loadFallbackStreams();

    expect(requested).toEqual([1, 2, 3]);
    expect(matches).toHaveLength(5);
    expect(matches.map((match) => match.homeTeam)).toEqual([
      'A United',
      'C Town',
      'E Athletic',
      'G County',
      'I Rangers',
    ]);
  });

  it('stops at maxPages instead of reading the whole list', async () => {
    const requested = stubPages(
      {
        1: listing([row('A United', 'B City')], 5),
        2: listing([row('C Town', 'D Rovers')], 5),
      },
      {},
    );

    const matches = await loadFallbackStreams({ maxPages: 2 });

    expect(requested).toEqual([1, 2]);
    expect(matches).toHaveLength(2);
  });

  it('keeps the pages that worked when a later page fails', async () => {
    stubPages(
      {
        1: listing([row('A United', 'B City')], 3),
        2: listing([row('C Town', 'D Rovers')], 3),
        3: listing([row('E Athletic', 'F Wanderers')], 3),
      },
      { failPage: 2 },
    );

    // A hole in the middle of the listing must not turn into an outage.
    const matches = await loadFallbackStreams();
    expect(matches.map((match) => match.homeTeam)).toEqual(['A United', 'E Athletic']);
  });

  it('still reports an outage when the first page fails', async () => {
    stubPages({}, { failPage: 1 });

    await expect(loadFallbackStreams()).rejects.toMatchObject({
      name: 'FallbackStreamError',
      kind: 'provider',
    });
  });

  it('drops a fixture that shifts onto two pages mid-refresh', async () => {
    stubPages({
      1: listing([row('A United', 'B City')], 2),
      2: listing([row('A United', 'B City'), row('C Town', 'D Rovers')], 2),
    });

    const matches = await loadFallbackStreams();

    expect(matches).toHaveLength(2);
    expect(matches.filter((match) => match.homeTeam === 'A United')).toHaveLength(1);
  });

  it('reads a single page when the provider reports no pagination', async () => {
    const requested = stubPages({ 1: { success: true, matches: [row('A United', 'B City')] } });

    const matches = await loadFallbackStreams();

    expect(requested).toEqual([1]);
    expect(matches).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Upcoming fixtures
// ---------------------------------------------------------------------------
//
// The provider returns ~20 not-yet-kicked-off fixtures from
// `?status=upcoming`, and every one of them has an empty `servers` array: the
// stream links are only published 5–15 minutes before kick-off. `toFallbackMatch`
// correctly rejects those rows (no playable link), so the section needs its own
// mapping — otherwise the Watch page has no way to show what is coming up.

/** A real not-yet-kicked-off row (captured 2026-10-25), servers empty. */
const upcomingRow = {
  match_time: '1792960200',
  match_status: 'vs',
  home_team_name: 'Boca Juniors',
  away_team_name: 'River Plate',
  home_team_logo: null,
  away_team_logo: null,
  league_name: 'Liga Profesional',
  servers: [],
};

describe('toUpcomingFallbackMatch', () => {
  it('turns a serverless fixture into a listing card with its kick-off time', () => {
    const match = toUpcomingFallbackMatch(upcomingRow, 0)!;

    expect(match.homeTeam).toBe('Boca Juniors');
    expect(match.awayTeam).toBe('River Plate');
    expect(match.status).toBe('upcoming');
    expect(match.league).toBe('Liga Profesional');
    expect(match.startsAt).toBe(1792960200000);
    expect(match.kickoffAt).toBe(new Date(1792960200000).toISOString());
    // Clock label is locale-formatted; just prove it is not the live sentinel.
    expect(match.time).not.toBe('LIVE');
  });

  it('never carries anything that could play', () => {
    const match = toUpcomingFallbackMatch(upcomingRow, 0)!;

    // The whole point of the type: no Watch button can be offered for it.
    expect(hasPlayableStream(match)).toBe(false);
    expect(match).not.toHaveProperty('streamUrl');
    expect(match).not.toHaveProperty('streamServers');
    expect(match).not.toHaveProperty('streamId');
  });

  it('keeps the fixture when the provider omits a kick-off time', () => {
    const match = toUpcomingFallbackMatch({ ...upcomingRow, match_time: undefined }, 3)!;

    expect(match.startsAt).toBeUndefined();
    expect(match.time).toBe('TBD');
  });

  it('rejects rows without both teams', () => {
    expect(toUpcomingFallbackMatch({ ...upcomingRow, away_team_name: '' }, 0)).toBeNull();
    expect(toUpcomingFallbackMatch(null, 0)).toBeNull();
  });
});

describe('normalizeUpcomingFallbackStreams', () => {
  it('reads the matches array and drops duplicate fixtures', () => {
    const payload = { success: true, status: 'upcoming', matches: [upcomingRow, upcomingRow] };

    const matches = normalizeUpcomingFallbackStreams(payload);
    expect(matches).toHaveLength(1);
    expect(matches[0].status).toBe('upcoming');
  });

  it('returns an empty list for a payload with no rows', () => {
    expect(normalizeUpcomingFallbackStreams({ success: true, matches: [] })).toEqual([]);
    expect(normalizeUpcomingFallbackStreams(null)).toEqual([]);
  });
});

describe('loadUpcomingFallbackStreams', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    clearUpcomingFallbackCache();
  });

  function stubFetch(payload: unknown, status = 200) {
    const mock = vi.fn((_input: RequestInfo | URL) =>
      Promise.resolve(
        new Response(JSON.stringify(payload), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', mock);
    return mock;
  }

  it('asks the listing for upcoming fixtures explicitly', async () => {
    clearUpcomingFallbackCache();
    const mock = stubFetch({ success: true, matches: [upcomingRow] });

    await loadUpcomingFallbackStreams();

    const url = String(mock.mock.calls[0][0]);
    expect(url).toContain('status=upcoming');
    // Without the flag the endpoint would return the live list instead.
    expect(url).not.toContain('status=live');
  });

  it('reuses the listing for five minutes instead of polling it', async () => {
    clearUpcomingFallbackCache();
    const mock = stubFetch({ success: true, matches: [upcomingRow] });

    const first = await loadUpcomingFallbackStreams({ now: 1_000_000 });
    const second = await loadUpcomingFallbackStreams({ now: 1_000_000 + 60_000 });

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(mock).toHaveBeenCalledTimes(1);

    // Past the TTL the provider is asked again.
    await loadUpcomingFallbackStreams({ now: 1_000_000 + 6 * 60_000 });
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('reports a dead connection instead of an empty list', async () => {
    clearUpcomingFallbackCache();
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));

    const error = await loadUpcomingFallbackStreams().catch((err) => err);
    expect(error).toBeInstanceOf(FallbackStreamError);
    expect(error.kind).toBe('network');
  });

  it('surfaces a provider failure rather than pretending nothing is scheduled', async () => {
    clearUpcomingFallbackCache();
    stubFetch({ success: false, error: 'quota exhausted' }, 502);

    await expect(loadUpcomingFallbackStreams()).rejects.toMatchObject({
      kind: 'provider',
      status: 502,
      message: expect.stringMatching(/quota exhausted/),
    });
  });
});
