import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The odds facade.
 *
 * ESPN BET is the only source, so these cover what still matters: the request
 * the service makes, the error passthrough, in-flight de-duplication and the
 * fixture-join key shared with the sport pages.
 */

const requested: { url: string; init: RequestInit }[] = [];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function stubFetch(handler: () => Response | Promise<Response>) {
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    requested.push({ url: String(input), init: init ?? {} });
    return Promise.resolve(handler());
  });
}

/** Aggregator-shaped row. */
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

beforeEach(() => {
  requested.length = 0;
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchOdds', () => {
  it('queries the same-origin ESPN aggregator with the caller options', async () => {
    stubFetch(() => json(espnPayload([espnRow('e1', 'A', 'B')])));
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ sport: 'football', limit: 20, oddsType: 'prematch' });

    expect(requested).toHaveLength(1);
    expect(requested[0].url).toContain('/api/matches/odds');
    expect(requested[0].url).toContain('sports=football');
    expect(requested[0].url).toContain('limit=20');
    expect(res.success).toBe(true);
    expect(res.bookmaker).toBe('ESPN BET');
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0].homeOdds).toBe(1.5);
  });

  it('passes league and backfill options through', async () => {
    stubFetch(() => json(espnPayload([])));
    const { fetchOdds } = await loadService();

    await fetchOdds({ leagues: ['nfl', 'basketball/nba'], perLeague: 6, days: 3 });

    expect(requested[0].url).toContain('leagues=nfl%2Cbasketball%2Fnba');
    expect(requested[0].url).toContain('perLeague=6');
    expect(requested[0].url).toContain('days=3');
  });

  it('surfaces the aggregator error instead of throwing', async () => {
    stubFetch(() => json({ success: false, matches: [], error: 'Odds aggregation failed' }, 500));
    const { fetchOdds } = await loadService();

    const res = await fetchOdds({ sport: 'football' });

    expect(res.success).toBe(false);
    expect(res.matches).toEqual([]);
    expect(res.error).toMatch(/Odds aggregation failed/);
  });

  it('de-duplicates concurrent identical requests', async () => {
    stubFetch(() => json(espnPayload([espnRow('e1', 'A', 'B')])));
    const { fetchOdds } = await loadService();

    const [a, b] = await Promise.all([
      fetchOdds({ sport: 'football', limit: 50 }),
      fetchOdds({ sport: 'football', limit: 50 }),
    ]);

    expect(requested).toHaveLength(1);
    expect(a).toBe(b);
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
