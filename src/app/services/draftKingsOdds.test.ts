import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sameTeam } from '../../../supabase/functions/draftkings-odds/normalize';
import type { MatchOdds } from './matchOdds';

/**
 * Browser-side contract for the DraftKings odds feed.
 *
 * DraftKings itself is unreachable from a sandboxed test run (no outbound
 * network, plus geo-gating and bot detection), so — exactly as
 * apiContract.test.ts does for RapidAPI — these exercise the client half with
 * fetch mocked: the URL and headers sent, and how the service degrades when the
 * proxy is blocked, slow, or returns something unparseable.
 */

const requested: { url: string; init: RequestInit }[] = [];

function mockResponse(body: string, status = 200) {
  return new Response(body, { status, headers: { 'Content-Type': 'application/json' } });
}

function stubFetch(impl: (url: string) => Response | Promise<Response>) {
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requested.push({ url, init: init ?? {} });
    return Promise.resolve(impl(url));
  });
}

function enableDraftKings() {
  vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
}

/**
 * Pin the flag OFF.
 *
 * Not optional: vitest loads the developer's `.env`, and DRAFTKINGS_ODDS.md
 * tells anyone trying the feature to set VITE_ENABLE_DRAFTKINGS_ODDS=true there.
 * Without this, enabling the feed locally turns four green tests red — which
 * reads exactly like "you broke something". Every test here starts from a known
 * state and opts in explicitly.
 */
function disableDraftKings() {
  vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'false');
}

