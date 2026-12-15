import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toDetailMatch } from './matchNavigation';
import {
  ESPN_MATCH_LEAGUES,
  clearEspnMatchesCache,
  espnEventToLiveMatch,
  espnEventToLiveMatches,
  espnEventToUpcomingMatch,
  espnEventToUpcomingMatches,
  fetchEspnMatches,
  fetchEspnSlateWindow,
  fetchEspnUpcomingMatches,
  type EspnMatchLeague,
} from './espnMatches';

const SOCCER: EspnMatchLeague = { slug: 'soccer/eng.1', sport: 'soccer', label: 'Premier League' };
const NBA: EspnMatchLeague = { slug: 'basketball/nba', sport: 'basketball', label: 'NBA' };
const NHL: EspnMatchLeague = { slug: 'hockey/nhl', sport: 'hockey', label: 'NHL' };
const ATP: EspnMatchLeague = { slug: 'tennis/atp', sport: 'tennis', label: 'ATP' };

/** Fixture dates stay relative so the horizon guards can't age them out. */
const isoFromNow = (ms: number) => new Date(Date.now() + ms).toISOString();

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
  date: isoFromNow(-3_600_000),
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
  date: isoFromNow(86_400_000),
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
  date: isoFromNow(-86_400_000),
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

/** Local-time YYYYMMDD, matching how the service stamps a day. */
function dayStamp(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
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
      kickoffAt: liveEvent.date,
      homeAbbr: 'AFC',
      homeColor: '#ff0000',
      homeLogo: 'https://example.com/AFC Bournemouth.png',
      leagueLogo: 'https://example.com/epl.png',
      espnEventId: '401879276',
      espnLeagueSlug: 'soccer/eng.1',
    });
  });

  it('preserves published live venue and broadcast through match-detail navigation', () => {
    const event = { ...liveEvent, competitions: [{ ...liveEvent.competitions[0],
      venue: { fullName: 'Vitality Stadium' },
      broadcasts: [{ names: ['Sky Sports', 'ESPN+'] }],
    }] };
    const match = espnEventToLiveMatch(event, SOCCER)!;
    expect(match.venue).toBe('Vitality Stadium');
    expect(match.broadcast).toBe('Sky Sports, ESPN+');
    expect(toDetailMatch(match)).toMatchObject({ venue: 'Vitality Stadium', broadcast: 'Sky Sports, ESPN+' });
  });

  it('maps basketball quarter linescores onto both sides', () => {
    const event = {
      id: '401879501',
      date: isoFromNow(-3_600_000),
      name: 'Boston Celtics at Sacramento Kings',
      competitions: [
        {
          status: { displayClock: '3:12', period: 4, type: { state: 'in', detail: 'Q4 3:12', shortDetail: 'Q4 3:12' } },
          competitors: [
            { ...competitor('home', '98', 'Sacramento Kings'), linescores: [
              { value: 24 }, { value: 30 }, { value: 22 }, { value: 22 },
            ] },
            { ...competitor('away', '101', 'Boston Celtics'), linescores: [
              { value: 28 }, { value: 25 }, { value: 26 }, { value: 22 },
            ] },
          ],
        },
      ],
    };

    const m = espnEventToLiveMatch(event, NBA, 'NBA')!;
    expect(m.homePeriods).toEqual([24, 30, 22, 22]);
    expect(m.awayPeriods).toEqual([28, 25, 26, 22]);
  });

  it('stops the linescore at the first unplayed period instead of shifting it', () => {
    const event = {
      id: '401879502',
      date: isoFromNow(-3_600_000),
      name: 'Miami Heat at Orlando Magic',
      competitions: [
        {
          status: { displayClock: '0:00', period: 3, type: { state: 'in', detail: 'End of Q3', shortDetail: 'End of Q3' } },
          competitors: [
            // ESPN emits entries for periods after the current one with a null
            // value; those must not pull later scores into earlier quarters.
            { ...competitor('home', '74', 'Orlando Magic'), linescores: [
              { value: 22 }, { value: 26 }, { value: 26 }, { value: null },
            ] },
            { ...competitor('away', '79', 'Miami Heat'), linescores: [
              { value: 25 }, { value: 28 }, { value: 26 }, { value: null },
            ] },
          ],
        },
      ],
    };

    const m = espnEventToLiveMatch(event, NBA, 'NBA')!;
    expect(m.homePeriods).toEqual([22, 26, 26]);
    expect(m.awayPeriods).toEqual([25, 28, 26]);
  });

  it('never attaches linescores to non-basketball rows', () => {
    // Baseball ships an innings equivalent in the same field; the row must
    // stay free of it so nothing else renders periods it cannot label.
    const event = { ...liveEvent, competitions: [{ ...liveEvent.competitions[0],
      competitors: [
        { ...competitor('home', '3', 'Atlanta Braves'), linescores: [{ value: 1 }, { value: 2 }] },
        { ...competitor('away', '1', 'New York Mets'), linescores: [{ value: 0 }, { value: 1 }] },
      ],
    }] };
    const m = espnEventToLiveMatch(event, SOCCER)!;
    expect(m.homePeriods).toBeUndefined();
    expect(m.awayPeriods).toBeUndefined();
  });

  it('carries the last-five run onto basketball rows', () => {
    const event = {
      id: '401879601',
      date: isoFromNow(-3_600_000),
      name: 'New York Knicks at Boston Celtics',
      competitions: [
        {
          status: {
            displayClock: '0:00',
            period: 4,
            type: { state: 'post', detail: 'Final', shortDetail: 'Final' },
          },
          competitors: [
            { ...competitor('home', '112', 'Boston Celtics'), form: 'WWLWW' },
            { ...competitor('away', '104', 'New York Knicks'), form: 'lwllw' },
          ],
        },
      ],
    };

    const m = espnEventToLiveMatch(event, NBA, 'NBA')!;
    // Normalized to uppercase, newest result last.
    expect(m.homeForm).toBe('WWLWW');
    expect(m.awayForm).toBe('LWLLW');
  });

  it('ignores a form field that is not a W/L run, and never attaches it outside basketball', () => {
    const odd = {
      id: '401879602',
      date: isoFromNow(-3_600_000),
      name: 'Utah Jazz at Denver Nuggets',
      competitions: [
        {
          status: {
            displayClock: '0:00',
            period: 4,
            type: { state: 'post', detail: 'Final', shortDetail: 'Final' },
          },
          competitors: [
            { ...competitor('home', '120', 'Denver Nuggets'), form: 'W' },
            { ...competitor('away', '99', 'Utah Jazz'), form: '3-1' },
          ],
        },
      ],
    };
    const m = espnEventToLiveMatch(odd, NBA, 'NBA')!;
    expect(m.homeForm).toBeUndefined();
    expect(m.awayForm).toBeUndefined();

    // Soccer competitors carry "form" too — the match rows must not grow a
    // W/L strip for them.
    const soccerEvent = {
      ...liveEvent,
      competitions: [
        {
          ...liveEvent.competitions[0],
          competitors: [
            { ...competitor('home', '0', 'AFC Bournemouth'), form: 'WLDWW' },
            { ...competitor('away', '1', 'Liverpool'), form: 'WWWWW' },
          ],
        },
      ],
    };
    const soccer = espnEventToLiveMatch(soccerEvent, SOCCER)!;
    expect(soccer.homeForm).toBeUndefined();
    expect(soccer.awayForm).toBeUndefined();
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

  it('composes NHL clocks as P{period} {clock}', () => {
    const nhl = {
      id: '401810111',
      date: isoFromNow(-1_800_000),
      competitions: [
        {
          status: { displayClock: '10:00', period: 2, type: { state: 'in', detail: '2nd Period', shortDetail: '2nd 10:00' } },
          competitors: [competitor('home', '2', 'Bruins'), competitor('away', '1', 'Rangers')],
        },
      ],
    };
    const m = espnEventToLiveMatch(nhl, NHL);
    expect(m).toMatchObject({ sport: 'hockey', league: 'NHL', status: 'live', time: 'P2 10:00' });
    expect(m?.minute).toBeUndefined();
  });

  it('falls back to shortDetail when the NHL clock parts are missing', () => {
    const nhl = {
      id: '401810112',
      date: isoFromNow(-1_800_000),
      competitions: [
        {
          status: { type: { state: 'in', detail: '1st Period', shortDetail: '1st 12:34' } },
          competitors: [competitor('home', '0', 'Bruins'), competitor('away', '0', 'Rangers')],
        },
      ],
    };
    const m = espnEventToLiveMatch(nhl, NHL);
    expect(m?.time).toBe('1st 12:34');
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
      if (url.includes('soccer/eng.1')) {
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

  it('serves a persisted board after a reload instead of re-running the fan-out', async () => {
    const row = espnEventToLiveMatch(liveEvent, SOCCER, 'English Premier League')!;
    // A reload empties the memory cache but keeps localStorage.
    localStorage.setItem('scorehub.espn.board.v1', JSON.stringify({
      key: `current:${SOCCER.slug}`,
      ts: Date.now(),
      rows: [row],
      leaguesServed: 1,
    }));
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const res = await fetchEspnMatches({ leagues: [SOCCER] });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.matches).toHaveLength(1);
  });

  it('covers every app sport, tennis included', () => {
    const sports = new Set(ESPN_MATCH_LEAGUES.map((l) => l.sport));
    expect(sports).toEqual(
      new Set([
        'soccer',
        'basketball',
        'football',
        'baseball',
        'hockey',
        'tennis',
        'golf',
        'mma',
        'motorsport',
      ]),
    );
    // Bump when the slate grows; the slug check below catches accidental
    // duplicate entries, which is the failure this guard actually cares about.
    expect(ESPN_MATCH_LEAGUES.length).toBe(197);
    expect(new Set(ESPN_MATCH_LEAGUES.map((l) => l.slug)).size).toBe(ESPN_MATCH_LEAGUES.length);
  });

  it('includes the expanded league set', () => {
    const slugs = new Set(ESPN_MATCH_LEAGUES.map((l) => l.slug));
    for (const slug of [
      'soccer/sco.1',
      'soccer/bel.1',
      'soccer/tur.1',
      'soccer/arg.1',
      'soccer/jpn.1',
      'soccer/aus.1',
      'soccer/rsa.1',
      'soccer/uefa.europa.conf',
      'basketball/wnba',
      'soccer/eng.2',
      'soccer/ksa.1',
      'soccer/aut.1',
      'soccer/den.1',
      'soccer/gre.1',
      'soccer/col.1',
      'soccer/nor.1',
      'soccer/fin.2',
      'hockey/nhl',
      'hockey/mens-college-hockey',
      'hockey/womens-college-hockey',
      'soccer/eng.3',
      'soccer/eng.4',
      'soccer/esp.2',
      'soccer/ger.2',
      'soccer/ita.2',
      'soccer/fra.2',
      'soccer/chi.1',
      'soccer/ecu.1',
      'soccer/uru.1',
      'soccer/per.1',
      'soccer/par.1',
      'soccer/ven.1',
      'soccer/chn.1',
      'soccer/eng.w.1',
      'soccer/conmebol.libertadores',
      'soccer/conmebol.sudamericana',
      'football/college-football',
      'basketball/mens-college-basketball',
      'tennis/atp',
      'tennis/wta',
      // Cups
      'soccer/eng.fa',
      'soccer/eng.league_cup',
      'soccer/eng.charity',
      'soccer/esp.copa_del_rey',
      'soccer/esp.super_cup',
      'soccer/ger.dfb_pokal',
      'soccer/ita.coppa_italia',
      'soccer/fra.coupe_de_france',
      'soccer/por.taca.portugal',
      'soccer/ned.cup',
      'soccer/bra.copa_do_brazil',
      'soccer/arg.copa',
      'soccer/usa.open',
      'soccer/ksa.kings.cup',
      'soccer/mex.supercopa',
      'soccer/ger.super_cup',
      'soccer/ita.super_cup',
      'soccer/fra.super_cup',
      // Lower tiers & growth leagues
      'soccer/bra.2',
      'soccer/ned.2',
      'soccer/eng.5',
      'soccer/bol.1',
      'soccer/irl.1',
      'soccer/cyp.1',
      'soccer/rus.1',
      'soccer/ind.1',
      'soccer/tha.1',
      'soccer/mys.1',
      'soccer/sgp.1',
      'soccer/usa.nwsl',
      'soccer/mex.2',
      'soccer/usa.usl.1',
      // Continental & international
      'soccer/afc.champions',
      'soccer/afc.cup',
      'soccer/concacaf.champions',
      'soccer/caf.champions',
      'soccer/caf.confed',
      'soccer/concacaf.leagues.cup',
      'soccer/fifa.world',
      'soccer/fifa.wwc',
      'soccer/fifa.cwc',
      'soccer/fifa.worldq',
      'soccer/fifa.friendly',
      'soccer/club.friendly',
      'soccer/uefa.nations',
      'soccer/uefa.super_cup',
      'soccer/uefa.wchampions',
      'soccer/uefa.euro',
      'soccer/conmebol.america',
      'soccer/concacaf.gold',
      'soccer/caf.nations',
      'soccer/afc.asian.cup',
      // Qualifying rounds, youth/Olympic and confederation WCQ boards
      'soccer/uefa.champions_qual',
      'soccer/uefa.europa_qual',
      'soccer/uefa.europa.conf_qual',
      'soccer/fifa.worldq.uefa',
      'soccer/fifa.worldq.caf',
      'soccer/fifa.world.u20',
      'soccer/fifa.olympics',
      'soccer/fifa.intercontinental_cup',
      // Women's leagues, cups & international boards
      'soccer/esp.w.1',
      'soccer/fra.w.1',
      'soccer/ned.w.1',
      'soccer/eng.w.fa',
      'soccer/usa.w.usl.1',
      'soccer/aus.w.1',
      'soccer/uefa.w.nations',
      'soccer/conmebol.america.femenina',
      // Lower tiers, cups & growth markets added with the 74-league expansion
      'soccer/swe.1',
      'soccer/nga.1',
      'soccer/gha.1',
      'soccer/sco.2',
      'soccer/sco.tennents',
      'soccer/eng.trophy',
      'soccer/conmebol.recopa',
      'soccer/caf.nations_qual',
      'soccer/usa.ncaa.m.1',
      'soccer/nonfifa',
    ]) {
      expect(slugs.has(slug)).toBe(true);
    }
  });

  it('drops far-future scheduled matches from the live feed', async () => {
    // Off-season/list-calendar slates answer with fixtures weeks away.
    const farFuture = {
      ...scheduledEvent,
      id: '999000111',
      date: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    };
    stubFetch((url) => {
      if (url.includes('soccer/eng.1')) {
        return { body: scoreboard([farFuture, liveEvent, finalEvent]) };
      }
      return { body: scoreboard([]) };
    });

    const { matches } = await fetchEspnMatches();
    expect(matches.map((m) => m.status)).toEqual(['live', 'final']);
  });

  it('keeps far-future scheduled matches when the horizon is raised', async () => {
    const farFuture = {
      ...scheduledEvent,
      id: '999000111',
      date: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    };
    stubFetch(() => ({ body: scoreboard([farFuture]) }));

    const { matches } = await fetchEspnMatches({
      leagues: [SOCCER],
      scheduledHorizonDays: 365,
    });
    expect(matches.map((m) => m.status)).toEqual(['scheduled']);
  });

  it('drops stale pinned finals but keeps kickoff-less ones', async () => {
    // Abandoned-coverage slates pin last season's final with no newer events.
    const staleFinal = {
      ...finalEvent,
      id: '999000222',
      date: new Date(Date.now() - 30 * 86_400_000).toISOString(),
    };
    const datelessFinal = structuredClone(finalEvent) as Record<string, unknown>;
    delete datelessFinal.date;
    datelessFinal.id = '999000333';
    stubFetch((url) => {
      if (url.includes('soccer/eng.1')) {
        return { body: scoreboard([staleFinal, finalEvent, datelessFinal, liveEvent]) };
      }
      return { body: scoreboard([]) };
    });

    const { matches } = await fetchEspnMatches();
    expect(matches.map((m) => m.status)).toEqual(['live', 'final', 'final']);
    expect(matches.map((m) => m.espnEventId).sort()).toEqual(['401879250', '401879276', '999000333']);
  });

  it('keeps stale finals when the finals horizon is raised', async () => {
    const staleFinal = {
      ...finalEvent,
      id: '999000222',
      date: new Date(Date.now() - 30 * 86_400_000).toISOString(),
    };
    stubFetch(() => ({ body: scoreboard([staleFinal]) }));

    const { matches } = await fetchEspnMatches({
      leagues: [SOCCER],
      finalsHorizonDays: 365,
    });
    expect(matches.map((m) => m.status)).toEqual(['final']);
  });
});

describe('espnEventToUpcomingMatch', () => {
  const venueEvent = {
    ...scheduledEvent,
    competitions: [
      {
        ...scheduledEvent.competitions[0],
        venue: { fullName: 'Emirates Stadium' },
        broadcasts: [{ names: ['ESPN+'] }],
      },
    ],
  };

  it('normalizes a scheduled event with labels, venue and ESPN ids', () => {
    const f = espnEventToUpcomingMatch(venueEvent, SOCCER, 'English Premier League', 'https://example.com/epl.png');
    expect(f).not.toBeNull();
    expect(f).toMatchObject({
      id: 401879300,
      sport: 'soccer',
      league: 'English Premier League',
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      homeAbbr: 'ARS',
      awayAbbr: 'CHE',
      venue: 'Emirates Stadium',
      broadcast: 'ESPN+',
      leagueLogo: 'https://example.com/epl.png',
      espnEventId: '401879300',
      espnLeagueSlug: 'soccer/eng.1',
    });
    // Display labels mirror the edge path's formatting ("Mar 8", "1:00 PM").
    expect(f?.date).toMatch(/^[A-Z][a-z]{2} \d{1,2}$/);
    expect(f?.time).toMatch(/^\d{1,2}:\d{2} (AM|PM)$/);
    expect(f?.scheduledTime).toBe(`${f?.date} at ${f?.time}`);
  });

  it('returns null for started/finished events and dateless fixtures', () => {
    expect(espnEventToUpcomingMatch(liveEvent, SOCCER)).toBeNull();
    expect(espnEventToUpcomingMatch(finalEvent, SOCCER)).toBeNull();
    expect(espnEventToUpcomingMatch(null, SOCCER)).toBeNull();
    const dateless = structuredClone(scheduledEvent) as Record<string, unknown>;
    delete dateless.date;
    expect(espnEventToUpcomingMatch(dateless, SOCCER)).toBeNull();
  });
});

describe('tennis tournament-shaped events', () => {
  /** ATP/WTA shape: competitors are `athlete`s, score = sets won. */
  function athleteCompetitor(
    homeAway: 'home' | 'away',
    sets: string,
    fullName: string,
    flag: string,
    winner = false,
  ) {
    const parts = fullName.split(' ');
    return {
      homeAway,
      winner,
      score: sets,
      athlete: {
        displayName: fullName,
        shortName: `${parts[0][0]}. ${parts.slice(1).join(' ')}`,
        fullName,
        flag: { href: `https://a.espn.com/countries/${flag}.png` },
      },
    };
  }

  // A whole tournament as one event: no top-level competitions, the day's
  // matches under groupings[0].competitions[], and the event date is the
  // tournament's FIRST day — four days before the live match.
  const tournamentEvent = {
    id: '811-2026',
    date: isoFromNow(-4 * 86_400_000),
    name: 'Korea Open',
    groupings: [
      {
        competitions: [
          {
            id: '186127',
            date: isoFromNow(-30 * 60_000),
            status: {
              period: 2,
              displayClock: '',
              type: { state: 'in', detail: 'In Progress', shortDetail: 'In Progress' },
            },
            competitors: [
              athleteCompetitor('home', '1', 'Gaeul Jang', 'kor', true),
              athleteCompetitor('away', '0', 'Mirra Andreeva', 'fra'),
            ],
          },
          {
            id: '186128',
            date: isoFromNow(3 * 3_600_000),
            status: {
              period: 0,
              displayClock: '0:00',
              type: { state: 'pre', detail: 'Scheduled', shortDetail: 'Scheduled' },
            },
            competitors: [
              athleteCompetitor('home', '0', 'Qinwen Zheng', 'chn'),
              athleteCompetitor('away', '0', 'Coco Gauff', 'usa'),
            ],
          },
        ],
      },
    ],
  };

  it('flattens each match into its own live row with athlete names and flags', () => {
    const rows = espnEventToLiveMatches(
      tournamentEvent,
      ATP,
      'ATP',
      'https://example.com/atp.png',
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      sport: 'tennis',
      league: 'ATP',
      homeTeam: 'Gaeul Jang',
      awayTeam: 'Mirra Andreeva',
      homeScore: 1,
      awayScore: 0,
      homeAbbr: 'JAN',
      status: 'live',
      // Tennis has no clock — the current set stands in.
      time: 'Set 2',
      // No per-match ESPN event id: the tournament id would mix fixtures in
      // the MatchCentre summary, so the panel skips itself for these rows.
      espnEventId: undefined,
      espnLeagueSlug: 'tennis/atp',
    });
    expect(rows[0].homeLogo).toBe('https://a.espn.com/countries/kor.png');
    expect(rows[0].awayLogo).toBe('https://a.espn.com/countries/fra.png');
    expect(Number.isInteger(rows[0].id)).toBe(true);
    expect(rows[1].id).not.toBe(rows[0].id);
    // Scheduled rows carry the kickoff clock, not the tournament date.
    expect(rows[1].status).toBe('scheduled');
    expect(rows[1].time).toMatch(/^\d{1,2}:\d{2} (AM|PM)$/);
  });

  it('keeps the single-row wrapper pointed at the first match', () => {
    const row = espnEventToLiveMatch(tournamentEvent, ATP, 'ATP');
    expect(row?.homeTeam).toBe('Gaeul Jang');
    expect(row?.espnEventId).toBeUndefined();
  });

  it('upcoming sees only the unstarted match and its own kickoff date', () => {
    const fixtures = espnEventToUpcomingMatches(tournamentEvent, ATP, 'ATP');
    expect(fixtures).toHaveLength(1);
    expect(fixtures[0]).toMatchObject({
      homeTeam: 'Qinwen Zheng',
      awayTeam: 'Coco Gauff',
      venue: undefined,
      espnEventId: undefined,
      espnLeagueSlug: 'tennis/atp',
    });
    expect(fixtures[0].time).toMatch(/^\d{1,2}:\d{2} (AM|PM)$/);
    // Grouping-less or competitor-less tournaments stay safely empty.
    expect(espnEventToUpcomingMatches({ id: 'x' }, ATP)).toEqual([]);
  });

  it('live and upcoming fetches keep sibling matches of one tournament separate', async () => {
    stubFetch(() => ({ body: scoreboard([tournamentEvent], 'ATP') }));
    const live = await fetchEspnMatches({ leagues: [ATP] });
    expect(live.matches).toHaveLength(2);

    stubFetch(() => ({ body: scoreboard([tournamentEvent], 'ATP') }));
    clearEspnMatchesCache();
    const up = await fetchEspnUpcomingMatches({ leagues: [ATP], daysAhead: 1 });
    expect(up.fixtures).toHaveLength(1);
    expect(up.fixtures[0].homeTeam).toBe('Qinwen Zheng');
  });
});

describe('individual boards with flat competitions (golf, mma, f1)', () => {
  const MMA: EspnMatchLeague = { slug: 'mma/ufc', sport: 'mma', label: 'UFC' };
  const F1: EspnMatchLeague = { slug: 'racing/f1', sport: 'motorsport', label: 'Formula 1' };
  const PGA: EspnMatchLeague = { slug: 'golf/pga', sport: 'golf', label: 'PGA Tour' };

  const fighter = (name: string, last: string, flag: string, winner?: boolean) => ({
    type: 'athlete',
    winner,
    athlete: {
      fullName: name,
      displayName: name,
      shortName: `${last[0]}. ${name.slice(name.indexOf(' ') + 1)}`,
      flag: { href: `https://a.espn.com/countries/${flag}.png` },
    },
    records: [{ summary: '27-7-0' }],
  });

  // A whole fight card is ONE event whose competitions[] are the bouts —
  // unlike tennis these sit directly on the event, and unlike team sports
  // they are decided by a winner flag, not a score.
  const cardEvent = {
    id: '600060963',
    date: isoFromNow(-3 * 3_600_000),
    name: 'UFC 331: Jones vs Aspinall',
    competitions: [
      {
        id: '401905382',
        date: isoFromNow(-2 * 3_600_000),
        type: { abbreviation: 'Heavyweight Championship' },
        status: {
          clock: 0,
          displayClock: '0:00',
          period: 5,
          type: { state: 'post', detail: 'Jones wins by KO, Round 5', shortDetail: 'Fight finished' },
        },
        competitors: [
          fighter('Jon Jones', 'Jones', 'usa', true),
          fighter('Tom Aspinall', 'Aspinall', 'gbr', false),
        ],
      },
      {
        id: '401905383',
        date: isoFromNow(-30 * 60_000),
        type: { abbreviation: 'Featherweight Bout' },
        status: {
          clock: 117,
          displayClock: '1:57',
          period: 2,
          type: { state: 'in', detail: 'Round 2', shortDetail: 'Round 2 1:57' },
        },
        competitors: [
          fighter('Max Holloway', 'Holloway', 'nzl'),
          fighter('Ilia Topuria', 'Topuria', 'esp'),
        ],
      },
    ],
  };

  it('flattens every bout into its own row, scoring fights by the winner flag', () => {
    const rows = espnEventToLiveMatches(cardEvent, MMA, 'UFC');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      sport: 'mma',
      league: 'UFC',
      homeTeam: 'Jon Jones',
      awayTeam: 'Tom Aspinall',
      homeScore: 1,
      awayScore: 0,
      status: 'final',
      time: 'FT',
      homeAbbr: 'JON',
      // The card is the event: unlike tennis rows these keep the parent id
      // so MatchCentre can pull the whole-card summary.
      espnEventId: '600060963',
      espnLeagueSlug: 'mma/ufc',
    });
    expect(rows[0].homeLogo).toBe('https://a.espn.com/countries/usa.png');
    expect(rows[1]).toMatchObject({ status: 'live', homeScore: 0, awayScore: 0 });
    // Round clock instead of a minute counter.
    expect(rows[1].time).toBe('R2 1:57');
    expect(rows[1].id).not.toBe(rows[0].id);
  });

  it('live fetch keeps both bouts of one card (shared event id dedupes per row)', async () => {
    stubFetch(() => ({ body: scoreboard([cardEvent], 'UFC') }));
    clearEspnMatchesCache();
    const res = await fetchEspnMatches({ leagues: [MMA] });
    expect(res.matches).toHaveLength(2);
  });

  it('maps competitor-less F1 sessions to weekend schedule rows', () => {
    const weekendEvent = {
      id: '710922',
      date: isoFromNow(6 * 3_600_000),
      name: '2026 Baku Grand Prix',
      competitions: [
        {
          id: '110396',
          date: isoFromNow(7 * 3_600_000),
          type: { abbreviation: 'FP1' },
          status: { type: { state: 'pre', shortDetail: '9/24 - 4:30 AM EDT' } },
        },
      ],
    };
    const rows = espnEventToLiveMatches(weekendEvent, F1, 'Formula 1');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      sport: 'motorsport',
      homeTeam: '2026 Baku Grand Prix',
      awayTeam: 'FP1',
      status: 'scheduled',
      espnEventId: '710922',
    });
    const fixtures = espnEventToUpcomingMatches(weekendEvent, F1, 'Formula 1');
    expect(fixtures).toHaveLength(1);
    expect(fixtures[0].homeTeam).toBe('2026 Baku Grand Prix');
    expect(fixtures[0].awayTeam).toBe('FP1');
  });

  it('golf team sessions map like matches; empty tournaments stay out', () => {
    const cupEvent = {
      id: '401832135',
      date: isoFromNow(86_400_000),
      name: 'Presidents Cup',
      competitions: [
        {
          id: '1',
          date: isoFromNow(86_400_000),
          status: { type: { state: 'pre', shortDetail: '9/24 - 1:30 PM' } },
          competitors: [
            competitor('home', '3', 'USA'),
            competitor('away', '2', 'International Team'),
          ],
        },
      ],
    };
    const rows = espnEventToLiveMatches(cupEvent, PGA, 'PGA Tour');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      sport: 'golf',
      homeTeam: 'USA',
      awayTeam: 'International Team',
      homeScore: 3,
      awayScore: 2,
      status: 'scheduled',
    });
    // An event with no competition at all yields no row (rather than a
    // hollow "tournament v —" card).
    expect(
      espnEventToLiveMatches({ id: '401832136', name: 'Empty Open' }, PGA, 'PGA Tour'),
    ).toEqual([]);
  });
});

