import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRENDING_LEAGUES } from './trendingMatchFeed';

function response() {
  const headers: Record<string, string> = {};
  let code = 200;
  let body: any;
  const res = {
    status(value: number) { code = value; return res; },
    setHeader(name: string, value: string) { headers[name] = value; return res; },
    json(value: unknown) { body = value; return res; },
  };
  return { res, headers, get status() { return code; }, get body() { return body; } };
}

const kickoff = new Date(Date.now() + 30 * 60_000).toISOString();
function event(id: number, state: string) {
  return { id: String(id), date: kickoff, competitions: [{ date: kickoff,
    status: { displayClock: "55'", type: { state } },
    competitors: [
      { homeAway: 'home', team: { displayName: 'Arsenal', abbreviation: 'ARS' }, score: state === 'pre' ? undefined : '1' },
      { homeAway: 'away', team: { displayName: 'Chelsea', abbreviation: 'CHE' }, score: state === 'pre' ? undefined : '0' },
    ],
  }] };
}

beforeEach(() => vi.resetModules());
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('GET /api/matches/trending', () => {
  it('returns verified ESPN scores, then serves the 30-second cached result', async () => {
    const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify({
      events: url.includes('/eng.1/') ? [event(10, 'in')] : url.includes('/nba/') ? [event(11, 'pre')] : [],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { default: handler } = await import('../../../api/matches/trending');
    const first = response();
    const concurrent = response();
    await Promise.all([handler({ method: 'GET' }, first.res), handler({ method: 'GET' }, concurrent.res)]);
    expect(concurrent.body).toEqual(first.body);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ success: true, source: 'espn', selection: 'live' });
    expect(first.body.matches).toHaveLength(2);
    expect(first.body.matches[0]).toMatchObject({ id: 10, homeScore: 1, awayScore: 0 });
    expect(first.body.matches[1]).toMatchObject({ status: 'scheduled', homeScore: null, awayScore: null });
    expect(first.headers['Cache-Control']).toContain('s-maxage=30');
    expect(fetchMock).toHaveBeenCalledTimes(TRENDING_LEAGUES.length);
    const next = response();
    await handler({ method: 'GET' }, next.res);
    expect(next.body.matches).toEqual(first.body.matches);
    expect(fetchMock).toHaveBeenCalledTimes(TRENDING_LEAGUES.length);
  });

  it('returns a genuine partial feed if only one league answers', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (!url.includes('/eng.1/')) throw new Error('ESPN upstream offline');
      return new Response(JSON.stringify({ events: [event(10, 'in')] }), { status: 200 });
    }));
    const { default: handler } = await import('../../../api/matches/trending');
    const result = response();
    await handler({ method: 'GET' }, result.res);
    expect(result.status).toBe(200);
    expect(result.body.matches).toHaveLength(1);
  });

  it('rejects unsupported methods and returns 503 JSON when all scoreboards fail', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('down', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    const { default: handler } = await import('../../../api/matches/trending');
    const post = response();
    await handler({ method: 'POST' }, post.res);
    expect(post.status).toBe(405);
    expect(post.headers.Allow).toBe('GET');
    expect(fetchMock).not.toHaveBeenCalled();
    const get = response();
    await handler({ method: 'GET' }, get.res);
    expect(get.status).toBe(503);
    expect(get.body).toMatchObject({ success: false, matches: [], source: 'unavailable' });
    expect(get.headers['Cache-Control']).toBe('no-store');
  });

  it('labels a recently cached score if an upstream refresh fails', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ events: [event(10, 'in')] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { default: handler } = await import('../../../api/matches/trending');
    const first = response();
    await handler({ method: 'GET' }, first.res);

    const time = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(time + 45_000);
    fetchMock.mockRejectedValue(new Error('network unreachable'));
    const cached = response();
    await handler({ method: 'GET' }, cached.res);
    expect(cached.status).toBe(200);
    expect(cached.body).toMatchObject({ source: 'cached', matches: first.body.matches });
    expect(cached.headers['Cache-Control']).toBe('no-store');

    vi.spyOn(Date, 'now').mockReturnValue(time + 6 * 60_000);
    const expired = response();
    await handler({ method: 'GET' }, expired.res);
    expect(expired.status).toBe(503);
    expect(expired.body).toMatchObject({ success: false, source: 'unavailable', matches: [] });
  });
});
