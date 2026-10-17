import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildPreview,
  buildPreviewModel,
  buildVerdict,
  collectForm,
  countdownText,
  dateWindow,
  fetchFormEvents,
  fetchPreviewEvent,
  fetchPreviewTable,
  formPoints,
  hashStr,
  lastFormDates,
  loadMatchPreview,
  oddsFavourite,
  parsePreviewTable,
  pickSeeded,
  previewLeagueName,
  previewOddsOf,
  summarizeForm,
  toPreviewEvent,
  type FormGame,
  type PreviewSide,
} from './matchPreview';

afterEach(() => {
  vi.unstubAllGlobals();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Route a stubbed `fetch` by the `path` query value of the same-origin proxy. */
function stubFetch(route: (path: string, params: URLSearchParams) => unknown | undefined) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      const u = new URL(url, 'http://localhost');
      const body = route(u.searchParams.get('path') ?? '', u.searchParams);
      return body === undefined ? json({}, 404) : json(body);
    }),
  );
  return calls;
}

function competitor(homeAway: 'home' | 'away', name: string, code: string, score = '', extra: Record<string, unknown> = {}) {
  return {
    homeAway,
    score,
    team: { displayName: name, shortDisplayName: name, abbreviation: code, logos: [{ href: `https://img.test/${code}.png` }] },
    leaders: [],
    ...extra,
  };
}

function espnEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: '700001',
    date: '2026-10-17T14:00:00Z',
    status: { type: { state: 'pre', completed: false } },
    competitions: [
      {
        date: '2026-10-17T14:00:00Z',
        venue: { fullName: 'Emirates Stadium', address: { city: 'London' } },
        competitors: [
          competitor('home', 'Arsenal', 'ARS', '', {
            leaders: [{ name: 'goals', leaders: [{ athlete: { displayName: 'Bukayo Saka' }, displayValue: '9' }] }],
          }),
          competitor('away', 'Chelsea', 'CHE'),
        ],
        odds: [
          {
            provider: { name: 'ESPN BET' },
            details: 'ARS -0.5',
            overUnder: 2.5,
            homeTeamOdds: { moneyLine: -150 },
            drawOdds: { moneyLine: 300 },
            awayTeamOdds: { moneyLine: 420 },
            overOdds: -110,
            underOdds: -110,
          },
          { details: 'Both teams to score', bttsYes: -120, bttsNo: 100 },
        ],
      },
    ],
    ...overrides,
  };
}

function completedGame(id: string, date: string, home: [string, string, string], away: [string, string, string]) {
  // home/away tuples: [name, code, score]
  return {
    id,
    date,
    status: { type: { state: 'post', completed: true } },
    competitions: [
      {
        competitors: [
          { homeAway: 'home', score: home[2], team: { displayName: home[0], abbreviation: home[1] } },
          { homeAway: 'away', score: away[2], team: { displayName: away[0], abbreviation: away[1] } },
        ],
      },
    ],
  };
}

function side(overrides: Partial<PreviewSide> = {}): PreviewSide {
  return {
    name: 'Arsenal',
    code: 'ARS',
    logo: '',
    pos: 2,
    pts: 18,
    played: 8,
    won: 5,
    drawn: 3,
    lost: 0,
    gf: 16,
    ga: 6,
    form: [],
    scorer: null,
    ...overrides,
  };
}

function game(res: FormGame['res'], ha: 'H' | 'A' = 'H', gf = 1, ga = 0): FormGame {
  return { res, gf, ga, opp: 'OPP', oppName: 'Opponents', ha, date: '2026-10-10T15:00:00Z', t: 1 };
}

