import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HUB_LEAGUES,
  cleanLeagueSlug,
  hubCountries,
  hubCountry,
  hubCoverage,
  collectHub,
  demoHubResult,
  extractStandingsEntries,
  fetchHubBoard,
  fetchHubTable,
  hubKickoff,
  hubMatchRow,
  hubNorm,
  hubScore,
  hubYmd,
  loadPreviewsHub,
  matchHighlightUrl,
  ord,
  parseHubTable,
  pickBigHub,
  rankFinished,
  rankUpcoming,
  type HubMatch,
  type HubTableRow,
  type HubTeam,
} from './previewsHub';

afterEach(() => {
  vi.unstubAllGlobals();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

describe('hubNorm', () => {
  it('lowercases and strips non-alphanumerics', () => {
    expect(hubNorm('Paris Saint-Germain')).toBe('parissaintgermain');
    // Accented characters outside [a-z0-9] are dropped, matching the
    // original matcher ("Barça" → "bara").
    expect(hubNorm('  FC Barça  ')).toBe('fcbara');
  });

  it('treats null/undefined as empty strings', () => {
    expect(hubNorm(null)).toBe('');
    expect(hubNorm(undefined)).toBe('');
  });
});

describe('cleanLeagueSlug', () => {
  it('maps legacy codes onto ESPN slugs', () => {
    expect(cleanLeagueSlug('EPL')).toBe('eng.1');
    expect(cleanLeagueSlug('UCL')).toBe('uefa.champions');
  });

  it('strips the soccer/ prefix', () => {
    expect(cleanLeagueSlug('soccer/esp.1')).toBe('esp.1');
  });

  it('passes slugs through and defaults empty input', () => {
    expect(cleanLeagueSlug('bra.1')).toBe('bra.1');
    expect(cleanLeagueSlug('')).toBe('eng.1');
    expect(cleanLeagueSlug(null)).toBe('eng.1');
  });
});

describe('hubCountry', () => {
  it('maps national competitions to their country, including women\'s and reserve tiers', () => {
    expect(hubCountry('eng.1')).toBe('England');
    expect(hubCountry('eng.w.1')).toBe('England');
    expect(hubCountry('esp.2')).toBe('Spain');
    expect(hubCountry('sco.tennents_qual')).toBe('Scotland');
    expect(hubCountry('usa.ncaa.m.1')).toBe('United States');
    expect(hubCountry('soccer/bra.2')).toBe('Brazil');
  });

  it('labels cross-border competitions by confederation or scope', () => {
    expect(hubCountry('uefa.champions')).toBe('Europe');
    expect(hubCountry('conmebol.libertadores')).toBe('South America');
    expect(hubCountry('concacaf.gold')).toBe('North America');
    expect(hubCountry('afc.asian.cup')).toBe('Asia');
    expect(hubCountry('caf.champions')).toBe('Africa');
    expect(hubCountry('fifa.worldq.uefa')).toBe('World');
    expect(hubCountry('club.friendly')).toBe('International');
  });

  it('never guesses: blank or unknown slugs fall back to International', () => {
    expect(hubCountry('')).toBe('International');
    expect(hubCountry(null)).toBe('International');
    expect(hubCountry('not.a.real.league')).toBe('International');
  });
});

describe('hub coverage', () => {
  it('lists every competition once, without duplicate slugs', () => {
    const slugs = HUB_LEAGUES.map((l) => l.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('covers the competitions ESPN actually serves', () => {
    const slugs = new Set(HUB_LEAGUES.map((l) => l.slug));
    // Verified live: both answer with a full season of fixtures.
    expect(slugs.has('ind.2')).toBe(true);
    expect(slugs.has('mex.w.1')).toBe(true);
    // Verified dead: ESPN answers 400 for this slug, so it is not requested.
    expect(slugs.has('ukr.1')).toBe(false);
  });

  it('derives countries and coverage counts from the same list', () => {
    const countries = hubCountries();
    expect(countries).toContain('England');
    expect(countries).toContain('Spain');
    expect(countries).toContain('World');
    // Sorted, de-duplicated and plural.
    expect(countries).toEqual([...countries].sort((a, b) => a.localeCompare(b)));
    expect(new Set(countries).size).toBe(countries.length);

    const coverage = hubCoverage();
    expect(coverage.competitions).toBe(HUB_LEAGUES.length);
    expect(coverage.countries).toBe(countries.length);
    expect(coverage.countries).toBeGreaterThan(50);
  });
});

describe('hubScore', () => {
  it('adds both positions', () => {
    expect(hubScore(1, 4)).toBe(5);
  });

  it('charges 30 for each unknown position', () => {
    expect(hubScore(null, null)).toBe(60);
    expect(hubScore(2, null)).toBe(32);
  });
});

describe('ord', () => {
  it('handles the common cases', () => {
    expect(ord(1)).toBe('1st');
    expect(ord(2)).toBe('2nd');
    expect(ord(3)).toBe('3rd');
    expect(ord(4)).toBe('4th');
    expect(ord(21)).toBe('21st');
    expect(ord(32)).toBe('32nd');
  });

  it('keeps the teen numbers on "th"', () => {
    expect(ord(11)).toBe('11th');
    expect(ord(12)).toBe('12th');
    expect(ord(13)).toBe('13th');
    expect(ord(111)).toBe('111th');
    expect(ord(112)).toBe('112th');
  });
});

describe('hubYmd', () => {
  it('formats a local yyyymmdd key', () => {
    const d = new Date(2026, 9, 10, 15, 0, 0); // Oct 10 2026 local
    expect(hubYmd(d.toISOString())).toBe('20261010');
  });

  it('returns "" for unparseable dates', () => {
    expect(hubYmd('not-a-date')).toBe('');
    expect(hubYmd('')).toBe('');
  });
});

describe('hubKickoff', () => {
  it('renders a label for valid dates and "" for invalid ones', () => {
    expect(hubKickoff('2026-10-10T15:00:00.000Z')).not.toBe('');
    expect(hubKickoff('garbage')).toBe('');
  });
});

describe('matchHighlightUrl', () => {
  it('builds an encoded YouTube search link', () => {
    const url = matchHighlightUrl('Arsenal', 'Chelsea', 'UCL');
    expect(url).toBe(
      'https://www.youtube.com/results?search_query=Arsenal%20vs%20Chelsea%20highlights%20UCL',
    );
  });

  it('handles empty parts (only the outer whitespace is trimmed)', () => {
    expect(matchHighlightUrl('', '', '')).toBe(
      'https://www.youtube.com/results?search_query=vs%20%20highlights',
    );
  });
});

/* ------------------------------------------------------------------ */
/* Table matching                                                      */
/* ------------------------------------------------------------------ */

const TABLE: HubTableRow[] = [
  { rank: 1, team: 'Manchester City', abbrev: 'MCI' },
  { rank: 2, team: 'Arsenal', abbrev: 'ARS' },
  { rank: 3, team: 'Newcastle United', abbrev: 'NEW' },
];

describe('hubMatchRow', () => {
  const team = (name: string, code = ''): HubTeam => ({ name, code, logo: '' });

  it('matches on exact normalized name', () => {
    expect(hubMatchRow(team('Manchester City'), TABLE)?.rank).toBe(1);
    expect(hubMatchRow(team('manchester city!!'), TABLE)?.rank).toBe(1);
  });

  it('matches on abbreviation', () => {
    expect(hubMatchRow(team('Unknown Name', 'NEW'), TABLE)?.rank).toBe(3);
  });

  it('falls back to containment for long names', () => {
    expect(hubMatchRow(team('Newcastle United FC'), TABLE)?.rank).toBe(3);
    // Fuzzy containment needs BOTH names longer than 4 chars.
    expect(hubMatchRow(team('Newc'), TABLE)).toBeNull();
  });

  it('returns null when nothing matches or the table is empty', () => {
    expect(hubMatchRow(team('Everton', 'EVE'), TABLE)).toBeNull();
    expect(hubMatchRow(team('Arsenal'), [])).toBeNull();
    expect(hubMatchRow(team('Arsenal'), null)).toBeNull();
  });
});

describe('parseHubTable', () => {
  const entry = (rank: number | string, name: string, abbrev: string) => ({
    team: { displayName: name, abbreviation: abbrev },
    stats: [{ name: 'rank', value: rank }],
  });

  it('parses entries nested under children (soccer group shape)', () => {
    const rows = parseHubTable({
      children: [
        { standings: { entries: [entry(1, 'Arsenal', 'ARS'), entry(2, 'Chelsea', 'CHE')] } },
        { standings: { entries: [entry(1, 'Barcelona', 'BAR')] } },
      ],
    });
    expect(rows.map((r) => `${r.rank}:${r.abbrev}`)).toEqual(['1:ARS', '2:CHE', '1:BAR']);
  });

  it('parses a flat payload with entries at the root', () => {
    const rows = parseHubTable({ standings: { entries: [entry('4', 'Lille', 'LIL')] } });
    expect(rows).toEqual([{ rank: 4, team: 'Lille', abbrev: 'LIL' }]);
  });

  it('falls back to positional rank when the rank stat is missing', () => {
    const rows = parseHubTable({
      standings: {
        entries: [
          { team: { displayName: 'Alpha', abbreviation: 'ALP' }, stats: [] },
          { team: { displayName: 'Beta', abbreviation: 'BET' }, stats: [] },
        ],
      },
    });
    expect(rows.map((r) => r.rank)).toEqual([1, 2]);
  });

  it('never throws on malformed payloads', () => {
    expect(parseHubTable(null)).toEqual([]);
    expect(parseHubTable({})).toEqual([]);
    expect(parseHubTable({ children: 'nope' })).toEqual([]);
  });
});

describe('extractStandingsEntries', () => {
  it('collects across every group', () => {
    const out = extractStandingsEntries(
      {
        children: [
          { standings: { entries: [{ team: { displayName: 'A' } }] } },
          { children: [{ standings: { entries: [{ team: { displayName: 'B' } }] } }] },
        ],
      },
      [],
    );
    expect(out).toHaveLength(2);
  });
});

/* ------------------------------------------------------------------ */
/* Scoreboard collection & ranking                                     */
/* ------------------------------------------------------------------ */

function event(overrides: Record<string, unknown> = {}) {
  return {
    id: '700001',
    date: '2026-10-10T15:00:00Z',
    status: { type: { state: 'pre', completed: false } },
    competitions: [
      {
        venue: { fullName: 'Emirates Stadium' },
        competitors: [
          {
            homeAway: 'home',
            score: null,
            team: { displayName: 'Arsenal', abbreviation: 'ARS', logos: [{ href: 'https://x/ars.png' }] },
          },
          {
            homeAway: 'away',
            score: null,
            team: { displayName: 'Manchester City', abbreviation: 'MCI' },
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('collectHub', () => {
  const league = HUB_LEAGUES[0]; // EPL

  it('splits pre and completed events and tags table positions', () => {
    const pre = event();
    const finished = event({
      id: '700002',
      status: { type: { state: 'post', completed: true } },
      competitions: [
        {
          competitors: [
            { homeAway: 'home', score: 2, team: { displayName: 'Arsenal', abbreviation: 'ARS' } },
            { homeAway: 'away', score: 1, team: { displayName: 'Newcastle United', abbreviation: 'NEW' } },
          ],
        },
      ],
    });
    const { upcoming, finished: done } = collectHub([pre, finished], league, TABLE);
    expect(upcoming).toHaveLength(1);
    expect(done).toHaveLength(1);

    const up = upcoming[0];
    expect(up.home.name).toBe('Arsenal');
    expect(up.home.logo).toBe('https://x/ars.png');
    expect(up.hPos).toBe(2);
    expect(up.aPos).toBe(1);
    expect(up.score).toBe(3);
    expect(up.venue).toBe('Emirates Stadium');
    expect(up.hs).toBeNull();
    expect(up.code).toBe('EPL');
    expect(up.slug).toBe('eng.1');
    expect(up.country).toBe('England');
    expect(up.leagueName).toBe('Premier League');

    const rep = done[0];
    expect(rep.hs).toBe(2);
    expect(rep.as).toBe(1);
  });

  it('skips in-play events (the hub only features pre/post)', () => {
    const live = event({ status: { type: { state: 'in', completed: false } } });
    const { upcoming, finished } = collectHub([live], league, TABLE);
    expect(upcoming).toHaveLength(0);
    expect(finished).toHaveLength(0);
  });

  it('counts unknown teams as 30th and survives missing tables', () => {
    const { upcoming } = collectHub([event()], league, []);
    expect(upcoming[0].hPos).toBeNull();
    expect(upcoming[0].score).toBe(60);
  });

  it('tolerates malformed events and null inputs', () => {
    expect(() => collectHub([null, {}, event({ competitions: [] })], league, null)).not.toThrow();
    const { upcoming, finished } = collectHub(null, league, null);
    expect(upcoming).toEqual([]);
    expect(finished).toEqual([]);
  });
});

function hubMatch(overrides: Partial<HubMatch> = {}): HubMatch {
  return {
    id: 'x',
    slug: 'eng.1',
    code: 'EPL',
    leagueName: 'Premier League',
    date: '2026-10-10T15:00:00Z',
    t: new Date('2026-10-10T15:00:00Z').getTime(),
    home: { name: 'Home', code: 'HOM', logo: '' },
    away: { name: 'Away', code: 'AWY', logo: '' },
    hPos: null,
    aPos: null,
    score: 60,
    venue: '',
    hs: null,
    as: null,
    ...overrides,
  };
}

describe('ranking', () => {
  it('rankUpcoming sorts by combined position, then earliest kickoff', () => {
    const a = hubMatch({ id: 'a', score: 3, t: 200 });
    const b = hubMatch({ id: 'b', score: 3, t: 100 });
    const c = hubMatch({ id: 'c', score: 7, t: 50 });
    expect(rankUpcoming([a, c, b]).map((m) => m.id)).toEqual(['b', 'a', 'c']);
  });

  it('rankFinished sorts by combined position, then most recent result', () => {
    const a = hubMatch({ id: 'a', score: 3, t: 100 });
    const b = hubMatch({ id: 'b', score: 3, t: 200 });
    const c = hubMatch({ id: 'c', score: 7, t: 999 });
    expect(rankFinished([a, c, b]).map((m) => m.id)).toEqual(['b', 'a', 'c']);
  });

  it('does not mutate the input array', () => {
    const list = [hubMatch({ id: 'a', score: 9 }), hubMatch({ id: 'b', score: 3 })];
    rankUpcoming(list);
    expect(list.map((m) => m.id)).toEqual(['a', 'b']);
  });
});

describe('pickBigHub', () => {
  it('keeps only ties with combined position ≤ 12 and caps the slate', () => {
    const ties = [
      hubMatch({ id: 'a', score: 3 }),
      hubMatch({ id: 'b', score: 12 }),
      hubMatch({ id: 'c', score: 13 }),
      hubMatch({ id: 'd', score: 60 }),
    ];
    expect(pickBigHub(ties).map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('respects maxN', () => {
    const ties = Array.from({ length: 10 }, (_, i) => hubMatch({ id: String(i), score: 5 }));
    expect(pickBigHub(ties, 4)).toHaveLength(4);
    expect(pickBigHub(null)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* Fetchers & orchestration                                            */
/* ------------------------------------------------------------------ */

describe('fetchHubBoard', () => {
  it('returns the events array on success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ events: [{ id: '1' }] })),
    );
    expect(await fetchHubBoard('eng.1')).toEqual([{ id: '1' }]);
    expect(fetch).toHaveBeenCalledWith('/api/matches/scoreboard?league=soccer%2Feng.1&limit=100');
  });

  it('returns [] on HTTP errors, bad JSON and network failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({}, 500)));
    expect(await fetchHubBoard('eng.1')).toEqual([]);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    expect(await fetchHubBoard('eng.1')).toEqual([]);
  });
});

describe('fetchHubTable', () => {
  it('tries the second mirror when the first host fails', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        calls.push(String(input));
        // First mirror = the `web` host, which this test makes fail.
        if (String(input).includes('host=web')) return json({}, 500);
        return json({ standings: { entries: [{ team: { displayName: 'Arsenal', abbreviation: 'ARS' }, stats: [{ name: 'rank', value: 1 }] }] } });
      }),
    );
    const rows = await fetchHubTable('eng.1');
    expect(rows).toEqual([{ rank: 1, team: 'Arsenal', abbrev: 'ARS' }]);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('host=web');
    expect(calls[1]).not.toContain('host=web');
    // Both mirrors read the same standings resource through the proxy.
    expect(decodeURIComponent(calls[1])).toContain('path=v2/sports/soccer/eng.1/standings');
  });

  it('returns [] when every mirror fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    expect(await fetchHubTable('eng.1')).toEqual([]);
  });
});

describe('loadPreviewsHub', () => {
  const scoreboardEvent = (id: string, state: 'pre' | 'post', hPos: number, aPos: number, when: string) => ({
    id,
    date: when,
    status: { type: { state, completed: state === 'post' } },
    competitions: [
      {
        competitors: [
          { homeAway: 'home', score: state === 'post' ? 2 : null, team: { displayName: `Home${hPos}`, abbreviation: `H${hPos}` } },
          { homeAway: 'away', score: state === 'post' ? 0 : null, team: { displayName: `Away${aPos}`, abbreviation: `A${aPos}` } },
        ],
      },
    ],
  });

  it('ranks live boards into big / reports / rest slates', async () => {
    // Only the first league (EPL) answers; everything else is empty.
    const standings = {
      standings: {
        entries: [
          { team: { displayName: 'Home1', abbreviation: 'H1' }, stats: [{ name: 'rank', value: 1 }] },
          { team: { displayName: 'Away2', abbreviation: 'A2' }, stats: [{ name: 'rank', value: 2 }] },
          { team: { displayName: 'Home9', abbreviation: 'H9' }, stats: [{ name: 'rank', value: 9 }] },
          { team: { displayName: 'Away10', abbreviation: 'A10' }, stats: [{ name: 'rank', value: 10 }] },
        ],
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/scoreboard')) {
          if (new URL(url, 'http://localhost').searchParams.get('league') !== 'soccer/eng.1') return json({ events: [] });
          return json({
            events: [
              scoreboardEvent('1001', 'pre', 1, 2, '2026-10-11T15:00:00Z'), // score 3 → big
              scoreboardEvent('1002', 'pre', 9, 10, '2026-10-11T17:00:00Z'), // score 19 → rest
              scoreboardEvent('1003', 'post', 1, 2, '2026-10-10T15:00:00Z'), // report
            ],
          });
        }
        if (url.includes('/standings')) {
          if (!url.includes('/soccer/eng.1/')) return json({});
          return json(standings);
        }
        return json({});
      }),
    );

    const result = await loadPreviewsHub();
    expect(result.source).toBe('live');
    expect(result.big.map((m) => m.id)).toEqual(['1001']);
    expect(result.big[0].big).toBe(true);
    expect(result.big[0].hPos).toBe(1);
    expect(result.big[0].aPos).toBe(2);
    expect(result.reports.map((m) => m.id)).toEqual(['1003']);
    expect(result.reports[0].hs).toBe(2);
    expect(result.rest.map((m) => m.id)).toEqual(['1002']);
  });

  it('only fetches tables for leagues that returned fixtures', async () => {
    // Every board answers with one final fixture, which would make this test
    // 232 tables if the loader were unconditional. The point is the opposite:
    // an empty board must not cost a table request.
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/scoreboard')) {
        const league = new URL(url, 'http://localhost').searchParams.get('league');
        if (league !== 'soccer/eng.1') return json({ events: [] });
        return json({ events: [scoreboardEvent('2001', 'post', 1, 2, '2026-10-10T15:00:00Z')] });
      }
      if (url.includes('/standings')) {
        return json({
          standings: { entries: [{ team: { displayName: 'Home1' }, stats: [{ name: 'rank', value: 1 }] }] },
        });
      }
      return json({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await loadPreviewsHub();
    expect(result.source).toBe('live');

    const standingsCalls = fetchMock.mock.calls.filter(([input]) => String(input).includes('/standings'));
    expect(standingsCalls).toHaveLength(1);

    // The board phase still covers every competition in the list.
    const boardCalls = fetchMock.mock.calls.filter(([input]) => String(input).includes('/scoreboard'));
    expect(boardCalls).toHaveLength(HUB_LEAGUES.length);
  });

  it('falls back to the labelled demo slate when every board is empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ events: [] })));
    const result = await loadPreviewsHub();
    expect(result.source).toBe('demo');
    expect(result.big.length).toBeGreaterThan(0);
    expect(result.reports.length).toBeGreaterThan(0);
    // Big ties are unfinished previews; reports carry full-time scores.
    expect(result.big.every((m) => m.big && m.hs == null)).toBe(true);
    expect(result.reports.every((m) => m.hs != null)).toBe(true);
  });
});

describe('demoHubResult', () => {
  it('splits the demo slate without overlap', () => {
    const r = demoHubResult();
    const ids = [...r.big, ...r.reports, ...r.rest].map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(0);
  });
});
