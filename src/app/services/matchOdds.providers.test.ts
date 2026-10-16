import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Provider dispatch and merge behaviour in fetchOdds.
 *
 * Both upstreams are mocked at the fetch layer and routed by URL, so these
 * cover the part that actually matters for the DraftKings integration: which
 * provider is asked, which one wins a contested fixture, and — above all — that
 * a DraftKings outage is invisible to the user because Stake.com fills in.
 */

const requested: { url: string; init: RequestInit }[] = [];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Route by URL: the ESPN aggregator, the DraftKings proxy, or the Make-hosted Stake feed. */
function stubRouter(handlers: {
  espn?: () => Response | Promise<Response>;
  draftkings?: () => Response | Promise<Response>;
  stake?: () => Response | Promise<Response>;
}) {
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requested.push({ url, init: init ?? {} });
    const handler = url.includes('draftkings-odds')
      ? handlers.draftkings
      : url.includes('/api/matches/odds')
        ? handlers.espn
        : handlers.stake;
    return Promise.resolve(handler ? handler() : json({ success: false, matches: [], error: 'unhandled' }));
  });
}

const espnCalls = () => requested.filter((r) => r.url.includes('/api/matches/odds'));
const dkCalls = () => requested.filter((r) => r.url.includes('draftkings-odds'));
const stakeCalls = () =>
  requested.filter((r) => !r.url.includes('draftkings-odds') && !r.url.includes('/api/matches/odds'));

const dkRow = (id: string, home: string, away: string) => ({
  id,
  dkEventId: id,
  homeTeam: home,
  awayTeam: away,
  league: 'NFL',
  homeOdds: 1.571,
  drawOdds: null,
  awayOdds: 2.45,
  deepLink: `https://sportsbook.draftkings.com/event/${id}`,
  american: { home: '-175', draw: null, away: '+145' },
  spread: { line: -3.5, homeOdds: 1.847, awayOdds: 1.98, homeAmerican: '-118', awayAmerican: '-102' },
  total: null,
  markets: ['moneyline', 'spread'],
});

const stakeRow = (id: string, home: string, away: string) => ({
  id,
  homeTeam: home,
  awayTeam: away,
  league: 'NFL',
  homeOdds: 1.6,
  drawOdds: null,
  awayOdds: 2.4,
});

/** Aggregator-shaped row — the ESPN client maps it before the merge sees it. */
const espnRow = (id: string, home: string, away: string) => ({
  event_id: id,
  competition_id: `${id}-comp`,
  sport: 'football',
  league: 'NFL',
  league_path: 'football/nfl',
  home_team: home,
  away_team: away,
  home_logo: null,
  away_logo: null,
  kickoff: '2026-10-20T17:00:00Z',
  venue: null,
  odds: {
    home: 1.5,
    draw: null,
    away: 2.6,
    over_under: 44.5,
    over_odds: 1.909,
    under_odds: 1.909,
    spread: -3.5,
    spread_home_odds: 1.909,
    spread_away_odds: 1.909,
    provider: 'ESPN BET',
    provider_id: '68',
  },
  is_premium: false,
});

const espnPayload = (matches: unknown[]) => ({
  success: true,
  bookmaker: 'ESPN BET',
  provider: 'espn',
  oddsType: 'prematch',
  leagues: ['football/nfl'],
  matches,
  warnings: [],
  fetchedAt: '2026-10-16T00:00:00Z',
});

async function loadService() {
  return await import('./matchOdds');
}

/**
 * Pin the flag OFF as the baseline. vitest loads the developer's `.env`, where
 * DRAFTKINGS_ODDS.md asks you to set VITE_ENABLE_DRAFTKINGS_ODDS=true to try the
 * feed; tests that assume the default would then fail for the wrong reason.
 * Tests exercising the DraftKings paths opt in explicitly.
 */
beforeEach(() => {
  requested.length = 0;
  vi.resetModules();
  vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'false');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('defaultOddsProviders', () => {
  it('leads with ESPN, adding DraftKings only when it is switched on', async () => {
    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'false');
    const off = await loadService();
    expect(off.defaultOddsProviders()).toEqual(['espn', 'stake']);

    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
    vi.resetModules();
    const on = await loadService();
    expect(on.defaultOddsProviders()).toEqual(['espn', 'draftkings', 'stake']);
  });
});