describe('toPreviewEvent', () => {
  it('reads teams, venue, state, scorers and decimal odds from a raw scoreboard event', () => {
    const ev = toPreviewEvent(espnEvent());
    expect(ev).not.toBeNull();
    expect(ev!.state).toBe('pre');
    expect(ev!.home).toEqual({ name: 'Arsenal', code: 'ARS', logo: 'https://img.test/ARS.png' });
    expect(ev!.away.code).toBe('CHE');
    expect(ev!.venue).toBe('Emirates Stadium');
    expect(ev!.city).toBe('London');
    expect(ev!.homeScorer).toEqual({ name: 'Bukayo Saka', goals: 9 });
    expect(ev!.awayScorer).toBeNull();

    expect(ev!.odds!.home).toBeCloseTo(1.667, 2);
    expect(ev!.odds!.draw).toBeCloseTo(4, 2);
    expect(ev!.odds!.away).toBeCloseTo(5.2, 2);
    expect(ev!.odds!.over_under).toBe(2.5);
    expect(ev!.odds!.over_odds).toBeCloseTo(1.909, 2);
    expect(ev!.odds!.bttsYes).toBeCloseTo(1.833, 2);
    expect(ev!.odds!.bttsNo).toBe(2);
  });

  it('maps in-play and finished states', () => {
    expect(toPreviewEvent(espnEvent({ status: { type: { state: 'in' } } }))!.state).toBe('in');
    expect(toPreviewEvent(espnEvent({ status: { type: { state: 'post', completed: true } } }))!.state).toBe('post');
  });

  it('returns null when a side is missing', () => {
    const raw = espnEvent();
    (raw.competitions[0] as { competitors: unknown[] }).competitors = [competitor('home', 'Arsenal', 'ARS')];
    expect(toPreviewEvent(raw)).toBeNull();
    expect(toPreviewEvent(null)).toBeNull();
  });

  it('does not price totals from the 1X2 moneyline on a bare line entry', () => {
    const bare = previewOddsOf({
      odds: [{ details: 'ARS -0.5', overUnder: 2.5, homeTeamOdds: { moneyLine: -150 }, awayTeamOdds: { moneyLine: 420 } }],
    });
    expect(bare!.over_under).toBe(2.5);
    expect(bare!.over_odds).toBeNull();
    expect(bare!.under_odds).toBeNull();

    const named = previewOddsOf({
      odds: [{ details: 'Over/Under 2.5', overUnder: 2.5, homeTeamOdds: { moneyLine: -110 }, awayTeamOdds: { moneyLine: -110 } }],
    });
    expect(named!.over_odds).toBeCloseTo(1.909, 2);
    expect(named!.under_odds).toBeCloseTo(1.909, 2);
  });

  it('reports no odds rather than inventing prices', () => {
    const raw = espnEvent();
    (raw.competitions[0] as { odds?: unknown }).odds = [];
    expect(toPreviewEvent(raw)!.odds).toBeNull();
    // A percentage in a totals/BTTS slot is not a price and is dropped.
    expect(previewOddsOf({ odds: [{ overOdds: 45.31, bttsYes: 45.31 }] })).toBeNull();
  });
});

describe('parsePreviewTable', () => {
  it('reads nested standings groups, sorts by rank and maps stat columns', () => {
    const data = {
      children: [
        {
          standings: {
            entries: [
              {
                team: { displayName: 'Chelsea', abbreviation: 'CHE' },
                stats: [
                  { name: 'rank', value: 2 },
                  { name: 'gamesPlayed', value: 8 },
                  { name: 'wins', value: 4 },
                  { name: 'ties', value: 2 },
                  { name: 'losses', value: 2 },
                  { name: 'pointsFor', value: 12 },
                  { name: 'pointsAgainst', value: 9 },
                  { name: 'points', displayValue: '14' },
                ],
              },
              {
                team: { displayName: 'Arsenal', abbreviation: 'ARS' },
                stats: [{ name: 'rank', value: 1 }, { name: 'points', value: 18 }, { name: 'wins', value: 6 }],
              },
            ],
          },
        },
      ],
    };
    const rows = parsePreviewTable(data);
    expect(rows.map((r) => r.team)).toEqual(['Arsenal', 'Chelsea']);
    expect(rows[0]).toMatchObject({ rank: 1, abbrev: 'ARS', pts: 18, won: 6, played: 0 });
    expect(rows[1]).toMatchObject({ rank: 2, played: 8, won: 4, drawn: 2, lost: 2, gf: 12, ga: 9, pts: 14 });
    expect(parsePreviewTable(null)).toEqual([]);
  });
});