describe('fetchEspnUpcomingMatches', () => {
  const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

  const fixtureOn = (id: string, daysOut: number, home: string, away: string) => ({
    id,
    date: inDays(daysOut),
    competitions: [
      {
        status: { type: { state: 'pre', detail: 'Scheduled', shortDetail: 'Scheduled' } },
        venue: { fullName: `${home} Stadium` },
        competitors: [
          competitor('home', '0', home),
          competitor('away', '0', away),
        ],
      },
    ],
  });

  it('keeps scheduled fixtures only, earliest kickoff first', async () => {
    // The same events served on every queried day must dedupe to one row each.
    stubFetch((url) => {
      if (url.includes('soccer/eng.1')) {
        return {
          body: scoreboard([
            fixtureOn('9001', 2, 'Arsenal', 'Chelsea'),
            liveEvent,
            finalEvent,
            fixtureOn('9002', 1, 'Liverpool', 'Everton'),
          ]),
        };
      }
      return { body: scoreboard([]) };
    });

    const res = await fetchEspnUpcomingMatches({ leagues: [SOCCER], daysAhead: 2 });
    expect(res.daysQueried).toHaveLength(2);
    expect(res.leaguesServed).toBe(1);
    expect(res.fixtures.map((f) => `${f.homeTeam} v ${f.awayTeam}`)).toEqual([
      'Liverpool v Everton',
      'Arsenal v Chelsea',
    ]);
    expect(res.fixtures[0]?.venue).toBe('Liverpool Stadium');
  });

  it('queries one scoreboard per league per day', async () => {
    const seen = new Set<string>();
    stubFetch((url) => {
      expect(url).toMatch(/^\/api\/matches\/scoreboard\?league=/);
      expect(url).not.toContain('site.api.espn.com');
      seen.add(url);
      return { body: scoreboard([]) };
    });

    const leagues = [SOCCER, NBA];
    await fetchEspnUpcomingMatches({ leagues, daysAhead: 3 });
    // 2 leagues × 3 days, each with an explicit dates param.
    expect(seen.size).toBe(6);
    for (const url of seen) expect(url).toMatch(/dates=\d{8}$/);
  });

  it('caps the list and never throws when ESPN is unreachable', async () => {
    stubFetch(() => ({ body: '{"error":"nope"}', status: 500 }));
    const res = await fetchEspnUpcomingMatches({ leagues: [SOCCER] });
    expect(res.fixtures).toEqual([]);
    expect(res.leaguesServed).toBe(0);
    expect(res.daysQueried).toHaveLength(3);
  });

  it('serves repeat calls from cache without refetching', async () => {
    let calls = 0;
    stubFetch(() => {
      calls += 1;
      return { body: scoreboard([fixtureOn('9003', 1, 'Arsenal', 'Spurs')]) };
    });
    await fetchEspnUpcomingMatches({ leagues: [SOCCER], daysAhead: 1 });
    await fetchEspnUpcomingMatches({ leagues: [SOCCER], daysAhead: 1 });
    expect(calls).toBe(1);
  });
});

