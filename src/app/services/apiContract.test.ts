import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * API-layer contract tests.
 *
 * The Supabase edge function and RapidAPI are unreachable from a sandboxed test
 * run, so these exercise the *client* side of the contract with fetch mocked:
 * the exact URL/headers sent, and how each service degrades when the upstream
 * misbehaves. The proxy side (supabase/functions/rapidapi/index.ts) is verified
 * by reading, not executed here.
 */

const requested: { url: string; init: RequestInit }[] = [];

function mockResponse(body: string, status = 200) {
  return new Response(body, { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  requested.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(impl: (url: string) => Response | Promise<Response>) {
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requested.push({ url, init: init ?? {} });
    return Promise.resolve(impl(url));
  });
}

describe('fetchSupabaseApi request shape', () => {
  it('routes through the rapidapi edge function with the anon key', async () => {
    stubFetch(() => mockResponse('[]'));
    const { fetchSupabaseApi } = await import('./supabaseApi');

    await fetchSupabaseApi('predictions', { market: 'classic' });

    expect(requested).toHaveLength(1);
    const { url, init } = requested[0];
    expect(url).toContain('/functions/v1/rapidapi?');
    expect(url).toContain('service=predictions');
    expect(url).toContain('market=classic');
    // The browser must never hold a RapidAPI key.
    expect(JSON.stringify(init.headers)).not.toMatch(/rapidapi/i);
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^Bearer ey/);
  });

  it('surfaces the upstream error message rather than a bare status', async () => {
    stubFetch(() => mockResponse('{"error":"RAPIDAPI_KEY is not configured"}', 503));
    const { fetchSupabaseApi } = await import('./supabaseApi');

    await expect(fetchSupabaseApi('predictions')).rejects.toThrow(
      'RAPIDAPI_KEY is not configured'
    );
  });
});

describe('getPredictions', () => {
  it('returns [] (not null) when the upstream shape is unrecognised', async () => {
    stubFetch(() => mockResponse('{"unexpected":true}'));
    const { getPredictions } = await import('./footballApi');

    const res = await getPredictions({ market: 'classic' });

    // Note: error is null here even though nothing was found — callers cannot
    // distinguish "no predictions today" from "we could not parse the feed".
    expect(res.data).toEqual([]);
    expect(res.error).toBeNull();
  });

  it('reports an error when the request fails', async () => {
    stubFetch(() => mockResponse('{"error":"Upstream API request failed"}', 502));
    const { getPredictions } = await import('./footballApi');

    const res = await getPredictions();

    expect(res.data).toBeNull();
    expect(res.error).toBe('Upstream API request failed');
  });
});

describe('getBetigoloHistory degradation', () => {
  it('falls back to demo history on an empty 200 body', async () => {
    // An empty body makes fetchSupabaseApi resolve to null.
    stubFetch(() => mockResponse(''));
    const { getBetigoloHistory } = await import('./betigoloApi');

    const res = await getBetigoloHistory();

    expect(res.data).not.toBeNull();
    expect(res.data!.length).toBeGreaterThan(0);
    // The diagnostic must be actionable, not a TypeError from an unguarded
    // property read.
    expect(res.error).toMatch(/empty response/i);
    expect(res.error).not.toMatch(/Cannot read properties/);
  });

  it('unwraps a nested { history: [...] } envelope', async () => {
    stubFetch(() => mockResponse('{"history":[{"id":"h1","home_team":"A","away_team":"B"}]}'));
    const { getBetigoloHistory } = await import('./betigoloApi');

    const res = await getBetigoloHistory();

    expect(res.data).toHaveLength(1);
    expect(res.error).toBeNull();
  });
});
