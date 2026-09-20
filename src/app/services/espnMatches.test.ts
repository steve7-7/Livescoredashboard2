import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ESPN_MATCH_LEAGUES,
  clearEspnMatchesCache,
  espnEventToLiveMatch,
  fetchEspnMatches,
  type EspnMatchLeague,
} from './espnMatches';

const SOCCER: EspnMatchLeague = { slug: 'soccer/eng.1', sport: 'soccer', label: 'Premier League' };
const NBA: EspnMatchLeague = { slug: 'basketball/nba', sport: 'basketball', label: 'NBA' };

function competitor(homeAway: 'home' | 'away', score: string, name: string, extra = {}) {
  return {
    homeAway,
    score,
    team: { displayName: name, abbreviation: name.slice(0, 3).toUpperCase(), color: 'ff0000', logo: `https://example.com/${name}.png`, ...extra },
  };
}

function scoreboard(events: unknown[], leagueName = 'English Premier League') {
  return JSON.stringify({
    leagues: [{ name: leagueName, logos: [{ href: 'https://example.com/league.png' }] }],
    events,
  });
}

const liveEvent = {
  id: '401879276',
  date: '2026-09-20T13:00Z',
  name: 'Liverpool at AFC Bournemouth',
  competitions: [
    {
      status: { clock: 4020, displayClock: "67'", period: 2, type: { state: 'in', detail: "67'", shortDetail: "67'" } },
      competitors: [
        competitor('home', '0', 'AFC Bournemouth'),
        competitor('away', '1', 'Liverpool'),
      ],
    },
  ],
};

const scheduledEvent = {
  id: '401879300',
  date: '2026-09-21T19:00Z',
  name: 'Arsenal vs Chelsea',
  competitions: [
    {
      status: { clock: 0, displayClock: '0:00', period: 0, type: { state: 'pre', detail: 'Sun, Sep 21', shortDetail: '9/21' } },
      competitors: [competitor('home', '0', 'Arsenal'), competitor('away', '0', 'Chelsea')],
    },
  ],
};

const finalEvent = {
  id: '401879250',
  date: '2026-09-19T13:00Z',
  name: 'Everton vs Newcastle',
  competitions: [
    {
      status: { clock: 5400, displayClock: "90'+5'", period: 2, type: { state: 'post', detail: 'Full Time', shortDetail: 'FT' } },
      competitors: [competitor('home', '2', 'Everton'), competitor('away', '2', 'Newcastle')],
    },
  ],
};

function stubFetch(handler: (url: string) => { body: string; status?: number }) {
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const { body, status = 200 } = handler(String(input));
    return Promise.resolve(
      new Response(body, { status, headers: { 'Content-Type': 'application/json' } }),
    );
  });
}

beforeEach(() => {
  clearEspnMatchesCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearEspnMatchesCache();
});

