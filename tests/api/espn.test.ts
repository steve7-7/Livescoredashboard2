/**
 * Guardrails for the generic ESPN proxy (`api/espn.ts`).
 *
 * This handler is the one place the app can be talked into making an outbound
 * request, so the *rejections* matter more than the happy path: a hole here
 * turns a public endpoint into an open proxy. Each `it.each` case below is a
 * concrete attempt to escape the allowlist.
 *
 * The 4xx pass-through case is behavioural, not just defensive — the team
 * schedule fallback relies on a failed first mirror surfacing as a non-OK
 * response. Collapsing it to a 200 would silently turn "mirror one is down"
 * into "this team has no fixtures".
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

function response() {
  return {
    status: vi.fn().mockReturnThis(),
    setHeader: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
}

/** Fresh module per test — the handler memoises responses for 30s. */
async function loadHandler() {
  vi.resetModules();
  return (await import('../../api/espn')).default;
}

afterEach(() => vi.unstubAllGlobals());

describe('espn proxy', () => {
  describe('upstream resolution', () => {
    it('forwards an allowlisted path to the fixed ESPN host', async () => {
      const payload = { articles: [{ headline: 'Knicks hold on' }] };
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload)));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      const res = response();
      await espnApi(
        { method: 'GET', query: { path: 'site/v2/sports/basketball/nba/news', limit: '20' } },
        res,
      );

      expect(fetchMock).toHaveBeenCalledWith(
        'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=20',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(payload);
    });

    it('reads the web mirror only when asked', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('{"events":[]}'));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      await espnApi(
        {
          method: 'GET',
          query: { path: 'site/v2/sports/soccer/all/teams/359/schedule', host: 'web' },
        },
        response(),
      );

      expect(fetchMock).toHaveBeenCalledWith(
        'https://site.web.api.espn.com/apis/site/v2/sports/soccer/all/teams/359/schedule',
        expect.any(Object),
      );
    });

    it('supports the core-v2 standings root and its parameters', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      await espnApi(
        {
          method: 'GET',
          query: {
            path: 'v2/sports/basketball/nba/standings',
            region: 'us',
            lang: 'en',
            contentorigin: 'espn',
          },
        },
        response(),
      );

      expect(fetchMock).toHaveBeenCalledWith(
        'https://site.api.espn.com/apis/v2/sports/basketball/nba/standings?region=us&lang=en&contentorigin=espn',
        expect.any(Object),
      );
    });

    it('forwards an event summary id', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      await espnApi(
        { method: 'GET', query: { path: 'site/v2/sports/basketball/nba/summary', event: '401810001' } },
        response(),
      );

      expect(fetchMock).toHaveBeenCalledWith(
        'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=401810001',
        expect.any(Object),
      );
    });

    it('forwards a league scoreboard for one dates day', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('{"events":[]}'));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      await espnApi(
        { method: 'GET', query: { path: 'site/v2/sports/soccer/eng.1/scoreboard', dates: '20261020' } },
        response(),
      );

      expect(fetchMock).toHaveBeenCalledWith(
        'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=20261020',
        expect.any(Object),
      );
    });

    it('forwards core-API league metadata without the /apis root', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      await espnApi(
        { method: 'GET', query: { path: 'v2/sports/soccer/leagues/eng.1', host: 'core', lang: 'en' } },
        response(),
      );

      expect(fetchMock).toHaveBeenCalledWith(
        'https://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1?lang=en',
        expect.any(Object),
      );
    });

    it('forwards core-API season leaders and athlete names', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      await espnApi(
        {
          method: 'GET',
          query: {
            path: 'v2/sports/soccer/leagues/eng.1/seasons/2026/types/1/leaders',
            host: 'core',
            lang: 'en',
          },
        },
        response(),
      );
      await espnApi(
        { method: 'GET', query: { path: 'v2/sports/soccer/athletes/253989', host: 'core', lang: 'en' } },
        response(),
      );

      expect(fetchMock).toHaveBeenCalledWith(
        'https://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/seasons/2026/types/1/leaders?lang=en',
        expect.any(Object),
      );
      expect(fetchMock).toHaveBeenCalledWith(
        'https://sports.core.api.espn.com/v2/sports/soccer/athletes/253989?lang=en',
        expect.any(Object),
      );
    });

    it('forwards the core-API betting endpoints', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      const paths = [
        'v2/sports/soccer/leagues/eng.1/events/704624/competitions/704624/odds',
        'v2/sports/soccer/leagues/eng.1/events/704624/competitions/704624/probabilities',
        'v2/sports/soccer/leagues/eng.1/events/704624/competitions/704624/predictor',
        'v2/sports/football/leagues/nfl/seasons/2026/futures',
        'v2/sports/basketball/leagues/nba/seasons/2026/types/2/teams/13/ats',
        'v2/sports/basketball/leagues/nba/seasons/2026/types/2/teams/13/odds-records',
      ];
      for (const path of paths) {
        await espnApi({ method: 'GET', query: { path, host: 'core', lang: 'en' } }, response());
        expect(fetchMock).toHaveBeenCalledWith(
          `https://sports.core.api.espn.com/${path}?lang=en`,
          expect.any(Object),
        );
      }
    });

    it('rejects a non-GET method without touching the network', async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      const res = response();
      await espnApi({ method: 'POST', query: { path: 'site/v2/sports/basketball/nba/news' } }, res);

      expect(res.status).toHaveBeenCalledWith(405);
      expect(res.setHeader).toHaveBeenCalledWith('Allow', 'GET');
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('allowlist enforcement', () => {
    const rejected: Array<[string, Record<string, string>]> = [
      ['a missing path', {}],
      ['path traversal', { path: 'site/v2/sports/../../etc/passwd' }],
      ['a traversal inside a league segment', { path: 'site/v2/sports/soccer/eng.1/../../admin/news' }],
      ['an absolute URL', { path: 'https://evil.example.com/apis/site/v2/sports/soccer/eng.1/news' }],
      ['an unsupported resource', { path: 'site/v2/sports/soccer/eng.1/secret' }],
      ['an unsupported sport', { path: 'site/v2/sports/cricket/ipl/news' }],
      ['a bare resource with no league', { path: 'site/v2/sports/soccer/news' }],
      ['an unknown host key', { path: 'site/v2/sports/soccer/eng.1/news', host: 'evil' }],
      ['an unlisted parameter', { path: 'site/v2/sports/soccer/eng.1/news', url: 'https://evil.example.com' }],
      ['a parameter smuggled into a value', { path: 'site/v2/sports/soccer/eng.1/news', limit: '10&url=bad' }],
      ['a malformed limit', { path: 'site/v2/sports/soccer/eng.1/news', limit: '0' }],
      ['an oversized limit', { path: 'site/v2/sports/soccer/eng.1/news', limit: '100000' }],
      ['a non-numeric event id', { path: 'site/v2/sports/soccer/eng.1/summary', event: 'abc' }],
      ['an over-long region', { path: 'site/v2/sports/soccer/eng.1/standings', region: 'usa' }],
      ['a site-shaped path replayed against the core host', { path: 'site/v2/sports/soccer/eng.1/news', host: 'core' }],
      ['a core-shaped path replayed against the site host', { path: 'v2/sports/soccer/leagues/eng.1', host: 'site' }],
      ['an unlisted core resource', { path: 'v2/sports/soccer/leagues/eng.1/teams', host: 'core' }],
      ['a traversal inside a core athlete path', { path: 'v2/sports/soccer/athletes/../admin', host: 'core' }],
      ['a malformed core season', { path: 'v2/sports/soccer/leagues/eng.1/seasons/20x6/types/1/leaders', host: 'core' }],
      ['a betting path with a non-numeric event id', { path: 'v2/sports/soccer/leagues/eng.1/events/abc/competitions/704624/odds', host: 'core' }],
      ['a betting path replayed against the site host', { path: 'v2/sports/soccer/leagues/eng.1/events/704624/competitions/704624/odds', host: 'site' }],
      ['an unlisted betting resource', { path: 'v2/sports/soccer/leagues/eng.1/events/704624/competitions/704624/spread', host: 'core' }],
      ['a malformed futures season', { path: 'v2/sports/soccer/leagues/eng.1/seasons/26/futures', host: 'core' }],
      ['an ATS path without a team id', { path: 'v2/sports/soccer/leagues/eng.1/seasons/2026/types/2/teams/ats', host: 'core' }],
    ];

    it.each(rejected)('rejects %s with 400 and never calls upstream', async (_label, query) => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      const res = response();
      await espnApi({ method: 'GET', query: query as Record<string, string> }, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('rejects an over-long path', async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      const res = response();
      await espnApi(
        { method: 'GET', query: { path: `site/v2/sports/soccer/${'a'.repeat(200)}/news` } },
        res,
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('failure handling', () => {
    it('passes a 4xx through so a caller can try its next mirror', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 404 })));
      const espnApi = await loadHandler();

      const res = response();
      await espnApi(
        { method: 'GET', query: { path: 'site/v2/sports/soccer/all/teams/359/schedule', host: 'web' } },
        res,
      );

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(res.json).toHaveBeenCalledWith({ error: 'ESPN responded 404' });
    });

    it('maps a 5xx upstream to 503', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('boom', { status: 502 })));
      const espnApi = await loadHandler();

      const res = response();
      await espnApi({ method: 'GET', query: { path: 'site/v2/sports/soccer/eng.1/news' } }, res);

      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    });

    it('maps a network failure and a timeout to 503', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ENETUNREACH')));
      const espnApi = await loadHandler();

      const res = response();
      await espnApi({ method: 'GET', query: { path: 'site/v2/sports/soccer/eng.1/news' } }, res);

      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.stringContaining('temporarily unavailable') }),
      );
    });

    it('does not cache a failed response', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response('boom', { status: 500 }))
        .mockResolvedValueOnce(new Response('{"articles":[]}'));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();
      const query = { path: 'site/v2/sports/soccer/eng.1/news' };

      await espnApi({ method: 'GET', query }, response());
      const second = response();
      await espnApi({ method: 'GET', query }, second);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(second.status).toHaveBeenCalledWith(200);
    });
  });

  describe('resilience', () => {
    it('serves the last good body when a later attempt fails', async () => {
      // The exact "ESPN failure" a visitor sees: one transient upstream error
      // used to turn every scoreboard into an empty state. A body ESPN already
      // returned is a better answer than a 503, and the header says so.
      const payload = { articles: [{ headline: 'Knicks hold on' }] };
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify(payload)))
        .mockRejectedValueOnce(new Error('ENETUNREACH'))
        .mockRejectedValueOnce(new Error('ENETUNREACH'));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();
      const query = { path: 'site/v2/sports/basketball/nba/news' };

      await espnApi({ method: 'GET', query }, response());

      // Blow past the fresh-cache window so the handler goes upstream again.
      vi.useFakeTimers();
      vi.setSystemTime(new Date(Date.now() + 31_000));
      const second = response();
      await espnApi({ method: 'GET', query }, second);
      vi.useRealTimers();

      expect(second.status).toHaveBeenCalledWith(200);
      expect(second.setHeader).toHaveBeenCalledWith('X-ESPN-Stale', '1');
      expect(second.json).toHaveBeenCalledWith(payload);
    });

    it('still answers 503 when there is nothing to fall back to', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ENETUNREACH')));
      const espnApi = await loadHandler();

      const res = response();
      await espnApi({ method: 'GET', query: { path: 'site/v2/sports/soccer/esp.1/news' } }, res);

      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.setHeader).not.toHaveBeenCalledWith('X-ESPN-Stale', '1');
    });

    it('retries a 5xx once before giving up', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response('boom', { status: 502 }))
        .mockResolvedValueOnce(new Response('{\"articles\":[]}'));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      const res = response();
      await espnApi({ method: 'GET', query: { path: 'site/v2/sports/soccer/eng.1/news' } }, res);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('never retries a 4xx — a missing resource is an answer', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('nope', { status: 404 }));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();

      const res = response();
      await espnApi({ method: 'GET', query: { path: 'site/v2/sports/soccer/eng.1/news' } }, res);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('caching', () => {
    it('collapses repeat reads of the same resource into one upstream call', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('{"articles":[]}'));
      vi.stubGlobal('fetch', fetchMock);
      const espnApi = await loadHandler();
      const query = { path: 'site/v2/sports/basketball/nba/news', limit: '20' };

      await espnApi({ method: 'GET', query }, response());
      const second = response();
      await espnApi({ method: 'GET', query }, second);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(second.status).toHaveBeenCalledWith(200);
      expect(second.setHeader).toHaveBeenCalledWith(
        'Cache-Control',
        'public, s-maxage=30, stale-while-revalidate=60',
      );
    });
  });
});