describe('form helpers', () => {
  it('summarizes the last five results in words', () => {
    expect(summarizeForm([])).toBe('no recent results on record');
    const unbeaten = [game('W'), game('W'), game('D'), game('W'), game('D')];
    expect(summarizeForm(unbeaten)).toBe('unbeaten in five (W3 D2 L0)');
    expect(summarizeForm([game('L'), game('L'), game('L')])).toBe('winless in 3 (W0 D0 L3)');
    expect(summarizeForm([game('W'), game('L'), game('D')])).toBe('W1 D1 L1 in their last 3');
  });

  it('scores form points from the last five games', () => {
    expect(formPoints([game('W'), game('D'), game('L'), game('W'), game('W'), game('W')])).toBe(3 + 1 + 0 + 3 + 3);
  });

  it('collects a team’s completed games newest first and skips fixtures still to play', () => {
    const events = [
      completedGame('1', '2026-10-03T15:00:00Z', ['Arsenal', 'ARS', '2'], ['Spurs', 'TOT', '0']),
      completedGame('2', '2026-10-10T15:00:00Z', ['Brighton', 'BHA', '1'], ['Arsenal', 'ARS', '1']),
      { ...espnEvent(), id: '3' },
    ];
    const form = collectForm(events, { name: 'Arsenal', code: 'ARS' });
    expect(form.map((g) => g.res)).toEqual(['D', 'W']);
    expect(form[0]).toMatchObject({ gf: 1, ga: 1, opp: 'BHA', ha: 'A' });
    expect(form[1]).toMatchObject({ gf: 2, ga: 0, ha: 'H', oppName: 'Spurs' });
    expect(collectForm(events, { name: 'Arsenal', code: 'ARS' }, 1)).toHaveLength(1);
  });

  it('builds a Saturday-and-Wednesday window of local dates', () => {
    const dates = lastFormDates(new Date(2026, 9, 17), 5, 3);
    expect(dates).toHaveLength(8);
    for (const key of dates) {
      const d = new Date(Number(key.slice(0, 4)), Number(key.slice(4, 6)) - 1, Number(key.slice(6, 8)));
      expect([3, 6]).toContain(d.getDay());
    }
    expect(new Set(dates).size).toBe(8);
  });

  it('expands a yyyymmdd key to its neighbouring days and rejects junk', () => {
    expect(dateWindow('20261017')).toEqual(['20261017', '20261016', '20261018']);
    expect(dateWindow('')).toEqual([]);
    expect(dateWindow('2026-10-17')).toEqual([]);
  });
});