beforeEach(async () => {
  requested.length = 0;
  vi.resetModules();
  disableDraftKings();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Fresh module instance so the env flag is read after stubbing. */
async function loadService() {
  return await import('./draftKingsOdds');
}

describe('draftKingsEnabled', () => {
  it('is off unless the operator explicitly opts in', async () => {
    disableDraftKings();
    const { draftKingsEnabled } = await loadService();
    expect(draftKingsEnabled()).toBe(false);
  });

  it('is on when VITE_ENABLE_DRAFTKINGS_ODDS=true', async () => {
    enableDraftKings();
    const { draftKingsEnabled } = await loadService();
    expect(draftKingsEnabled()).toBe(true);
  });
});

describe('fetchDraftKingsOdds request shape', () => {
  it('does not touch the network while disabled', async () => {
    disableDraftKings();
    stubFetch(() => mockResponse('{}'));
    const { fetchDraftKingsOdds } = await loadService();

    const res = await fetchDraftKingsOdds({ leagues: ['nfl'] });

    expect(requested).toHaveLength(0);
    expect(res.success).toBe(false);
    expect(res.matches).toEqual([]);
    expect(res.error).toMatch(/disabled/i);
  });

  it('routes through the edge function with the anon key and no third-party secret', async () => {
    enableDraftKings();
    stubFetch(() => mockResponse('{"success":true,"bookmaker":"DraftKings","matches":[]}'));
    const { fetchDraftKingsOdds, DRAFTKINGS_FUNCTION } = await loadService();

    await fetchDraftKingsOdds({ leagues: ['nfl', 'epl'], markets: ['moneyline', 'total'], limit: 25 });

    expect(requested).toHaveLength(1);
    const { url, init } = requested[0];
    expect(url).toContain(`/functions/v1/${DRAFTKINGS_FUNCTION}?`);
    expect(decodeURIComponent(url)).toContain('leagues=nfl,epl');
    expect(decodeURIComponent(url)).toContain('markets=moneyline,total');
    expect(url).toContain('limit=25');
    // The browser holds no DraftKings credential — there is none to hold, which
    // is the whole point of the unofficial route, but the anon key must still
    // be the only thing sent.
    expect(JSON.stringify(init.headers)).not.toMatch(/rapidapi|draftkings-key|x-api-key/i);
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^Bearer ey/);
    expect(init.credentials).toBe('omit');
  });

  it('sends the sport hint when no explicit leagues are given', async () => {
    enableDraftKings();
    stubFetch(() => mockResponse('{"success":true,"matches":[]}'));
    const { fetchDraftKingsOdds, buildDraftKingsUrl } = await loadService();

    await fetchDraftKingsOdds({ sport: 'soccer' });

    expect(requested[0].url).toContain('sport=soccer');
    expect(requested[0].url).not.toContain('leagues=');
    // leagues win over sport when both are supplied
    expect(buildDraftKingsUrl({ sport: 'soccer', leagues: ['epl'] })).toContain('leagues=epl');
    expect(buildDraftKingsUrl({ sport: 'soccer', leagues: ['epl'] })).not.toContain('sport=');
  });
});

describe('fetchDraftKingsOdds degradation', () => {
  const okBody = JSON.stringify({
    success: true,
    bookmaker: 'DraftKings',
    oddsType: 'prematch',
    leagues: ['nfl'],
    warnings: ['nba: no fixtures survived normalization'],
    matches: [
      {
        id: '34118042',
        dkEventId: '34118042',
        homeTeam: 'Seattle Seahawks',
        awayTeam: 'New England Patriots',
        league: 'NFL',
        kickoffAt: '2026-09-25T00:15:00Z',
        homeOdds: 1.571,
        drawOdds: null,
        awayOdds: 2.45,
        deepLink: 'https://sportsbook.draftkings.com/event/34118042',
        american: { home: '-175', draw: null, away: '+145' },
        spread: { line: -3.5, homeOdds: 1.847, awayOdds: 1.98, homeAmerican: '-118', awayAmerican: '-102' },
        total: null,
        markets: ['moneyline', 'spread'],
      },
    ],
  });

  it('passes a healthy payload through untouched', async () => {
    enableDraftKings();
    stubFetch(() => mockResponse(okBody));
    const { fetchDraftKingsOdds } = await loadService();

    const res = await fetchDraftKingsOdds({ leagues: ['nfl'] });

    expect(res.success).toBe(true);
    expect(res.bookmaker).toBe('DraftKings');
    expect(res.provider).toBe('draftkings');
    expect(res.leagues).toEqual(['nfl']);
    expect(res.warnings).toEqual(['nba: no fixtures survived normalization']);
    expect(res.matches[0].spread?.line).toBe(-3.5);
    expect(res.matches[0].american.home).toBe('-175');
  });

  it('surfaces a geo/bot block as a failed response, never a throw', async () => {
    enableDraftKings();
    stubFetch(() =>
      mockResponse(
        JSON.stringify({
          success: false,
          matches: [],
          error: 'DraftKings refused the request (HTTP 451) — geo/bot protection or rate limiting',
          warnings: ['nfl: DraftKings refused the request (HTTP 451)'],
        }),
        502,
      ),
    );
    const { fetchDraftKingsOdds } = await loadService();

    const res = await fetchDraftKingsOdds({ leagues: ['nfl'] });

    expect(res.success).toBe(false);
    expect(res.matches).toEqual([]);
    expect(res.error).toMatch(/geo\/bot protection/i);
    expect(res.warnings).toHaveLength(1);
  });

  it('handles an empty body, junk body and a non-success envelope', async () => {
    enableDraftKings();
    const { fetchDraftKingsOdds } = await loadService();

    stubFetch(() => mockResponse(''));
    expect((await fetchDraftKingsOdds({ leagues: ['nfl'], limit: 1 })).error).toMatch(/empty response/i);

    stubFetch(() => mockResponse('<html><body>Are you a robot?</body></html>'));
    expect((await fetchDraftKingsOdds({ leagues: ['nfl'], limit: 2 })).error).toMatch(/invalid response/i);

    stubFetch(() => mockResponse('{"success":true}'));
    const noMatches = await fetchDraftKingsOdds({ leagues: ['nfl'], limit: 3 });
    expect(noMatches.success).toBe(false);
    expect(noMatches.matches).toEqual([]);
  });

  it('reports a timeout distinctly from a network failure', async () => {
    enableDraftKings();
    const { fetchDraftKingsOdds } = await loadService();

    vi.stubGlobal('fetch', () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      return Promise.reject(error);
    });
    expect((await fetchDraftKingsOdds({ leagues: ['nfl'], limit: 4 })).error).toMatch(/timed out/i);

    vi.stubGlobal('fetch', () => Promise.reject(new Error('Failed to fetch')));
    expect((await fetchDraftKingsOdds({ leagues: ['nfl'], limit: 5 })).error).toBe('Failed to fetch');
  });

  it('de-duplicates concurrent requests for the same slate', async () => {
    enableDraftKings();
    stubFetch(() => mockResponse(okBody));
    const { fetchDraftKingsOdds } = await loadService();

    const [a, b] = await Promise.all([
      fetchDraftKingsOdds({ leagues: ['nfl'], limit: 50 }),
      fetchDraftKingsOdds({ leagues: ['nfl'], limit: 50 }),
    ]);

    expect(requested).toHaveLength(1);
    expect(a).toBe(b);
  });
});

