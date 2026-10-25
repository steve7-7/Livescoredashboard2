// SportSRC service: the normalizers that turn the provider's payload into
// something the page can render safely, and the cache that keeps the free
// tier's daily quota intact.
//
// Shapes below were captured from the live endpoint on 2026-10-26:
//   ?data=matches&category=football → { success, data: [ { id, date, teams } ] }
//   ?data=detail&category=…&id=…    → { success, data: { …, sources: [ … ] } }

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearSportSrcCache,
  formatViewers,
  loadSportSrcCategories,
  loadSportSrcMatches,
  loadSportSrcSources,
  normalizeSportSrcCategories,
  normalizeSportSrcMatch,
  normalizeSportSrcMatches,
  normalizeSportSrcSources,
  SPORTSRC_FALLBACK_CATEGORIES,
  SportSrcError,
  toHttpsUrl,
} from './sportSrcStreams';

/** One live provider row. */
const providerRow = {
  id: 'barcelona-vs-real-madrid-2506259',
  title: 'Barcelona vs Real Madrid',
  category: 'football',
  date: 1792958400000,
  popular: true,
  poster: 'https://sportsrc.org/img/sport/proxy/poster.webp',
  teams: {
    home: { name: 'Barcelona', badge: 'https://sportsrc.org/img/sport/badge/barca.webp' },
    away: { name: 'Real Madrid', badge: 'https://sportsrc.org/img/sport/badge/madrid.webp' },
  },
};

const providerSource = {
  id: 'ppv-barcelona-vs-real-madrid',
  streamNo: 1,
  language: 'English - ESPN+',
  hd: true,
  embedUrl: 'https://embed.streamapi.cc/sport/aCOwYkVUxCI6D0p8CoEH/',
  source: 'admin',
  viewers: 138489,
};

afterEach(() => {
  clearSportSrcCache();
  vi.unstubAllGlobals();
});