describe('single-provider fast path', () => {
  it('keeps the pre-DraftKings Stake request shape', async () => {
    stubRouter({ stake: () => json({ success: true, bookmaker: 'Stake.com', oddsType: 'prematch', matches: [] }) });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ providers: ['stake'], limit: 5, oddsType: 'prematch', sport: 'football' });

    expect(stakeCalls()).toHaveLength(1);
    expect(espnCalls()).toHaveLength(0);
    expect(dkCalls()).toHaveLength(0);
    // The Stake defaults are applied by the service, not by every caller.
    expect(stakeCalls()[0].url).toContain('bookmakerName=Stake.com');
    expect(stakeCalls()[0].url).toContain('bookmakerId=1');
    expect(stakeCalls()[0].url).toContain('limit=5');
    expect(res.success).toBe(true);
    expect(res.providersUsed).toBeUndefined();
  });

  it('queries only DraftKings when asked for it explicitly', async () => {
    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
    stubRouter({ draftkings: () => json({ success: true, bookmaker: 'DraftKings', matches: [dkRow('1', 'A', 'B')] }) });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ providers: ['draftkings'], sport: 'football' });

    expect(dkCalls()).toHaveLength(1);
    expect(stakeCalls()).toHaveLength(0);
    expect(dkCalls()[0].url).toContain('sport=football');
    expect(res.bookmaker).toBe('DraftKings');
    expect(res.matches).toHaveLength(1);
  });

  it('queries only ESPN when asked for it explicitly', async () => {
    stubRouter({ espn: () => json(espnPayload([espnRow('e1', 'A', 'B')])) });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ providers: ['espn'], sport: 'football' });

    expect(espnCalls()).toHaveLength(1);
    expect(dkCalls()).toHaveLength(0);
    expect(stakeCalls()).toHaveLength(0);
    expect(espnCalls()[0].url).toContain('/api/matches/odds');
    expect(espnCalls()[0].url).toContain('sports=football');
    expect(res.bookmaker).toBe('ESPN BET');
    expect(res.matches).toHaveLength(1);
    expect(res.providersUsed).toBeUndefined();
  });

  it('preserves the original Stake error strings', async () => {
    stubRouter({ stake: () => new Response('not json', { status: 200 }) });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ providers: ['stake'], limit: 7 });
    expect(res.success).toBe(false);
    expect(res.error).toBe('Invalid response');
  });
});

