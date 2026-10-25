// stream-fallback had no tests at all before this suite. It is the endpoint
// keeping video on the page, and until now nothing pinned the key order, the
// header stripping or the cache that protects the 50 req/min plan.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CANDIDATE_KEY_NAMES,
  clearStreamFallbackCache,
  handleRequest,
  readPage,
  readStatus,
  slimMatches,
} from './index';

/** One provider row, captured from production (both shapes it sends). */
function liveRow(overrides: Record<string, unknown> = {}) {
  return {
    match_time: '1792790400',
    match_status: 'live',
    home_team_name: 'Como',
    away_team_name: 'Sassuolo',
    homeTeamScore: '1',
    awayTeamScore: '0',
    league_name: 'Italy Serie A',
    servers: [
      {
        name: 'Server 1',
        type: 'direct',
        url: 'https://pull.example.test/live/stream-1.m3u8?auth_key=1',
        header: { referer: 'https://example.test/', 'user-agent': 'Mozilla/5.0' },
      },
      {
        name: 'DRM',
        type: 'drm',
        url: 'https://drm.example.test/manifest.mpd|drmScheme=clearkey',
      },
    ],
    ...overrides,
  };
}

/** Upcoming rows carry no servers until the provider publishes links. */
function upcomingRow(overrides: Record<string, unknown> = {}) {
  return {
    match_time: '1792880000',
    match_status: 'notstarted',
    home_team_name: 'Roma',
    away_team_name: 'Lazio',
    homeTeamScore: '0',
    awayTeamScore: '0',
    league_name: 'Italy Serie A',
    servers: [],
    ...overrides,
  };
}

function request(query = '', method = 'GET') {
  return new Request(`https://example.test/functions/v1/stream-fallback${query}`, { method });
}

const KEY = { name: 'RAPIDAPI_KEY', value: 'test-key' };

function upstream(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  clearStreamFallbackCache();
});

describe('slimMatches', () => {
  it('drops the header block a browser cannot use', () => {
    const [match] = slimMatches([liveRow()]) as Array<{ servers: Array<Record<string, unknown>> }>;

    expect(match.servers).toHaveLength(2);
    expect(match.servers[0]).toEqual({
      name: 'Server 1',
      type: 'direct',
      url: 'https://pull.example.test/live/stream-1.m3u8?auth_key=1',
    });
    expect(match.servers[0]).not.toHaveProperty('header');
  });

  it('keeps a DRM row for the client to reject, rather than deciding here', () => {
    const [match] = slimMatches([liveRow()]) as Array<{ servers: Array<Record<string, unknown>> }>;

    expect(match.servers[1].type).toBe('drm');
  });

  it('drops servers with no usable url and tolerates junk rows', () => {
    const out = slimMatches([
      liveRow({
        servers: [{ name: 'Broken' }, { name: 'Empty', url: '' }, null, 'nope'],
      }),
      null,
      'junk',
    ]) as Array<{ servers: unknown[] }>;

    expect(out[0].servers).toEqual([]);
    expect(out[1]).toBeNull();
    expect(out[2]).toBe('junk');
  });

  it('keeps fixtures that have no servers yet (upcoming rows)', () => {
    const [match] = slimMatches([upcomingRow()]) as Array<{ servers: unknown[] }>;

    expect(match.servers).toEqual([]);
  });
});

describe('query parsing', () => {
  it('maps status=upcoming to the provider word "vs" and defaults to live', () => {
    expect(readStatus(new URL('https://x.test/stream-fallback'))).toBe('live');
    expect(readStatus(new URL('https://x.test/stream-fallback?status=live'))).toBe('live');
    expect(readStatus(new URL('https://x.test/stream-fallback?status=upcoming'))).toBe('upcoming');
    // Anything unrecognised must not silently become an upcoming request.
    expect(readStatus(new URL('https://x.test/stream-fallback?status=finished'))).toBe('live');
  });

  it('clamps the page to what the provider serves', () => {
    expect(readPage(new URL('https://x.test/?page=2'))).toBe(2);
    expect(readPage(new URL('https://x.test/?page=0'))).toBe(1);
    expect(readPage(new URL('https://x.test/?page=99'))).toBe(5);
    expect(readPage(new URL('https://x.test/?page=abc'))).toBe(1);
  });
});