describe('teamFuzzyMatch', () => {
  const cases: Array<[string, string, boolean]> = [
    ['WAS Commanders', 'Washington Commanders', true],
    ['Man City', 'Manchester City', true],
    ['NE Patriots', 'New England Patriots', true],
    ['OKC Thunder', 'Oklahoma City Thunder', true],
    ['Los Angeles Lakers', 'Los Angeles Clippers', false],
    ['New York Giants', 'New York Jets', false],
    ['Arsenal', 'Chelsea', false],
    ['Real Madrid', 'Real Sociedad', false],
    ['Liverpool', 'Liverpool', true],
    ['', 'Liverpool', false],
  ];

  it('matches abbreviations but never two sides from the same city', async () => {
    const { teamFuzzyMatch } = await loadService();
    for (const [a, b, expected] of cases) {
      expect(teamFuzzyMatch(a, b), `${a} ↔ ${b}`).toBe(expected);
    }
  });

  /**
   * The edge function cannot import from src/ (a Supabase deploy uploads only
   * the function's own folder), so `sameTeam` is duplicated as
   * `teamFuzzyMatch`. This is the guard that keeps the two from drifting: a
   * fixture joined on one side of the boundary and missed on the other shows up
   * as prices that silently never render.
   */
  it('stays in lockstep with sameTeam() in the edge function', async () => {
    const { teamFuzzyMatch } = await loadService();
    for (const [a, b] of cases) {
      expect(teamFuzzyMatch(a, b), `${a} ↔ ${b}`).toBe(sameTeam(a, b));
      expect(teamFuzzyMatch(b, a), `${b} ↔ ${a}`).toBe(sameTeam(b, a));
    }
  });
});

describe('fuzzyFindOdds', () => {
  const row = (home: string, away: string): MatchOdds => ({
    id: `${home}-${away}`,
    homeTeam: home,
    awayTeam: away,
    league: 'NFL',
    homeOdds: 1.9,
    drawOdds: null,
    awayOdds: 1.9,
  });

  it('finds a row when DraftKings spells the sides differently', async () => {
    const { fuzzyFindOdds } = await loadService();
    const rows = [row('SEA Seahawks', 'NE Patriots'), row('BUF Bills', 'WAS Commanders')];

    expect(fuzzyFindOdds(rows, 'Seattle Seahawks', 'New England Patriots')?.id).toBe(
      'SEA Seahawks-NE Patriots',
    );
  });

  it('refuses to guess when two fixtures could both match', async () => {
    const { fuzzyFindOdds } = await loadService();
    // A home-and-away double-header between the same two clubs.
    const rows = [row('Lakers', 'Celtics'), row('Los Angeles Lakers', 'Boston Celtics')];

    expect(fuzzyFindOdds(rows, 'LA Lakers', 'Boston Celtics')).toBeNull();
  });

  it('requires both sides to match', async () => {
    const { fuzzyFindOdds } = await loadService();
    const rows = [row('SEA Seahawks', 'NE Patriots')];

    expect(fuzzyFindOdds(rows, 'Seattle Seahawks', 'Buffalo Bills')).toBeNull();
    expect(fuzzyFindOdds([], 'Seattle Seahawks', 'NE Patriots')).toBeNull();
  });
});