describe('merged providers', () => {
  it('lets DraftKings win a contested fixture and Stake fill the gaps', async () => {
    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
    stubRouter({
      draftkings: () =>
        json({
          success: true,
          bookmaker: 'DraftKings',
          oddsType: 'prematch',
          leagues: ['nfl'],
          warnings: ['nba: no fixtures survived normalization'],
          matches: [
            dkRow('dk-1', 'SEA Seahawks', 'NE Patriots'),
            dkRow('dk-2', 'BUF Bills', 'WAS Commanders'),
          ],
        }),
      // Same fixture as dk-1, spelled differently — must not be duplicated.
      stake: () =>
        json({
          success: true,
          bookmaker: 'Stake.com',
          oddsType: 'prematch',
          matches: [
            stakeRow('st-1', 'Seattle Seahawks', 'New England Patriots'),
            stakeRow('st-2', 'Dallas Cowboys', 'New York Giants'),
          ],
        }),
    });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ providers: ['draftkings', 'stake'], limit: 50, oddsType: 'prematch', sport: 'football' });

    expect(dkCalls()).toHaveLength(1);
    expect(stakeCalls()).toHaveLength(1);
    expect(espnCalls()).toHaveLength(0);
    expect(res.success).toBe(true);
    expect(res.matches.map((m) => m.id)).toEqual(['dk-1', 'dk-2', 'st-2']);
    // The contested row is DraftKings', so the spread detail survives.
    const contested = res.matches[0] as ReturnType<typeof dkRow>;
    expect(contested.spread.line).toBe(-3.5);
    expect(res.bookmaker).toBe('DraftKings + Stake.com');
    expect(res.providersUsed).toEqual(['draftkings', 'stake']);
    expect(res.warnings).toEqual(['nba: no fixtures survived normalization']);
    expect(res.error).toBeUndefined();
  });

  it('does not over-merge two genuinely different fixtures', async () => {
    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
    stubRouter({
      draftkings: () =>
        json({ success: true, bookmaker: 'DraftKings', matches: [dkRow('dk-1', 'Los Angeles Lakers', 'Boston Celtics')] }),
      // Same home side, different opponent — must survive as its own row.
      stake: () =>
        json({ success: true, bookmaker: 'Stake.com', matches: [stakeRow('st-1', 'LA Lakers', 'New York Knicks')] }),
    });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ providers: ['draftkings', 'stake'], limit: 50, sport: 'basketball' });

    expect(res.matches.map((m) => m.id)).toEqual(['dk-1', 'st-1']);
  });

  it('makes a total DraftKings outage invisible', async () => {
    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
    stubRouter({
      draftkings: () =>
        json(
          {
            success: false,
            matches: [],
            error: 'DraftKings refused the request (HTTP 451) — geo/bot protection or rate limiting',
            warnings: ['nfl: blocked'],
          },
          502,
        ),
      stake: () => json({ success: true, bookmaker: 'Stake.com', matches: [stakeRow('st-1', 'A', 'B')] }),
    });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ providers: ['draftkings', 'stake'], limit: 50, sport: 'football' });

    expect(res.success).toBe(true);
    expect(res.matches).toHaveLength(1);
    expect(res.bookmaker).toBe('Stake.com');
    expect(res.providersUsed).toEqual(['stake']);
    // The DraftKings failure is not surfaced as an error, because the user is
    // still looking at real prices. It stays in warnings for diagnosis.
    expect(res.error).toBeUndefined();
    expect(res.warnings).toContain('nfl: blocked');
  });

  it('reports both failures when nothing resolves', async () => {
    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
    stubRouter({
      draftkings: () => json({ success: false, matches: [], error: 'blocked' }, 502),
      stake: () => json({ success: false, matches: [], error: 'Request timed out' }),
    });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ providers: ['draftkings', 'stake'], limit: 50, sport: 'football' });

    expect(res.success).toBe(false);
    expect(res.matches).toEqual([]);
    expect(res.bookmaker).toBe('');
    expect(res.providersUsed).toEqual([]);
    expect(res.error).toMatch(/draftkings: blocked/);
    expect(res.error).toMatch(/stake: Request timed out/);
  });

  it('attributes a single contributing provider correctly', async () => {
    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
    stubRouter({
      draftkings: () => json({ success: true, bookmaker: 'DraftKings', matches: [dkRow('dk-1', 'A', 'B')] }),
      stake: () => json({ success: true, bookmaker: 'Stake.com', matches: [] }),
    });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ providers: ['draftkings', 'stake'], limit: 50, sport: 'hockey' });

    expect(res.bookmaker).toBe('DraftKings');
    expect(res.providersUsed).toEqual(['draftkings']);
  });

  it('de-duplicates concurrent identical merged requests', async () => {
    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
    stubRouter({
      draftkings: () => json({ success: true, bookmaker: 'DraftKings', matches: [dkRow('dk-1', 'A', 'B')] }),
      stake: () => json({ success: true, bookmaker: 'Stake.com', matches: [] }),
    });
    const { fetchOdds } = await loadService();

    const [a, b] = await Promise.all([
      fetchOdds({ providers: ['draftkings', 'stake'], limit: 50, sport: 'football' }),
      fetchOdds({ providers: ['draftkings', 'stake'], limit: 50, sport: 'football' }),
    ]);

    expect(dkCalls()).toHaveLength(1);
    expect(stakeCalls()).toHaveLength(1);
    expect(a).toBe(b);
  });

  it('ignores a repeated provider in the list', async () => {
    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
    stubRouter({
      draftkings: () => json({ success: true, bookmaker: 'DraftKings', matches: [] }),
      stake: () => json({ success: true, bookmaker: 'Stake.com', matches: [] }),
    });
    const { fetchOdds } = await loadService();

    await fetchOdds({ providers: ['draftkings', 'draftkings', 'stake'], limit: 9 });

    expect(dkCalls()).toHaveLength(1);
    expect(stakeCalls()).toHaveLength(1);
  });
});

