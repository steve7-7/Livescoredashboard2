import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ESPN_VIDEO_LEAGUES } from './espnVideoFeed';

function response() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: any;
  const res = {
    status(code: number) { statusCode = code; return res; },
    setHeader(name: string, value: string) { headers[name] = value; return res; },
    json(value: any) { body = value; return res; },
  };
  return { res, get status() { return statusCode; }, get body() { return body; }, headers };
}

function article(id: number, date: string) {
  return {
    id, type: 'Video', headline: `Goal ${id}`, published: date,
    images: [{ url: 'https://a.espncdn.com/goal.jpg' }],
    links: { web: { href: `https://www.espn.com/video/clip/_/id/${id}` } },
  };
}

beforeEach(() => vi.resetModules()); // isolate the serverless in-memory cache
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /api/highlights/latest', () => {
  it('returns real normalized videos newest first, deduplicated and cached for repeated requests', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const articles = url.includes('/eng.1/')
        ? [article(1, '2026-09-25T10:00:00Z')]
        : url.includes('/esp.1/')
          ? [article(2, '2026-09-25T11:00:00Z'), article(1, '2026-09-25T10:00:00Z')]
          : [];
      return new Response(JSON.stringify({ articles }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { default: handler } = await import('../../../api/highlights/latest');

    const one = response();
    await handler({ method: 'GET' }, one.res);
    expect(one.status).toBe(200);
    expect(one.body.success).toBe(true);
    expect(one.body.source).toBe('espn');
    expect(one.body.highlights.map((clip: { id: string }) => clip.id))
      .toEqual(['espn-esp.1-2', 'espn-eng.1-1']);
    expect(one.headers['Cache-Control']).toContain('s-maxage=300');
    expect(fetchMock).toHaveBeenCalledTimes(ESPN_VIDEO_LEAGUES.length);

    const two = response();
    await handler({ method: 'GET' }, two.res);
    expect(two.body.highlights).toEqual(one.body.highlights);
    expect(fetchMock).toHaveBeenCalledTimes(ESPN_VIDEO_LEAGUES.length);
  });

  it('still serves verified clips when some league feeds fail', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/eng.1/')) {
        return new Response(JSON.stringify({ articles: [article(4, '2026-09-25T12:00:00Z')] }), { status: 200 });
      }
      throw new Error('Other league offline');
    }));
    const { default: handler } = await import('../../../api/highlights/latest');
    const result = response();
    await handler({ method: 'GET' }, result.res);
    expect(result.status).toBe(200);
    expect(result.body.highlights).toHaveLength(1);
    expect(result.body.highlights[0].title).toBe('Goal 4');
  });

  it('returns 405 without contacting ESPN for unsupported methods', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { default: handler } = await import('../../../api/highlights/latest');
    const result = response();
    await handler({ method: 'POST' }, result.res);
    expect(result.status).toBe(405);
    expect(result.headers.Allow).toBe('GET');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 503 JSON, not made-up clips, when every feed is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 503 })));
    const { default: handler } = await import('../../../api/highlights/latest');
    const result = response();
    await handler({ method: 'GET' }, result.res);
    expect(result.status).toBe(503);
    expect(result.body).toMatchObject({ success: false, highlights: [], source: 'unavailable' });
    expect(result.headers['Cache-Control']).toBe('no-store');
  });

  it('serves clearly labeled cached clips when a later refresh fails', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      articles: [article(1, '2026-09-25T10:00:00Z')],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { default: handler } = await import('../../../api/highlights/latest');
    const first = response();
    await handler({ method: 'GET' }, first.res);

    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 6 * 60_000);
    fetchMock.mockRejectedValue(new Error('ESPN unreachable'));
    const second = response();
    await handler({ method: 'GET' }, second.res);
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({ success: true, source: 'cached', highlights: first.body.highlights });
    expect(second.headers['Cache-Control']).toContain('s-maxage=60');
  });
});
