import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Handler-level tests for the `draftkings-odds` edge function.
 *
 * apiContract.test.ts notes that this repo's proxy side is "verified by reading,
 * not executed" — that is avoidable here. The function's only Deno dependencies
 * are `Deno.serve` and `Deno.env`, so a two-method shim lets the real handler run
 * under vitest. DraftKings itself stays unreachable (no outbound network from CI,
 * and it geo-gates and bot-walls anyway), so `fetch` is stubbed per test.
 *
 * What this covers that reading cannot: URL construction, the league allowlist,
 * the SSRF guards on `site`/`eventGroupId`, the per-league cache, the kill
 * switch, upstream status mapping, and the response envelope on total failure.
 */

const DK_URL = 'https://fn.supabase.co/draftkings-odds';

type Handler = (request: Request) => Promise<Response>;

let handler: Handler;
const envStore = new Map<string, string>();
const upstreamCalls: string[] = [];

beforeAll(() => {
  (globalThis as Record<string, unknown>).Deno = {
    env: { get: (key: string) => envStore.get(key) },
    serve: (registered: Handler) => {
      handler = registered;
    },
  };
});

afterAll(() => {
  delete (globalThis as Record<string, unknown>).Deno;
});

/**
 * Re-import the function for every test.
 *
 * Its per-league TTL cache is module state, and caching is exactly what several
 * tests assert — so without a fresh module instance an earlier test's cached
 * payload leaks into the next one and the assertions pass or fail for reasons
 * that have nothing to do with the code under test.
 */
beforeEach(async () => {
  upstreamCalls.length = 0;
  envStore.clear();
  vi.resetModules();
  handler = undefined as unknown as Handler;
  await import('../../../supabase/functions/draftkings-odds/index.ts');
  expect(typeof handler).toBe('function');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * Stub the upstream DraftKings call, recording every URL requested.
 *
 * The abort signal is honoured on purpose: the handler's timeout is one of the
 * behaviours under test, and a stub that ignores `init.signal` would make that
 * test pass for the wrong reason.
 */
function stubUpstream(impl: (url: string) => Response | Promise<Response>) {
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    upstreamCalls.push(url);
    return new Promise<Response>((resolve, reject) => {
      const signal = init?.signal;
      const abort = () => {
        const error = new Error('The operation was aborted');
        error.name = 'AbortError';
        reject(error);
      };
      if (signal?.aborted) return abort();
      signal?.addEventListener('abort', abort, { once: true });
      Promise.resolve(impl(url)).then(resolve, reject);
    });
  });
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const eventGroup = (name: string, eventCount = 0) =>
  jsonResponse({
    eventGroup: {
      name,
      events: Array.from({ length: eventCount }, (_, i) => ({ eventId: i + 1 })),
      offerCategories: [],
    },
  });

async function call(query = '', method = 'GET') {
  const response = await handler(new Request(`${DK_URL}${query}`, { method }));
  const text = await response.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, headers: response.headers, body };
}

const idsRequested = () => upstreamCalls.map((url) => url.match(/eventgroups\/(\d+)/)?.[1]);

describe('request handling', () => {
  it('answers CORS preflight and rejects writes', async () => {
    const preflight = await call('', 'OPTIONS');
    expect(preflight.status).toBe(200);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('*');

    expect((await call('', 'POST')).status).toBe(405);
  });

  it('builds the documented DraftKings URL for the default slate', async () => {
    stubUpstream(() => eventGroup('NFL'));
    const res = await call('');

    expect(upstreamCalls).toHaveLength(6);
    expect(upstreamCalls[0]).toBe(
      'https://sportsbook.draftkings.com//sites/US-SB/api/v5/eventgroups/88808?format=json',
    );
    // Empty slate is a normal state, not a server error.
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(false);
    expect(res.body.warnings.join(' ')).toMatch(/no events|no moneyline|no fixtures/);
  });

  it('envelopes every response, even a total failure', async () => {
    stubUpstream(() => Promise.reject(new Error('no outbound network')));
    const res = await call('?league=nfl');

    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({
      success: false,
      bookmaker: 'DraftKings',
      provider: 'draftkings',
      source: 'unofficial',
      oddsType: 'prematch',
    });
    expect(res.body.warnings).toHaveLength(1);
    expect(res.body.warnings[0]).toMatch(/no outbound network/);
    expect(res.body.failedLeagues).toEqual(['nfl']);
    expect(res.headers.get('x-cache')).toBe('MISS');
  });
});

describe('league resolution', () => {
  // One mapping per test: assertions in the same `it` share the module instance,
  // and therefore share its TTL cache — `nfl` requested earlier in a test is
  // served from cache on the next line, silently disappearing from
  // `upstreamCalls`. That is the cache working, not a bug, but it makes compound
  // assertions misleading.
  it('maps football to NFL only', async () => {
    stubUpstream(() => eventGroup('X'));
    await call('?sport=football');
    expect(idsRequested()).toEqual(['88808']);
  });

  it('maps soccer to the five European leagues', async () => {
    stubUpstream(() => eventGroup('X'));
    await call('?sport=soccer');
    expect(idsRequested()).toEqual(['40253', '40685', '40031', '40481', '40030']);
  });

  it('falls back to the default slate for a sport DraftKings does not cover', async () => {
    stubUpstream(() => eventGroup('X'));
    // Tennis has no confirmed event group: fetch the default slate rather than
    // nothing (a tennis page wants *some* odds) or crashing.
    await call('?sport=tennis');
    expect(idsRequested()).toEqual(['88808', '42648', '42133', '84240', '40253', '40685']);
  });

  it('de-duplicates and ignores unknown league keys', async () => {
    stubUpstream(() => eventGroup('X'));
    await call('?leagues=nfl,nfl,epl,bogus');
    expect(idsRequested()).toEqual(['88808', '40253']);
  });

  it('caps the all-leagues fan-out', async () => {
    stubUpstream(() => eventGroup('X'));
    await call('?leagues=all');
    expect(upstreamCalls.length).toBeLessThanOrEqual(10);
    expect(new Set(idsRequested()).size).toBe(idsRequested().length);
  });

  it('rejects an unknown-only league with a grep-able error', async () => {
    stubUpstream(() => eventGroup('X'));
    const res = await call('?leagues=notaleague');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Supported:/);
  });
});