describe('espn-first merging', () => {
  it('lets ESPN win a contested fixture and the other books fill the gaps', async () => {
    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
    stubRouter({
      espn: () => json(espnPayload([espnRow('espn-1', 'Seattle Seahawks', 'New England Patriots')])),
      draftkings: () =>
        json({
          success: true,
          bookmaker: 'DraftKings',
          oddsType: 'prematch',
          matches: [
            // Same fixture as espn-1, abbreviated — must not be duplicated.
            dkRow('dk-1', 'SEA Seahawks', 'NE Patriots'),
            dkRow('dk-2', 'BUF Bills', 'WAS Commanders'),
          ],
        }),
      stake: () =>
        json({
          success: true,
          bookmaker: 'Stake.com',
          oddsType: 'prematch',
          matches: [stakeRow('st-2', 'Dallas Cowboys', 'New York Giants')],
        }),
    });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ limit: 50, oddsType: 'prematch', sport: 'football' });

    expect(espnCalls()).toHaveLength(1);
    expect(dkCalls()).toHaveLength(1);
    expect(stakeCalls()).toHaveLength(1);
    expect(res.matches.map((m) => m.id)).toEqual(['espn-1', 'dk-2', 'st-2']);
    // The contested row is ESPN's, so its spread detail survives.
    const contested = res.matches[0] as unknown as { spread: { line: number } };
    expect(contested.spread.line).toBe(-3.5);
    expect(res.bookmaker).toBe('ESPN BET + DraftKings + Stake.com');
    expect(res.providersUsed).toEqual(['espn', 'draftkings', 'stake']);
    expect(res.error).toBeUndefined();
  });

  it('makes a total ESPN outage invisible', async () => {
    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
    stubRouter({
      espn: () => json({ success: false, matches: [], error: 'Odds aggregation failed' }, 500),
      draftkings: () =>
        json({ success: true, bookmaker: 'DraftKings', matches: [dkRow('dk-1', 'A', 'B')] }),
      stake: () => json({ success: true, bookmaker: 'Stake.com', matches: [] }),
    });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ limit: 50, sport: 'football' });

    expect(res.success).toBe(true);
    expect(res.matches.map((m) => m.id)).toEqual(['dk-1']);
    expect(res.bookmaker).toBe('DraftKings');
    expect(res.providersUsed).toEqual(['draftkings']);
    expect(res.error).toBeUndefined();
  });

  it('reports every feed when all three fail', async () => {
    vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
    stubRouter({
      espn: () => json({ success: false, matches: [], error: 'ESPN request timed out' }),
      draftkings: () => json({ success: false, matches: [], error: 'blocked' }, 502),
      stake: () => json({ success: false, matches: [], error: 'Request timed out' }),
    });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ limit: 50, sport: 'football' });

    expect(res.success).toBe(false);
    expect(res.error).toMatch(/espn: ESPN request timed out/);
    expect(res.error).toMatch(/draftkings: blocked/);
    expect(res.error).toMatch(/stake: Request timed out/);
  });

  it('attributes an ESPN-only slate correctly', async () => {
    stubRouter({
      espn: () => json(espnPayload([espnRow('espn-1', 'A', 'B')])),
      stake: () => json({ success: true, bookmaker: 'Stake.com', matches: [] }),
    });
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ limit: 50, sport: 'hockey' });

    expect(espnCalls()).toHaveLength(1);
    expect(dkCalls()).toHaveLength(0);
    expect(res.bookmaker).toBe('ESPN BET');
    expect(res.providersUsed).toEqual(['espn']);
  });
});

describe('teamPairKey', () => {
  it('matches the join semantics used on the fixture side', async () => {
    const { teamPairKey } = await loadService();
    const { matchJoinKey } = await import('@/app/hooks/useSportPageMatches');

    const pairs: Array<[string, string]> = [
      ['Manchester City', 'Liverpool'],
      ['manchester  city!', 'LIVERPOOL.'],
      ['SEA Seahawks', 'NE Patriots'],
      ['', ''],
    ];
    for (const [home, away] of pairs) {
      expect(teamPairKey(home, away)).toBe(matchJoinKey(home, away));
    }
  });
});
