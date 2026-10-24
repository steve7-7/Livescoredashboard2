import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FallbackStreamError,
  hasPlayableStream,
  isPlayableStreamUrl,
  loadFallbackStreams,
  normalizeFallbackStreams,
  pickPlayableServers,
  toFallbackMatch,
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