describe('espnEventToLiveMatch', () => {
  it('normalizes a live soccer event with clock, minute and ESPN ids', () => {
    const m = espnEventToLiveMatch(liveEvent, SOCCER, 'English Premier League', 'https://example.com/epl.png');
    expect(m).not.toBeNull();
    expect(m).toMatchObject({
      id: 401879276,
      sport: 'soccer',
      league: 'English Premier League',
      homeTeam: 'AFC Bournemouth',
      awayTeam: 'Liverpool',
      homeScore: 0,
      awayScore: 1,
      time: "67'",
      minute: "67'",
      status: 'live',
      kickoffAt: '2026-09-20T13:00Z',
      homeAbbr: 'AFC',
      homeColor: '#ff0000',
      homeLogo: 'https://example.com/AFC Bournemouth.png',
      leagueLogo: 'https://example.com/epl.png',
      espnEventId: '401879276',
      espnLeagueSlug: 'soccer/eng.1',
    });
  });

  it('labels scheduled fixtures with the kickoff time and no minute', () => {
    const m = espnEventToLiveMatch(scheduledEvent, SOCCER);
    expect(m?.status).toBe('scheduled');
    expect(m?.minute).toBeUndefined();
    // Kickoff time rendering is locale-based; it must be non-empty either way.
    expect(m?.time).not.toBe('');
  });

  it('labels finals FT with no elapsed minute', () => {
    const m = espnEventToLiveMatch(finalEvent, SOCCER);
    expect(m).toMatchObject({ status: 'final', time: 'FT', homeScore: 2, awayScore: 2 });
    expect(m?.minute).toBeUndefined();
  });

  it('detects halftime from the status detail', () => {
    const ht = structuredClone(liveEvent);
    ht.competitions[0].status.type.detail = 'Half Time';
    ht.competitions[0].status.type.shortDetail = 'HT';
    const m = espnEventToLiveMatch(ht, SOCCER);
    expect(m).toMatchObject({ status: 'halftime', time: 'HT' });
    expect(m?.minute).toBeUndefined();
  });

  it('composes NBA/NFL clocks as Q{period} {clock}', () => {
    const nba = {
      id: '401809999',
      date: '2026-09-20T23:00Z',
      competitions: [
        {
          status: { displayClock: '8:42', period: 3, type: { state: 'in', detail: '3rd Quarter', shortDetail: 'Q3 8:42' } },
          competitors: [competitor('home', '98', 'Lakers'), competitor('away', '102', 'Celtics')],
        },
      ],
    };
    const m = espnEventToLiveMatch(nba, NBA);
    expect(m).toMatchObject({ sport: 'basketball', status: 'live', time: 'Q3 8:42' });
    expect(m?.minute).toBeUndefined();
  });

  it('returns null for events without usable competition data', () => {
    expect(espnEventToLiveMatch(null, SOCCER)).toBeNull();
    expect(espnEventToLiveMatch({ id: '1' }, SOCCER)).toBeNull();
    expect(espnEventToLiveMatch({ id: '1', competitions: [] }, SOCCER)).toBeNull();
    expect(espnEventToLiveMatch({ competitions: [{}] }, SOCCER)).toBeNull();
  });

  it('falls back to league label, default color and computed abbr', () => {
    const bare = {
      id: '7',
      date: '2026-09-20T13:00Z',
      competitions: [
        {
          status: { type: { state: 'pre' } },
          competitors: [
            { homeAway: 'home', team: { displayName: 'Some Team' } },
            { homeAway: 'away', team: { displayName: 'Other Team' } },
          ],
        },
      ],
    };
    const m = espnEventToLiveMatch(bare, SOCCER);
    expect(m).toMatchObject({
      league: 'Premier League',
      homeAbbr: 'SOM',
      homeColor: '#64748B',
      homeScore: 0,
    });
  });
});

describe('fetchEspnMatches', () => {
  it('fans out across leagues and sorts live first, finals last', async () => {
    stubFetch((url) => {
      if (url.includes('soccer/eng.1/scoreboard')) {
        return { body: scoreboard([scheduledEvent, finalEvent, liveEvent]) };
      }
      return { body: scoreboard([]) };
    });

    const { matches, leaguesServed } = await fetchEspnMatches();
    expect(leaguesServed).toBe(1);
    expect(matches.map((m) => m.status)).toEqual(['live', 'scheduled', 'final']);
    expect(matches[0]?.homeTeam).toBe('AFC Bournemouth');
  });

  it('dedupes the same event served by two league feeds', async () => {
    stubFetch(() => ({ body: scoreboard([liveEvent]) }));
    const { matches } = await fetchEspnMatches({ leagues: [SOCCER, SOCCER] });
    expect(matches).toHaveLength(1);
  });

  it('resolves empty — never throws — when ESPN is unreachable', async () => {
    stubFetch(() => ({ body: '{"error":"nope"}', status: 500 }));
    const res = await fetchEspnMatches();
    expect(res).toEqual({ matches: [], leaguesServed: 0 });
  });

  it('resolves empty on garbage bodies without throwing', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('<html>nope</html>', { status: 200 })));
    const res = await fetchEspnMatches();
    expect(res.matches).toEqual([]);
  });

  it('serves repeat calls from cache without refetching', async () => {
    let calls = 0;
    stubFetch(() => {
      calls += 1;
      return { body: scoreboard([liveEvent]) };
    });
    await fetchEspnMatches({ leagues: [SOCCER] });
    await fetchEspnMatches({ leagues: [SOCCER] });
    expect(calls).toBe(1);
  });

  it('covers every app sport except tennis', () => {
    const sports = new Set(ESPN_MATCH_LEAGUES.map((l) => l.sport));
    expect(sports).toEqual(new Set(['soccer', 'basketball', 'football', 'baseball']));
    expect(ESPN_MATCH_LEAGUES.length).toBeGreaterThan(10);
  });
});