// ─── One-line context: weight classes, records, broadcasts ────────────────

const UFC: EspnMatchLeague = { slug: 'mma/ufc', sport: 'mma', label: 'UFC' };
const F1: EspnMatchLeague = { slug: 'racing/f1', sport: 'motorsport', label: 'Formula 1' };

function athleteFighter(name: string, extra: Record<string, unknown> = {}) {
  return { type: 'athlete', athlete: { fullName: name }, ...extra };
}

describe('espnEventToLiveMatch — provider context fields', () => {
  it('carries the MMA weight class and both fighter records onto the row', () => {
    const event = {
      id: '401879888',
      date: isoFromNow(-2 * 3_600_000),
      name: 'Jon Jones vs. Tom Aspinall',
      competitions: [
        {
          type: { abbreviation: 'Heavyweight Championship' },
          status: { type: { state: 'post', shortDetail: 'Round 5' } },
          competitors: [
            athleteFighter('Jon Jones', {
              order: 1,
              winner: true,
              records: [{ type: { name: 'PRO' }, summary: '27-1-0' }],
            }),
            athleteFighter('Tom Aspinall', {
              order: 2,
              records: [{ type: { name: 'PRO' }, summary: '14-2-0' }],
            }),
          ],
        },
      ],
    };
    const m = espnEventToLiveMatch(event, UFC);
    expect(m?.note).toBe('Heavyweight Championship');
    expect(m?.homeScore).toBe(1);
    expect(m?.awayScore).toBe(0);
    expect(m?.homeRecord).toBe('27-1-0');
    expect(m?.awayRecord).toBe('14-2-0');
  });

  it('joins unique F1 session broadcast rights-holders as the note', () => {
    const event = {
      id: '100000001',
      date: isoFromNow(3_600_000),
      name: 'United States Grand Prix',
      competitions: [
        {
          date: isoFromNow(3_600_000),
          type: { abbreviation: 'R' },
          status: { type: { state: 'in', shortDetail: 'Final' } },
          broadcasts: [{ names: ['Apple TV'], text: 'Apple TV' }, { text: 'ABC' }, { names: ['ABC'] }],
        },
      ],
    };
    const m = espnEventToLiveMatch(event, F1);
    expect(m?.note).toBe('Apple TV · ABC');
  });

  it('leaves context fields unset for plain team-sport rows', () => {
    const m = espnEventToLiveMatch(liveEvent, SOCCER);
    expect(m?.note).toBeUndefined();
    expect(m?.homeRecord).toBeUndefined();
    expect(m?.awayRecord).toBeUndefined();
  });

  it('surfaces the weight class on an upcoming MMA bout too', () => {
    const event = {
      id: '401879900',
      date: isoFromNow(3 * 86_400_000),
      name: 'Sean O\'Malley vs. Merab Dvalishvili',
      competitions: [
        {
          date: isoFromNow(3 * 86_400_000),
          type: { abbreviation: 'Bantamweight Championship' },
          status: { type: { state: 'pre', detail: 'Sun 10/4' } },
          competitors: [athleteFighter('Sean O\'Malley'), athleteFighter('Merab Dvalishvili')],
        },
      ],
    };
    const fixture = espnEventToUpcomingMatch(event, UFC);
    expect(fixture?.note).toBe('Bantamweight Championship');
  });
});