describe('verdict and copy', () => {
  it('leans to the stronger home side when form and table favour it', () => {
    const home = side({ name: 'Arsenal', code: 'ARS', pos: 1, form: [game('W'), game('W'), game('W'), game('W')] });
    const away = side({ name: 'Chelsea', code: 'CHE', pos: 9, form: [game('L', 'A'), game('L', 'A'), game('L', 'A'), game('D', 'A')] });
    const v = buildVerdict(home, away);
    expect(v.pick).toBe('Arsenal to win');
    expect(v.confidence).toBe('Strong');
    expect(v.reason).toContain('home advantage tips it');
  });

  it('calls it a draw when the home edge is smaller than the form gap', () => {
    // Home side: 3 form points + 1.5 home edge = 4.5, away: 6 points → lean to a draw.
    const a = side({ name: 'Leeds', code: 'LEE', pos: 10, form: [game('W', 'H'), game('L', 'H')] });
    const b = side({ name: 'Brentford', code: 'BRE', pos: 10, form: [game('W', 'A'), game('W', 'A')] });
    const v = buildVerdict(a, b);
    expect(v.pick).toBe('Draw');
    expect(v.confidence).toBe('Lean');
  });

  it('says so when there is no form or table data', () => {
    const none = side({ pos: null, form: [] });
    expect(buildVerdict(none, none)).toEqual({
      pick: 'Too close to call',
      confidence: 'No data',
      reason: 'Not enough recent results or table data to lean either way.',
    });
  });

  it('writes the same copy for the same fixture every time', () => {
    const input = {
      seed: 'eng.1:700001',
      leagueName: 'Premier League',
      venue: 'Emirates Stadium',
      home: side({ form: [game('W'), game('D')] }),
      away: side({ name: 'Chelsea', code: 'CHE', pos: 5, form: [game('L', 'A'), game('W', 'A')] }),
      favourite: 'H' as const,
    };
    const first = buildPreview(input);
    expect(buildPreview(input)).toEqual(first);
    expect(first.headline).toContain('Arsenal');
    expect(first.headline).toContain('Chelsea');
    expect(first.paragraphs.at(-1)).toContain('bookmakers make Arsenal favourites');
  });

  it('picks seeded options deterministically', () => {
    expect(pickSeeded(['a', 'b', 'c'], 'seed')).toBe(pickSeeded(['a', 'b', 'c'], 'seed'));
    expect(hashStr('abc')).toBe(hashStr('abc'));
  });

  it('builds a full model from an event, table and form', () => {
    const event = toPreviewEvent(espnEvent())!;
    const model = buildPreviewModel({
      slug: 'eng.1',
      id: '700001',
      leagueName: 'Premier League',
      event,
      table: parsePreviewTable({
        children: [
          {
            standings: {
              entries: [
                { team: { displayName: 'Arsenal', abbreviation: 'ARS' }, stats: [{ name: 'rank', value: 1 }, { name: 'points', value: 20 }] },
                { team: { displayName: 'Chelsea', abbreviation: 'CHE' }, stats: [{ name: 'rank', value: 4 }, { name: 'points', value: 15 }] },
              ],
            },
          },
        ],
      }),
      formEvents: [completedGame('9', '2026-10-10T15:00:00Z', ['Arsenal', 'ARS', '3'], ['Spurs', 'TOT', '0'])],
    });
    expect(model.home.pos).toBe(1);
    expect(model.away.pos).toBe(4);
    expect(model.home.form).toHaveLength(1);
    expect(model.away.form).toHaveLength(0);
    expect(model.favourite).toBe('H');
    expect(model.verdict.pick).toBeTruthy();
  });
});

describe('small helpers', () => {
  it('picks the shortest decimal price as favourite', () => {
    expect(oddsFavourite({ home: 1.9, draw: 3.4, away: 4.2 })).toBe('H');
    expect(oddsFavourite({ home: 3.5, draw: 3.1, away: 2.2 })).toBe('A');
    expect(oddsFavourite({ home: null, draw: null, away: null })).toBeNull();
    expect(oddsFavourite(null)).toBeNull();
  });

  it('describes time to kickoff', () => {
    const now = Date.parse('2026-10-17T12:00:00Z');
    expect(countdownText('2026-10-17T12:30:00Z', now)).toBe('in 30 minutes');
    expect(countdownText('2026-10-17T14:00:00Z', now)).toBe('in 2 hours');
    expect(countdownText('2026-10-19T14:00:00Z', now)).toBe('in 2 days');
    expect(countdownText('2026-10-17T11:00:00Z', now)).toBe('kicking off soon');
  });

  it('names leagues, falling back to Football', () => {
    expect(previewLeagueName('eng.1')).toBe('Premier League');
    expect(previewLeagueName('soccer/esp.1')).toBe('La Liga');
    expect(previewLeagueName('unknown.99')).toBe('Football');
  });
});