describe('toHttpsUrl', () => {
  it('keeps real https URLs', () => {
    expect(toHttpsUrl('https://embed.streamapi.cc/sport/abc/')).toBe(
      'https://embed.streamapi.cc/sport/abc/',
    );
  });

  it('rejects anything that could execute in an iframe src', () => {
    // These strings go straight into <iframe src>. A javascript: or data: URL
    // here would run in our own origin.
    expect(toHttpsUrl('javascript:alert(1)')).toBeUndefined();
    expect(toHttpsUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(toHttpsUrl('http://insecure.example.test/player')).toBeUndefined();
    expect(toHttpsUrl('  ')).toBeUndefined();
    expect(toHttpsUrl(null)).toBeUndefined();
    expect(toHttpsUrl('not a url')).toBeUndefined();
  });
});

describe('normalizeSportSrcMatch', () => {
  it('maps a listing row to the card shape', () => {
    const match = normalizeSportSrcMatch(providerRow, 0)!;

    expect(match.id).toBe('barcelona-vs-real-madrid-2506259');
    expect(match.title).toBe('Barcelona vs Real Madrid');
    expect(match.category).toBe('football');
    expect(match.homeTeam).toBe('Barcelona');
    expect(match.awayTeam).toBe('Real Madrid');
    expect(match.homeBadge).toContain('barca.webp');
    expect(match.startsAt).toBe(1792958400000);
    expect(match.popular).toBe(true);
  });

  it('rejects a row without both teams rather than rendering a half-empty card', () => {
    expect(normalizeSportSrcMatch({ ...providerRow, teams: {} }, 0)).toBeNull();
    expect(normalizeSportSrcMatch(null, 0)).toBeNull();
  });

  it('falls back to the team names when the provider omits a title', () => {
    const match = normalizeSportSrcMatch({ ...providerRow, title: '' }, 0)!;
    expect(match.title).toBe('Barcelona vs Real Madrid');
  });

  it('drops a badge that is not https instead of putting it in an img src', () => {
    const match = normalizeSportSrcMatch(
      {
        ...providerRow,
        teams: {
          home: { name: 'Barcelona', badge: 'javascript:alert(1)' },
          away: { name: 'Real Madrid', badge: 'https://ok.example.test/badge.webp' },
        },
      },
      0,
    )!;

    expect(match.homeBadge).toBeUndefined();
    expect(match.awayBadge).toBe('https://ok.example.test/badge.webp');
  });
});

describe('normalizeSportSrcMatches', () => {
  it('reads the data array and sorts by kick-off', () => {
    const earlier = { ...providerRow, id: 'earlier', date: 1792957500000 };
    const payload = { success: true, data: [providerRow, earlier] };

    expect(normalizeSportSrcMatches(payload).map((m) => m.id)).toEqual(['earlier', providerRow.id]);
  });

  it('keeps fixtures without a date, at the end', () => {
    const undated = { ...providerRow, id: 'undated', date: undefined };
    const payload = { success: true, data: [undated, providerRow] };

    expect(normalizeSportSrcMatches(payload).map((m) => m.id)).toEqual([providerRow.id, 'undated']);
  });

  it('deduplicates by id and tolerates an empty or odd payload', () => {
    expect(normalizeSportSrcMatches({ success: true, data: [providerRow, providerRow] })).toHaveLength(
      1,
    );
    expect(normalizeSportSrcMatches({ success: true, data: [] })).toEqual([]);
    expect(normalizeSportSrcMatches(null)).toEqual([]);
    expect(normalizeSportSrcMatches({ success: true })).toEqual([]);
  });

  it('accepts a bare array as well as the data envelope', () => {
    expect(normalizeSportSrcMatches([providerRow])).toHaveLength(1);
  });
});

describe('normalizeSportSrcSources', () => {
  it('reads the detail envelope and orders feeds by stream number', () => {
    const second = { ...providerSource, streamNo: 2, language: 'Spanish - DAZN', embedUrl: 'https://embed.streamapi.cc/sport/two/' };
    const payload = { success: true, data: { id: 'x', sources: [second, providerSource] } };

    const sources = normalizeSportSrcSources(payload);
    expect(sources.map((s) => s.streamNo)).toEqual([1, 2]);
    expect(sources[0].language).toBe('English - ESPN+');
    expect(sources[0].hd).toBe(true);
    expect(sources[0].viewers).toBe(138489);
  });

  it('collapses the same feed listed twice at different quality', () => {
    const duplicate = { ...providerSource, streamNo: 2, hd: false };
    const payload = { success: true, data: { sources: [providerSource, duplicate] } };

    expect(normalizeSportSrcSources(payload)).toHaveLength(1);
  });

  it('drops feeds without a usable https embed URL', () => {
    const payload = {
      success: true,
      data: {
        sources: [
          providerSource,
          { ...providerSource, embedUrl: '' },
          { ...providerSource, embedUrl: 'javascript:alert(1)' },
          { ...providerSource, embedUrl: undefined },
        ],
      },
    };

    const sources = normalizeSportSrcSources(payload);
    expect(sources).toHaveLength(1);
    expect(sources[0].embedUrl).toContain('embed.streamapi.cc');
  });

  it('returns an empty list for a match with no sources', () => {
    expect(normalizeSportSrcSources({ success: true, data: { sources: [] } })).toEqual([]);
    expect(normalizeSportSrcSources({ success: true, data: {} })).toEqual([]);
    expect(normalizeSportSrcSources(null)).toEqual([]);
  });

  it('labels a feed the provider left unnamed', () => {
    const payload = { success: true, data: { sources: [{ ...providerSource, language: '' }] } };
    expect(normalizeSportSrcSources(payload)[0].language).toBe('Feed');
  });
});

describe('normalizeSportSrcCategories', () => {
  it('maps the sports list', () => {
    const payload = {
      success: true,
      data: [
        { id: 'football', name: 'Football' },
        { id: 'basketball', name: 'Basketball' },
      ],
    };

    expect(normalizeSportSrcCategories(payload)).toEqual([
      { id: 'football', name: 'Football' },
      { id: 'basketball', name: 'Basketball' },
    ]);
  });

  it('deduplicates and ignores rows without an id', () => {
    const payload = {
      success: true,
      data: [{ id: 'football', name: 'Football' }, { id: 'football', name: 'Football' }, { name: 'No id' }],
    };

    expect(normalizeSportSrcCategories(payload)).toHaveLength(1);
  });
});

describe('formatViewers', () => {
  it('keeps small counts exact and abbreviates large ones', () => {
    expect(formatViewers(0)).toBe('0');
    expect(formatViewers(751)).toBe('751');
    expect(formatViewers(9952)).toBe('9.9k');
    expect(formatViewers(138489)).toBe('138k');
    expect(formatViewers(2_400_000)).toBe('2.4M');
  });

  it('never prints NaN', () => {
    expect(formatViewers(Number.NaN)).toBe('0');
  });
});

describe('loadSportSrcMatches', () => {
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

  it('requests the category explicitly and returns the cards', async () => {
    const mock = stubFetch({ success: true, data: [providerRow] });

    const matches = await loadSportSrcMatches('basketball');
    expect(matches).toHaveLength(1);

    const url = String(mock.mock.calls[0][0]);
    expect(url).toContain('data=matches');
    expect(url).toContain('category=basketball');
  });

  it('reuses a response for five minutes instead of spending quota', async () => {
    const mock = stubFetch({ success: true, data: [providerRow] });

    await loadSportSrcMatches('football', { now: 1_000_000 });
    await loadSportSrcMatches('football', { now: 1_000_000 + 60_000 });
    expect(mock).toHaveBeenCalledTimes(1);

    await loadSportSrcMatches('football', { now: 1_000_000 + 6 * 60_000 });
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('caches per category rather than globally', async () => {
    const mock = stubFetch({ success: true, data: [providerRow] });

    await loadSportSrcMatches('football', { now: 1_000_000 });
    await loadSportSrcMatches('tennis', { now: 1_000_000 });

    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('classifies a dead connection as network, not "no broadcasts"', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));

    const error = await loadSportSrcMatches('football').catch((err) => err);
    expect(error).toBeInstanceOf(SportSrcError);
    expect(error.kind).toBe('network');
  });

  it('treats a 200 with success:false as a provider error', async () => {
    // The V1 API does exactly this for a bad category.
    stubFetch({ success: false, message: 'Invalid category' });

    await expect(loadSportSrcMatches('nope')).rejects.toMatchObject({
      kind: 'provider',
      message: 'Invalid category',
    });
  });

  it('rejects an HTML error page instead of silently returning nothing', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response('<html>gateway</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
      ),
    );

    await expect(loadSportSrcMatches('football')).rejects.toMatchObject({ kind: 'provider' });
  });
});