describe('fetchEspnMatches — single-day queries', () => {
  it('sends dates= for the picked day and skips the horizon trims', async () => {
    const urls: string[] = [];
    const farFuture = {
      ...scheduledEvent,
      id: '999555001',
      date: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    };
    const staleFinal = {
      ...finalEvent,
      id: '999555002',
      date: new Date(Date.now() - 30 * 86_400_000).toISOString(),
    };
    stubFetch((url) => {
      urls.push(url);
      return { body: scoreboard([farFuture, staleFinal, liveEvent]) };
    });

    const { matches } = await fetchEspnMatches({ leagues: [SOCCER], dates: '20261020' });
    expect(urls[0]).toBe('/api/matches/scoreboard?league=soccer/eng.1&dates=20261020');
    // Same slate without an explicit day would drop the two horizon outliers.
    expect(matches.map((m) => m.status)).toEqual(['live', 'scheduled', 'final']);
  });

  it('caches per day — a picked day never serves the live slate', async () => {
    let calls = 0;
    stubFetch(() => {
      calls += 1;
      return { body: scoreboard([liveEvent]) };
    });
    await fetchEspnMatches({ leagues: [SOCCER], dates: '20260901' });
    await fetchEspnMatches({ leagues: [SOCCER] });
    await fetchEspnMatches({ leagues: [SOCCER], dates: '20260901' });
    expect(calls).toBe(2);
  });
});

