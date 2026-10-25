import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildMatchSlug,
  extractEmbeddableUrl,
  extractLiveStreamMatches,
  extractUpcomingStreamMatches,
  getLiveStreamMatches,
  getStreamForMatch,
} from './streamApi';
import type { Match } from '@/app/data/mockData';

const MATCH: Match = {
  id: 'match/42',
  streamId: 'prov-match-42',
  sport: 'football',
  homeTeam: 'A/B United',
  awayTeam: 'Chelsea',
  homeScore: 1,
  awayScore: 0,
  status: 'live',
  time: "72'",
  league: 'Premier League',
};

const MATCH_NO_STREAM: Match = {
  id: 'demo/1',
  streamUnavailable: true,
  sport: 'football',
  homeTeam: 'A/B United',
  awayTeam: 'Chelsea',
  homeScore: 1,
  awayScore: 0,
  status: 'live',
  time: "72'",
  league: 'Premier League',
};

const requested: { url: string; init?: RequestInit }[] = [];

function stubFetch(payload: unknown, status = 200) {
  requested.length = 0;
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    requested.push({ url: String(input), init });
    return Promise.resolve(
      new Response(JSON.stringify(payload), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });
}

beforeEach(() => {
  requested.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('stream endpoint request contracts', () => {
  it('uses the provider-issued stream id and URL-encodes it in the per-match route', async () => {
    stubFetch({ success: true, streamData: 'https://video.example.test/embed/42' });

    // buildMatchSlug must return the provider's opaque id verbatim (not a
    // fabricated human-readable slug) because that is the only value the
    // /link/{id} endpoint resolves.
    expect(buildMatchSlug(MATCH)).toBe('prov-match-42');
    await getStreamForMatch(MATCH);

    expect(requested[0].url).toContain('/stream/prov-match-42');
    expect((requested[0].init?.headers as Record<string, string>).Authorization).toMatch(/^Bearer ey/);
  });

  it('falls back to match.id when no streamId is set', () => {
    expect(
      buildMatchSlug({ id: 'abc123', homeTeam: 'x', awayTeam: 'y', league: 'L' } as Match),
    ).toBe('abc123');
  });

  it('refuses to fetch for matches flagged streamUnavailable (e.g. demo cards)', async () => {
    // No fetch stubbed — if getStreamForMatch attempted a fetch, vitest would
    // throw because fetch is not defined.
    await expect(getStreamForMatch(MATCH_NO_STREAM)).rejects.toThrow(
      /stream links are not available/i,
    );
    expect(requested).toHaveLength(0);
  });

  it('uses the live-stream listing endpoint rather than the generic matches feed', async () => {
    stubFetch({ success: true, matches: [] });

    await getLiveStreamMatches();

    expect(requested).toHaveLength(1);
    // The listing has its own function since Oct 2026: the monolith passed the
    // provider's 1.4 MB payload straight through.
    expect(requested[0].url).toMatch(/\/functions\/v1\/streams-live$/);
    expect(requested[0].url).not.toContain('/matches/live');
  });

  it('keeps per-match lookups on the match server', async () => {
    stubFetch({ success: true, streamData: 'https://video.example.test/e.m3u8' });

    await getStreamForMatch({ id: '42', streamId: 'PdbsZdb' } as never);

    expect(requested).toHaveLength(1);
    expect(requested[0].url).toContain('/make-server-ed1dd9fb/stream/PdbsZdb');
  });

  it('surfaces a provider error status to the card viewer', async () => {
    stubFetch(
      { error: 'Stream may not be available for this match', upstreamStatus: 404 },
      404,
    );

    await expect(getStreamForMatch(MATCH)).rejects.toThrow(/Stream may not be available/);
  });

  it('accepts the provider verbatim `{ url }` payload without a success flag', async () => {
    // The RapidAPI product answers `{ url: "https://…" }`; an older deployment
    // of the edge function forwards that unchanged.
    stubFetch({ url: 'https://football-live-stream.online/?url=https://hls.example.test/master.m3u8' });

    const result = await getStreamForMatch(MATCH);

    expect(extractEmbeddableUrl(result)).toBe(
      'https://football-live-stream.online/?url=https://hls.example.test/master.m3u8',
    );
  });
});

describe('stream response parsing', () => {
  it('finds URLs in direct, iframe, and nested JSON provider responses', () => {
    expect(extractEmbeddableUrl('https://video.example.test/embed/1')).toBe(
      'https://video.example.test/embed/1',
    );
    expect(extractEmbeddableUrl('<iframe src="https://video.example.test/embed/2"></iframe>')).toBe(
      'https://video.example.test/embed/2',
    );
    expect(
      extractEmbeddableUrl(JSON.stringify({ data: { embed_url: 'https://video.example.test/embed/3' } })),
    ).toBe('https://video.example.test/embed/3');
  });

  it('does not embed insecure or malformed URLs', () => {
    expect(extractEmbeddableUrl('http://video.example.test/embed/1')).toBeNull();
    expect(extractEmbeddableUrl({ streamData: 'not a URL' })).toBeNull();
  });

  it('unwraps nested live-event envelopes returned by the listing endpoint', () => {
    const event = { id: 10 };
    expect(extractLiveStreamMatches({ matches: { events: [event] } })).toEqual([event]);
    expect(extractLiveStreamMatches({ response: { live: [event] } })).toEqual([event]);
  });
});

describe('extractUpcomingStreamMatches', () => {
  const scheduled = { id: 7, startTimestamp: 1792960200 };

  it('reads the dedicated upcoming array', () => {
    expect(extractUpcomingStreamMatches({ matches: [{ id: 1 }], upcoming: [scheduled] })).toEqual([
      scheduled,
    ]);
  });

  it('does not fall back to matches — a mixed payload must not leak into the live grid', () => {
    expect(extractUpcomingStreamMatches({ matches: [scheduled] })).toEqual([]);
    expect(extractUpcomingStreamMatches(null)).toEqual([]);
    expect(extractUpcomingStreamMatches({ upcoming: 'nope' })).toEqual([]);
  });
});