describe('loadSportSrcSources', () => {
  it('requests the match detail and caches per match', async () => {
    const mock = vi.fn((_input: RequestInfo | URL) =>
      Promise.resolve(
        new Response(JSON.stringify({ success: true, data: { sources: [providerSource] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', mock);

    const first = await loadSportSrcSources('football', 'match-1', { now: 1_000_000 });
    const second = await loadSportSrcSources('football', 'match-1', { now: 1_000_000 + 1000 });
    await loadSportSrcSources('football', 'match-2', { now: 1_000_000 + 1000 });

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(mock).toHaveBeenCalledTimes(2);

    const url = String(mock.mock.calls[0][0]);
    expect(url).toContain('data=detail');
    expect(url).toContain('id=match-1');
  });
});

describe('loadSportSrcCategories', () => {
  afterEach(clearSportSrcCache);

  it('returns the provider list when it answers', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(
          JSON.stringify({ success: true, data: [{ id: 'football', name: 'Football' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    expect(await loadSportSrcCategories()).toEqual([{ id: 'football', name: 'Football' }]);
  });

  it('falls back to the shipped list so navigation never disappears', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));

    const categories = await loadSportSrcCategories();
    expect(categories).toHaveLength(SPORTSRC_FALLBACK_CATEGORIES.length);
    expect(categories[0].id).toBe('football');
  });
});