describe('fetchEspnMatches — fair-share windows and resilient fan-out', () => {
  const UFC: EspnMatchLeague = { slug: 'mma/ufc', sport: 'mma', label: 'UFC' };

  it('keeps every league represented when a busy league floods the cap', async () => {
    // Peak-day starvation:60 early scheduled rows + 60 recent finals from the
    // flood league used to push the NHL slate and the UFC card (which sort
    // behind them) past the global slice — their pages then showed demo data.
    const floodScheduled = Array.from({ length: 60 }, (_, i) => ({
      ...scheduledEvent,
      id: `8800${String(i).padStart(3, '0')}`,
      date: isoFromNow(3_600_000 + i * 60_000),
    }));
    const floodFinals = Array.from({ length: 60 }, (_, i) => ({
      ...finalEvent,
      id: `8900${String(i).padStart(3, '0')}`,
      date: isoFromNow(-3_600_000),
    }));
    const nhlRows = Array.from({ length: 2 }, (_, i) => ({
      ...scheduledEvent,
      id: `77700000${i}`,
      date: isoFromNow(2 * 86_400_000),
    }));
    const ufcRows = Array.from({ length: 3 }, (_, i) => ({
      ...finalEvent,
      id: `77800000${i}`,
      date: isoFromNow(-3 * 86_400_000),
    }));

    stubFetch((url) => {
      if (url.includes('soccer/eng.1')) {
        return { body: scoreboard([...floodScheduled, ...floodFinals]) };
      }
      if (url.includes('hockey/nhl')) return { body: scoreboard(nhlRows) };
      if (url.includes('mma/ufc')) return { body: scoreboard(ufcRows) };
      return { body: scoreboard([]) };
    });

    const { matches } = await fetchEspnMatches({ leagues: [SOCCER, NHL, UFC], limit: 50 });
    expect(matches.length).toBeLessThanOrEqual(50);
    expect(matches.filter((m) => m.sport === 'hockey')).toHaveLength(2);
    expect(matches.filter((m) => m.sport === 'mma')).toHaveLength(3);
  });

  it('a caller abandoning its wait leaves the shared fetch finishing', async () => {
    let release!: (r: Response) => void;
    const gate = new Promise<Response>((res) => {
      release = res;
    });
    vi.stubGlobal('fetch', () => gate);

    const controller = new AbortController();
    const abandoned = fetchEspnMatches({ leagues: [SOCCER], signal: controller.signal });
    controller.abort();
    const first = await abandoned;
    expect(first).toEqual({ matches: [], leaguesServed: 0 });

    release(
      new Response(scoreboard([liveEvent]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    // The shared run kept going and warms the cache for the next caller —
    // this is how the board's short deadline used to delete whole sports
    // from the sport pages' feed.
    const second = await fetchEspnMatches({ leagues: [SOCCER] });
    expect(second.matches.map((m) => m.homeTeam)).toEqual(['AFC Bournemouth']);
  });

  it('one malformed event does not sink its whole league', async () => {
    const poison = {
      id: { toString() { throw new Error('boom'); } },
      competitions: [],
    };
    vi.stubGlobal('fetch', () =>
      Promise.resolve({
        ok: true,
        json: async () => ({
          leagues: [{ name: 'English Premier League', logos: [] }],
          events: [poison, liveEvent],
        }),
      }),
    );
    const { matches } = await fetchEspnMatches({ leagues: [SOCCER] });
    expect(matches.map((m) => m.homeTeam)).toEqual(['AFC Bournemouth']);
  });

  it('serves each caller its own window from one shared fetch', async () => {
    let calls = 0;
    const farFuture = {
      ...scheduledEvent,
      id: '999000111',
      date: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    };
    stubFetch(() => {
      calls += 1;
      return { body: scoreboard([farFuture, liveEvent]) };
    });

    const board = await fetchEspnMatches({ leagues: [SOCCER] });
    const page = await fetchEspnMatches({ leagues: [SOCCER], scheduledHorizonDays: 365 });
    expect(calls).toBe(1);
    expect(board.matches.map((m) => m.status)).toEqual(['live']);
    expect(page.matches.map((m) => m.status)).toEqual(['live', 'scheduled']);
  });
});

describe('fetchEspnSlateWindow', () => {
  const NFL: EspnMatchLeague = { slug: 'football/nfl', sport: 'football', label: 'NFL' };
  const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

  const finalOn = (id: string, daysAgo: number, home: string, away: string) => ({
    id,
    date: inDays(-daysAgo),
    competitions: [
      {
        status: { type: { state: 'post', detail: 'Final', shortDetail: 'Final' } },
        venue: { fullName: `${home} Stadium` },
        competitors: [competitor('home', '24', home), competitor('away', '21', away)],
      },
    ],
  });

  const fixtureOn = (id: string, daysOut: number, home: string, away: string) => ({
    id,
    date: inDays(daysOut),
    competitions: [
      {
        status: { type: { state: 'pre', detail: 'Scheduled', shortDetail: 'Scheduled' } },
        venue: { fullName: `${home} Stadium` },
        competitors: [competitor('home', '0', home), competitor('away', '0', away)],
      },
    ],
  });

  it('reads the days either side of today, not the whole league list', async () => {
    const calls: string[] = [];
    stubFetch((url) => {
      calls.push(url);
      return { body: scoreboard([]) };
    });

    const res = await fetchEspnSlateWindow({ leagues: [NFL], pastDays: 2, futureDays: 1 });

    // Past 2 + future 1, today excluded (the current slate already covers it).
    expect(res.daysQueried).toHaveLength(3);
    expect(calls.every((url) => url.includes('football%2Fnfl') || url.includes('football/nfl'))).toBe(true);
    expect(calls.every((url) => /dates=\d{8}/.test(url))).toBe(true);
  });

  it('brings back a finished game from a past day and a fixture from a future one', async () => {
    stubFetch((url) => {
      if (url.includes('dates=' + dayStamp(-1))) {
        return { body: scoreboard([finalOn('8101', 1, 'Kansas City Chiefs', 'Buffalo Bills')], 'National Football League') };
      }
      if (url.includes('dates=' + dayStamp(1))) {
        return { body: scoreboard([fixtureOn('8102', 1, 'Dallas Cowboys', 'Philadelphia Eagles')], 'National Football League') };
      }
      return { body: scoreboard([]) };
    });

    const res = await fetchEspnSlateWindow({ leagues: [NFL], pastDays: 1, futureDays: 1 });
    const rendered = res.matches.map((m) => `${m.homeTeam}|${m.status}`);
    expect(rendered).toContain('Kansas City Chiefs|final');
    expect(rendered).toContain('Dallas Cowboys|scheduled');
  });

  it('dedupes a row echoed by two days', async () => {
    const echoed = finalOn('8103', 1, 'Kansas City Chiefs', 'Buffalo Bills');
    stubFetch(() => ({ body: scoreboard([echoed], 'National Football League') }));

    const res = await fetchEspnSlateWindow({ leagues: [NFL], pastDays: 2, futureDays: 1 });
    expect(res.matches.filter((m) => m.espnEventId === '8103')).toHaveLength(1);
  });

  it('survives a day that fails outright', async () => {
    stubFetch((url) => {
      if (url.includes('dates=' + dayStamp(-1))) return { body: 'nope', status: 500 };
      if (url.includes('dates=' + dayStamp(1))) {
        return { body: scoreboard([fixtureOn('8104', 1, 'Dallas Cowboys', 'Philadelphia Eagles')], 'National Football League') };
      }
      return { body: scoreboard([]) };
    });

    const res = await fetchEspnSlateWindow({ leagues: [NFL], pastDays: 1, futureDays: 1 });
    expect(res.matches.map((m) => m.espnEventId)).toEqual(['8104']);
  });

  it('reads nothing when the window is zero days wide', async () => {
    const calls: string[] = [];
    stubFetch((url) => {
      calls.push(url);
      return { body: scoreboard([]) };
    });

    const res = await fetchEspnSlateWindow({ leagues: [NFL], pastDays: 0, futureDays: 0 });
    expect(res.daysQueried).toEqual([]);
    expect(res.matches).toEqual([]);
    expect(calls).toEqual([]);
  });
});