describe('SSRF and input guards', () => {
  // Split per guard for the same cache reason as the league tests above.
  it('ignores a non-numeric eventGroupId instead of interpolating it', async () => {
    stubUpstream(() => eventGroup('X'));
    await call(`?league=nfl&eventGroupId=${encodeURIComponent('1/../../evil')}`);
    expect(upstreamCalls[0]).toContain('/eventgroups/88808?format=json');
    expect(upstreamCalls[0]).not.toMatch(/evil|\.\./);
  });

  it('honours a numeric eventGroupId for a single league (the escape hatch)', async () => {
    stubUpstream(() => eventGroup('X'));
    await call('?league=nfl&eventGroupId=12345');
    expect(upstreamCalls[0]).toContain('/eventgroups/12345?');
  });

  it('falls back to US-SB for an unallowlisted site', async () => {
    stubUpstream(() => eventGroup('X'));
    await call(`?league=nfl&site=${encodeURIComponent('evil.example.com/x')}`);
    expect(upstreamCalls[0]).toContain('//sites/US-SB/');
    expect(upstreamCalls[0]).not.toContain('evil.example.com');
  });

  it('honours a legitimate state feed, case-insensitively', async () => {
    stubUpstream(() => eventGroup('X'));
    await call('?league=nfl&site=us-nj-sb');
    expect(upstreamCalls[0]).toContain('//sites/US-NJ-SB/');
  });

  it('clamps limit and rejects unknown oddsType values', async () => {
    stubUpstream(() => eventGroup('X'));
    const huge = await call('?league=nfl&limit=99999');
    expect(huge.status).toBe(200);
    const weird = await call('?league=nfl&oddsType=../../etc/passwd');
    expect(weird.body.oddsType).toBe('prematch');
  });
});

describe('kill switch and caching', () => {
  it('stops every upstream request when DK_ODDS_DISABLED is set', async () => {
    stubUpstream(() => eventGroup('NFL'));
    envStore.set('DK_ODDS_DISABLED', 'true');

    const res = await call('?league=nfl');

    expect(upstreamCalls).toHaveLength(0);
    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/disabled/i);
  });

  it('serves the second identical request from cache', async () => {
    stubUpstream(() => eventGroup('NFL'));

    const first = await call('?league=nfl');
    const second = await call('?league=nfl');

    expect(upstreamCalls).toHaveLength(1);
    expect(first.headers.get('x-cache')).toBe('MISS');
    expect(second.headers.get('x-cache')).toBe('HIT');
    expect(second.body.success).toBe(first.body.success);
  });

  it('does not cache a refused request, so recovery is immediate', async () => {
    let attempts = 0;
    stubUpstream(() => {
      attempts++;
      return attempts === 1 ? new Response('denied', { status: 451 }) : eventGroup('NFL');
    });

    const blocked = await call('?league=nba&limit=1');
    expect(blocked.body.warnings.join(' ')).toMatch(/geo\/bot protection/);

    // Second call must go upstream again — a cached 451 would pin the outage for
    // the whole TTL after DraftKings starts answering.
    const recovered = await call('?league=nba&limit=2');
    expect(attempts).toBe(2);
    expect(recovered.body.warnings.join(' ')).not.toMatch(/geo\/bot/);
  });
});

describe('upstream failure mapping', () => {
  const cases: Array<[number, RegExp]> = [
    [403, /geo\/bot protection|rate limiting/i],
    [429, /rate limiting/i],
    [451, /geo\/bot protection/i],
    [404, /renumbered/i],
    [500, /HTTP 500/],
  ];

  it.each(cases)('maps HTTP %i to an actionable warning', async (status, pattern) => {
    stubUpstream(() => new Response('nope', { status }));
    const res = await call('?league=nhl');
    expect(res.body.warnings.join(' ')).toMatch(pattern);
  });

  it('treats a WAF challenge page as a failure, never as odds', async () => {
    stubUpstream(
      () =>
        new Response('<html><head><title>Attention Required!</title></head></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
    );
    const res = await call('?league=nfl');
    expect(res.body.matches).toEqual([]);
    expect(res.body.warnings.join(' ')).toMatch(/non-JSON body/);
  });

  it('reports a timeout distinctly from a refusal', async () => {
    envStore.set('DK_TIMEOUT_MS', '20');
    stubUpstream(() => new Promise<Response>((resolve) => setTimeout(() => resolve(eventGroup('NFL')), 500)));

    const res = await call('?league=nfl');
    expect(res.body.warnings.join(' ')).toMatch(/timed out/i);
  });
});
