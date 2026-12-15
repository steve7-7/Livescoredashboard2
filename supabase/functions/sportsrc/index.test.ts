// The SportSRC V2 proxy.
//
// What matters here is not the happy path — it is that the browser can never
// spend the daily allowance on something the page does not need, that a
// provider failure reaches the page as a classified error, and that the cache
// actually holds (a proxy that forwards everything would multiply the provider
// bill by the number of visitors).

import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSportsrcCache, embedExpiryMs, handleRequest, readQuery } from './index';

const KEY = 'test-key';

function url(pathAndQuery: string): URL {
  return new URL(`https://example.test/functions/v1/sportsrc${pathAndQuery}`);
}

function get(pathAndQuery: string): Request {
  return new Request(url(pathAndQuery).toString(), { method: 'GET' });
}

function ok(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  clearSportsrcCache();
  vi.restoreAllMocks();
});

describe('readQuery — the whitelist', () => {
  it.each(['?type=matches','?type=detail&id=abc-123','?type=account'])('routes %s to V3 with the existing query contract',query=>{
    const target=new URL(readQuery(url(query)).target!);
    expect(target.origin).toBe('https://api.sportsrc.org');expect(target.pathname).toBe('/v3/');
    expect(target.searchParams.get('type')).toBe(new URLSearchParams(query).get('type'));
  });
  it('builds a matches query with defaults', () => {
    const query = readQuery(url('?type=matches'));
    expect(query.target).toContain('type=matches');
    expect(query.target).toContain('sport=football');
    expect(query.target).toContain('status=inprogress');
    expect(query.cacheKey).toBe('matches:football:inprogress:auto');
  });

  it('passes a date through only when it is a real YYYY-MM-DD', () => {
    expect(readQuery(url('?type=matches&date=2026-10-26')).target).toContain('date=2026-10-26');
    // Anything else is dropped, never forwarded — no smuggled parameters.
    const odd = readQuery(url('?type=matches&date=2026-10-26%26type=scores'));
    expect(odd.target).not.toContain('scores');
    expect(odd.target).not.toContain('date=');
  });

  it('refuses a status the provider charges for', () => {
    // `scores` is premium-only, 403s on this plan, and still counts.
    const query = readQuery(url('?type=matches&status=scores'));
    expect(query.target).toBeNull();
    expect(query.error).toMatch(/status/i);
  });

  it('refuses an unknown sport', () => {
    expect(readQuery(url('?type=matches&sport=curling')).target).toBeNull();
  });

  // V2 accepts `sport` and ignores it: basketball, hockey and tennis all come
  // back with the same football payload. Forwarding one would label football
  // fixtures as another sport, so the request is refused at the proxy.
  it('refuses a real sport this API does not actually serve', () => {
    const query = readQuery(url('?type=matches&sport=basketball'));
    expect(query.target).toBeNull();
    expect(query.error).toMatch(/football only/i);
  });

  it('never spends an upstream call on a sport it will refuse', async () => {
    const fetchImpl = vi.fn(async () => ok({ success: true, data: [] }));
    const deps = { apiKey: KEY, fetchImpl: fetchImpl as unknown as typeof fetch };

    const response = await handleRequest(get('?type=matches&sport=basketball'), deps);

    expect(response.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('builds a detail query and encodes the id', () => {
    const query = readQuery(url('?type=detail&id=abc-DEF_123%3Axyz'));
    expect(query.target).toContain('type=detail');
    expect(query.cacheKey).toBe('detail:abc-DEF_123:xyz');
  });

  it('rejects a detail id that could rewrite the upstream query', () => {
    for (const bad of ['', '   ', 'a&type=scores', 'abc def', 'x'.repeat(201)]) {
      const query = readQuery(url(`?type=detail&id=${encodeURIComponent(bad)}`));
      expect(query.target).toBeNull();
    }
  });

  it('refuses an unknown or missing type', () => {
    expect(readQuery(url('?type=scores')).target).toBeNull();
    expect(readQuery(url('')).target).toBeNull();
  });
});

describe('handleRequest — proxy behaviour', () => {
  it('attaches the API key server-side and returns the payload', async () => {
    const fetchImpl = vi.fn(async () =>
      ok({ success: true, total_matches: 1, data: [{ league: { name: 'Liga' }, matches: [] }] }),
    );

    const response = await handleRequest(get('?type=matches&sport=football&status=inprogress'), {
      apiKey: KEY,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.source).toBe('sportsrc-v2');
    expect(body.total_matches).toBe(1);

    const [target, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(target).toContain('https://api.sportsrc.org/v3/');
    expect((init.headers as Record<string, string>)['X-API-KEY']).toBe(KEY);
  });

  it('never leaks the key in the response', async () => {
    const fetchImpl = vi.fn(async () => ok({ success: true, data: [] }));

    const response = await handleRequest(get('?type=matches'), {
      apiKey: KEY,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(await response.text()).not.toContain(KEY);
  });

  it('serves a repeat request from cache', async () => {
    const fetchImpl = vi.fn(async () => ok({ success: true, data: [] }));
    const deps = { apiKey: KEY, fetchImpl: fetchImpl as unknown as typeof fetch };

    const first = await handleRequest(get('?type=matches&sport=football'), deps);
    const second = await handleRequest(get('?type=matches&sport=football'), deps);

    expect(first.headers.get('X-Cache')).toBe('MISS');
    expect(second.headers.get('X-Cache')).toBe('HIT');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('caches per query, so a different status still hits the provider', async () => {
    const fetchImpl = vi.fn(async () => ok({ success: true, data: [] }));
    const deps = { apiKey: KEY, fetchImpl: fetchImpl as unknown as typeof fetch };

    await handleRequest(get('?type=matches&sport=football&status=inprogress'), deps);
    await handleRequest(get('?type=matches&sport=football&status=upcoming'), deps);

    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('coalesces concurrent requests into one upstream call', async () => {
    let resolve: (value: Response) => void = () => {};
    const fetchImpl = vi.fn(
      () => new Promise<Response>((done) => { resolve = done; }),
    );
    const deps = { apiKey: KEY, fetchImpl: fetchImpl as unknown as typeof fetch };

    const a = handleRequest(get('?type=matches'), deps);
    const b = handleRequest(get('?type=matches'), deps);
    resolve(ok({ success: true, data: [] }));

    const [first, second] = await Promise.all([a, b]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('does not cache a failure — a 429 must lift', async () => {
    const fetchImpl = vi.fn(async () => new Response('quota', { status: 429 }));
    const deps = { apiKey: KEY, fetchImpl: fetchImpl as unknown as typeof fetch };

    const first = await handleRequest(get('?type=matches'), deps);
    const second = await handleRequest(get('?type=matches'), deps);

    expect(first.status).toBe(429);
    expect(second.status).toBe(429);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('handleRequest — failure classification', () => {
  const deps = (fetchImpl: typeof fetch, apiKey = KEY) => ({ apiKey, fetchImpl });

  it('reports a missing key as 503 with the secret name', async () => {
    const response = await handleRequest(get('?type=matches'), {
      fetchImpl: vi.fn() as unknown as typeof fetch,
    });
    expect(response.status).toBe(503);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.missing).toBe('SPORTSRC_V2_KEY');
  });

  it('rejects a blocked query before spending a request', async () => {
    const fetchImpl = vi.fn();
    const response = await handleRequest(
      get('?type=matches&status=scores'),
      deps(fetchImpl as unknown as typeof fetch),
    );

    expect(response.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps an exhausted allowance to 429 with a readable message', async () => {
    const response = await handleRequest(
      get('?type=matches'),
      deps((async () => new Response('quota', { status: 429 })) as unknown as typeof fetch),
    );

    expect(response.status).toBe(429);
    const body = (await response.json()) as Record<string, unknown>;
    expect(String(body.error)).toMatch(/allowance/i);
  });

  it('maps a rejected key to 502', async () => {
    const response = await handleRequest(
      get('?type=matches'),
      deps((async () => new Response('nope', { status: 401 })) as unknown as typeof fetch),
    );

    expect(response.status).toBe(502);
    const body = (await response.json()) as Record<string, unknown>;
    expect(String(body.error)).toMatch(/rejected the API key/i);
  });

  it('surfaces success:false inside a 200', async () => {
    const response = await handleRequest(
      get('?type=matches'),
      deps((async () => ok({ success: false, message: 'Unknown filter' })) as unknown as typeof fetch),
    );

    expect(response.status).toBe(502);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.error).toBe('Unknown filter');
  });

  it('classifies an unreachable provider', async () => {
    const response = await handleRequest(
      get('?type=matches'),
      deps((async () => {
        throw new TypeError('Failed to fetch');
      }) as unknown as typeof fetch),
    );

    expect(response.status).toBe(502);
    const body = (await response.json()) as Record<string, unknown>;
    expect(String(body.error)).toMatch(/could not be reached/i);
  });

  it('rejects an HTML body instead of passing it through', async () => {
    const response = await handleRequest(
      get('?type=matches'),
      deps((async () => new Response('<html>gateway</html>', { status: 200 })) as unknown as typeof fetch),
    );

    expect(response.status).toBe(502);
  });
});

describe('handleRequest — CORS and methods', () => {
  it('answers the preflight', async () => {
    const response = await handleRequest(
      new Request(url('?type=matches').toString(), { method: 'OPTIONS' }),
      { fetchImpl: vi.fn() as unknown as typeof fetch },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('refuses anything but GET', async () => {
    const response = await handleRequest(
      new Request(url('?type=matches').toString(), { method: 'POST' }),
      { apiKey: KEY, fetchImpl: vi.fn() as unknown as typeof fetch },
    );

    expect(response.status).toBe(405);
  });
});

// ---------------------------------------------------------------------------
// V3.5 — signed embed links and the free plan's locked leagues
//
// Probed live on 2026-12-15: `detail` returns `sources[].embedUrl` signed with
// an `expiresAt` deadline (unix seconds, ~5 minutes to OPEN the link), and on a
// free key a locked league's detail arrives with the whole fixture intact but
// `embedUrl: ""` and no `expiresAt`. The proxy must not serve a stale ticket
// from its cache, and must pass locked responses through untouched.
// ---------------------------------------------------------------------------

describe('V3.5 signed embed links', () => {
  const now = 1_797_346_000_000; // 2026-12-15T14:46:40Z

  function detailBody(expiresAt?: number, embedUrl = 'https://football77.org/embed-v3/?id=a&exp=1') {
    return {
      success: true,
      data: {
        match_info: { id: 'm-1', teams: { home: { name: 'A' }, away: { name: 'B' } } },
        sources: [
          {
            id: 'stream-1',
            streamNo: 1,
            source: 'PPV',
            hd: true,
            language: 'Unknown',
            embedUrl,
            ...(expiresAt !== undefined ? { expiresAt } : {}),
          },
        ],
      },
    };
  }

  it('reads the earliest expiry from the sources, in seconds or milliseconds', () => {
    const seconds = 1_797_346_300; // 5 minutes after `now`
    expect(embedExpiryMs(detailBody(seconds))).toBe(seconds * 1000);
    expect(embedExpiryMs(detailBody(seconds * 1000))).toBe(seconds * 1000);
    expect(
      embedExpiryMs({
        data: { sources: [{ expiresAt: seconds + 10 }, { expiresAt: seconds }] },
      }),
    ).toBe(seconds * 1000);
    // Locked leagues send no expiresAt; older payloads may carry none at all.
    expect(embedExpiryMs(detailBody(undefined, ''))).toBeUndefined();
    expect(embedExpiryMs({ data: { sources: [] } })).toBeUndefined();
    expect(embedExpiryMs(null)).toBeUndefined();
  });

  it('serves a cached detail only while its signed ticket is still openable', async () => {
    const expiresAt = Math.floor((now + 4 * 60_000) / 1000);
    const fetchImpl = vi.fn(async () => ok(detailBody(expiresAt)));
    const deps = { apiKey: KEY, fetchImpl: fetchImpl as unknown as typeof fetch, now: () => now };

    const first = await handleRequest(get('?type=detail&id=m-1'), deps);
    const second = await handleRequest(get('?type=detail&id=m-1'), deps);

    expect(first.status).toBe(200);
    expect(first.headers.get('X-Cache')).toBe('MISS');
    expect(second.headers.get('X-Cache')).toBe('HIT');
    // A signed link is a short-lived ticket: no shared cache may store it.
    expect(first.headers.get('Cache-Control')).toBe('no-store');
    expect(second.headers.get('Cache-Control')).toBe('no-store');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('re-asks upstream once the cached ticket is within the safety margin', async () => {
    // The ticket issued at `now` is openable for four minutes.
    let clock = now;
    const fetchImpl = vi.fn(async () => ok(detailBody(Math.floor((clock + 4 * 60_000) / 1000))));
    const deps = { apiKey: KEY, fetchImpl: fetchImpl as unknown as typeof fetch, now: () => clock };

    await handleRequest(get('?type=detail&id=m-1'), deps);
    // Two and a half minutes of opening window left: served from cache.
    clock = now + 90_000;
    expect((await handleRequest(get('?type=detail&id=m-1'), deps)).headers.get('X-Cache')).toBe('HIT');

    // Under a minute left: never hand that link to a viewer who just clicked.
    clock = now + 3 * 60_000 + 30_000;
    const refreshed = await handleRequest(get('?type=detail&id=m-1'), deps);
    expect(refreshed.headers.get('X-Cache')).toBe('MISS');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('does not store a detail whose ticket is already nearly expired', async () => {
    const nearlyExpired = Math.floor((now + 30_000) / 1000);
    const fetchImpl = vi.fn(async () => ok(detailBody(nearlyExpired)));
    const deps = { apiKey: KEY, fetchImpl: fetchImpl as unknown as typeof fetch, now: () => now };

    await handleRequest(get('?type=detail&id=m-1'), deps);
    await handleRequest(get('?type=detail&id=m-1'), deps);

    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('keeps the normal public TTL for a detail with no signed links', async () => {
    // A locked league on a free key: embedUrl is "" and there is no expiresAt,
    // so there is no ticket that could go stale.
    const fetchImpl = vi.fn(async () => ok(detailBody(undefined, '')));
    const deps = { apiKey: KEY, fetchImpl: fetchImpl as unknown as typeof fetch, now: () => now };

    const response = await handleRequest(get('?type=detail&id=m-1'), deps);

    expect(response.headers.get('Cache-Control')).toBe('public, max-age=600');
    expect((await response.json()) as Record<string, unknown>).toMatchObject({
      success: true,
      source: 'sportsrc-v2',
    });
  });

  it('passes a locked league through untouched — the page needs the fixture and the flag', async () => {
    const payload = {
      success: true,
      total_leagues: 1,
      total_matches: 1,
      locked_leagues: 1,
      locked_matches: 1,
      data: [
        {
          league: { name: 'Premier League', country: 'Jamaica', locked: true },
          matches: [{ id: 'm-1', has_stream: true, score: { current: { home: 1, away: 0 }, display: '1 - 0' } }],
        },
      ],
    };
    const fetchImpl = vi.fn(async () => ok(payload));
    const deps = { apiKey: KEY, fetchImpl: fetchImpl as unknown as typeof fetch };

    const response = await handleRequest(get('?type=matches&sport=football&status=inprogress'), deps);
    const body = (await response.json()) as Record<string, unknown>;

    expect(body.source).toBe('sportsrc-v2');
    expect(body.locked_leagues).toBe(1);
    expect(body.locked_matches).toBe(1);
    const groups = body.data as Array<{ league: { locked?: boolean } }>;
    expect(groups[0].league.locked).toBe(true);
  });

  it('surfaces the provider’s own 403 message so a plan limit is not mistaken for a bad key', async () => {
    const response = await handleRequest(
      get('?type=matches&sport=football'),
      {
        apiKey: KEY,
        fetchImpl: (async () =>
          new Response(
            JSON.stringify({
              success: false,
              message: 'Access Denied. Free plan cannot access type',
            }),
            { status: 403 },
          )) as unknown as typeof fetch,
      },
    );

    expect(response.status).toBe(502);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.upstream).toBe(403);
    expect(String(body.details)).toMatch(/Access Denied/);
  });
});