describe('fetchers stay on same-origin proxies', () => {
  it('reads the scoreboard for the day and its neighbours through /api/espn', async () => {
    const calls = stubFetch((path) => (path === 'site/v2/sports/soccer/eng.1/scoreboard' ? { events: [espnEvent()] } : undefined));
    const ev = await fetchPreviewEvent('eng.1', '700001', '20261017');
    expect(ev?.home.name).toBe('Arsenal');
    expect(calls.length).toBeGreaterThanOrEqual(4);
    for (const url of calls) {
      expect(url.startsWith('/api/espn?path=site/v2/sports/soccer/eng.1/scoreboard')).toBe(true);
      expect(url).not.toContain('espn.com');
    }
    expect(calls.some((u) => u.includes('dates=20261016'))).toBe(true);
    expect(calls.some((u) => u.includes('dates=20261018'))).toBe(true);
  });

  it('falls back to the event summary when no board lists the fixture', async () => {
    const calls = stubFetch((path, params) => {
      if (path === 'site/v2/sports/soccer/eng.1/summary' && params.get('event') === '700009') {
        return {
          header: {
            competitions: [
              {
                date: '2026-10-17T14:00:00Z',
                status: { type: { state: 'pre' } },
                competitors: [competitor('home', 'Arsenal', 'ARS'), competitor('away', 'Chelsea', 'CHE')],
              },
            ],
          },
        };
      }
      return { events: [] };
    });
    const ev = await fetchPreviewEvent('eng.1', '700009', '');
    expect(ev?.away.name).toBe('Chelsea');
    expect(calls.some((u) => u.includes('summary') && u.includes('event=700009'))).toBe(true);
  });

  it('reads standings through the proxy, trying the web mirror first', async () => {
    const calls = stubFetch((path) =>
      path === 'v2/sports/soccer/eng.1/standings'
        ? { children: [{ standings: { entries: [{ team: { displayName: 'Arsenal' }, stats: [{ name: 'rank', value: 1 }] }] } }] }
        : undefined,
    );
    const rows = await fetchPreviewTable('eng.1');
    expect(rows[0].team).toBe('Arsenal');
    expect(calls[0]).toContain('host=web');
    expect(calls.every((u) => !u.includes('espn.com'))).toBe(true);
  });

  it('dedupes form events across days', async () => {
    const ev = completedGame('5', '2026-10-10T15:00:00Z', ['Arsenal', 'ARS', '1'], ['Spurs', 'TOT', '0']);
    stubFetch((path) => (path === 'site/v2/sports/soccer/eng.1/scoreboard' ? { events: [ev] } : undefined));
    const events = await fetchFormEvents('eng.1', ['20261003', '20261010']);
    expect(events).toHaveLength(1);
  });
});

describe('loadMatchPreview', () => {
  function routeBoard(events: unknown[], table?: unknown) {
    return (path: string) => {
      if (path === 'site/v2/sports/soccer/eng.1/scoreboard') return { events };
      if (path === 'v2/sports/soccer/eng.1/standings' && table) return table;
      return undefined;
    };
  }

  it('returns a full preview for a fixture still to play', async () => {
    const past = completedGame('8', '2026-10-10T15:00:00Z', ['Arsenal', 'ARS', '2'], ['Spurs', 'TOT', '1']);
    stubFetch(routeBoard([espnEvent(), past]));
    const load = await loadMatchPreview('eng.1', '700001', '');
    expect(load.kind).toBe('preview');
    if (load.kind !== 'preview') return;
    expect(load.leagueName).toBe('Premier League');
    expect(load.model.home.form).toHaveLength(1);
    expect(load.model.headline).toContain('Arsenal');
  });

  it('returns a result view for a fixture that has started', async () => {
    const live = espnEvent({ status: { type: { state: 'in' } } });
    stubFetch(routeBoard([live]));
    const load = await loadMatchPreview('eng.1', '700001', '');
    expect(load.kind).toBe('result');
  });

  it('reports missing when the feed does not know the fixture', async () => {
    stubFetch(routeBoard([]));
    expect(await loadMatchPreview('eng.1', '700404', '')).toEqual({ kind: 'missing' });
  });
});