describe('handleRequest', () => {
  it('requests the live listing by default and strips headers', async () => {
    const fetchImpl = vi.fn(async () => upstream({ matches: [liveRow()], pagination: { page: 1 } }));

    const response = await handleRequest(request(), { keys: [KEY], fetchImpl });
    const body = (await response.json()) as {
      success: boolean;
      status: string;
      count: number;
      playable: number;
      matches: Array<{ servers: unknown[] }>;
    };

    expect(response.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0][0])).toContain('status=live');
    expect(body.status).toBe('live');
    expect(body.count).toBe(1);
    expect(body.playable).toBe(1);
    expect(JSON.stringify(body)).not.toContain('user-agent');
  });

  it('asks the provider for "vs" when the page wants upcoming fixtures', async () => {
    const fetchImpl = vi.fn(async () => upstream({ matches: [upcomingRow()] }));

    const response = await handleRequest(request('?status=upcoming'), {
      keys: [KEY],
      fetchImpl,
    });
    const body = (await response.json()) as { status: string; playable: number; count: number };

    expect(String(fetchImpl.mock.calls[0][0])).toContain('status=vs');
    expect(body.status).toBe('upcoming');
    // Listed but not playable yet — the client shows these with kick-off times.
    expect(body.count).toBe(1);
    expect(body.playable).toBe(0);
  });

  it('never serves a live page to an upcoming request', async () => {
    let clock = 1_000_000;
    const now = () => clock;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) =>
      String(input).includes('status=vs')
        ? upstream({ matches: [upcomingRow()] })
        : upstream({ matches: [liveRow()] }),
    );

    const live = await handleRequest(request(), { keys: [KEY], fetchImpl, now });
    const soon = await handleRequest(request('?status=upcoming'), { keys: [KEY], fetchImpl, now });

    expect(((await live.json()) as { status: string }).status).toBe('live');
    expect(((await soon.json()) as { status: string }).status).toBe('upcoming');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('caches per status and page so a burst costs one upstream call', async () => {
    let clock = 1_000_000;
    const now = () => clock;
    const fetchImpl = vi.fn(async () => upstream({ matches: [liveRow()] }));

    const first = await handleRequest(request(), { keys: [KEY], fetchImpl, now });
    clock += 30_000;
    const second = await handleRequest(request(), { keys: [KEY], fetchImpl, now });

    expect(first.headers.get('X-Cache')).toBe('MISS');
    expect(second.headers.get('X-Cache')).toBe('HIT');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('refetches once the 45 s window has passed', async () => {
    let clock = 1_000_000;
    const now = () => clock;
    const fetchImpl = vi.fn(async () => upstream({ matches: [liveRow()] }));

    await handleRequest(request(), { keys: [KEY], fetchImpl, now });
    clock += 46_000;
    const second = await handleRequest(request(), { keys: [KEY], fetchImpl, now });

    expect(second.headers.get('X-Cache')).toBe('MISS');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('moves to the next key when one is not subscribed', async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const key = (init?.headers as Record<string, string>)['x-rapidapi-key'];
      return key === 'dead-key' ? new Response('forbidden', { status: 403 }) : upstream({ matches: [liveRow()] });
    });

    const response = await handleRequest(request(), {
      keys: [
        { name: CANDIDATE_KEY_NAMES[0], value: 'dead-key' },
        { name: CANDIDATE_KEY_NAMES[1], value: 'good-key' },
      ],
      fetchImpl,
    });

    expect(response.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('reports 502 when every key is unsubscribed', async () => {
    const fetchImpl = vi.fn(async () => new Response('forbidden', { status: 403 }));

    const response = await handleRequest(request(), {
      keys: [{ name: 'RAPIDAPI_KEY', value: 'k' }],
      fetchImpl,
    });

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ success: false });
  });

  it('surfaces a provider quota error instead of an empty list', async () => {
    const fetchImpl = vi.fn(async () => new Response('too many', { status: 429 }));

    const response = await handleRequest(request(), { keys: [KEY], fetchImpl });

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      upstreamStatus: 429,
      error: expect.stringMatching(/quota/i),
    });
  });

  it('reports a missing key without calling the provider', async () => {
    const fetchImpl = vi.fn();

    const response = await handleRequest(request(), { keys: [], fetchImpl });

    expect(response.status).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('answers preflight and rejects other methods', async () => {
    const fetchImpl = vi.fn();

    const preflight = await handleRequest(request('', 'OPTIONS'), { keys: [KEY], fetchImpl });
    const post = await handleRequest(request('', 'POST'), { keys: [KEY], fetchImpl });

    expect(preflight.status).toBe(200);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(post.status).toBe(405);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
