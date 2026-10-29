import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearEspnScheduleCache,
  deriveHeadToHead,
  fetchHeadToHead,
  fetchTeamSchedule,
  selectForm,
  type ScheduleGame,
} from './espnSchedule';

function json(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function event(overrides: Record<string, unknown> = {}) {
  return {
    id: '1',
    date: '2026-09-12T14:00:00Z',
    name: 'Arsenal vs Chelsea',
    competitions: [
      {
        competitors: [
          {
            homeAway: 'home',
            score: '2',
            team: { id: '359', displayName: 'Arsenal', abbreviation: 'ARS' },
          },
          {
            homeAway: 'away',
            score: '1',
            team: { id: '363', displayName: 'Chelsea', abbreviation: 'CHE' },
          },
        ],
        status: { type: { state: 'post', shortDetail: 'FT' } },
      },
    ],
    ...overrides,
  };
}

afterEach(() => {
  clearEspnScheduleCache();
  vi.unstubAllGlobals();
});

describe('fetchTeamSchedule', () => {
  const ref = { sportPath: 'soccer', slug: 'eng.1', teamId: '359' };

  it('parses completed and upcoming games from the schedule payload', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toContain('/soccer/eng.1/teams/359/schedule');
      return json({
        events: [
          event(),
          event({
            id: '2',
            date: '2026-09-27T14:00:00Z',
            name: 'Arsenal vs Liverpool',
            competitions: [
              {
                competitors: [
                  { homeAway: 'home', team: { id: '359', displayName: 'Arsenal' } },
                  { homeAway: 'away', team: { id: '364', displayName: 'Liverpool' } },
                ],
                status: { type: { state: 'pre', shortDetail: 'Sat, Sep 27' } },
              },
            ],
          }),
        ],
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const games = await fetchTeamSchedule(ref);
    expect(games).toHaveLength(2);
    expect(games[0]).toMatchObject({
      id: '1',
      completed: true,
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      homeScore: 2,
      awayScore: 1,
      statusDetail: 'FT',
    });
    expect(games[1]).toMatchObject({ completed: false, homeScore: null, awayScore: null });
  });

  it('falls back to the league-agnostic web host when the primary fails', async () => {
    const seen: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      seen.push(String(input));
      if (seen.length === 1) return new Response('nope', { status: 404 });
      return json({ events: [event()] });
    });
    vi.stubGlobal('fetch', fetchMock);

    const games = await fetchTeamSchedule(ref);
    expect(games).toHaveLength(1);
    // Both attempts now go through the same-origin proxy; the second one asks
    // for the league-agnostic `web` host mirror.
    expect(decodeURIComponent(seen[0])).toContain(
      'path=site/v2/sports/soccer/eng.1/teams/359/schedule',
    );
    expect(seen[0]).not.toContain('host=web');
    expect(seen[1]).toContain('host=web');
    expect(decodeURIComponent(seen[1])).toContain(
      'path=site/v2/sports/soccer/all/teams/359/schedule',
    );
  });

  it('resolves [] when both hosts fail, and caches successes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 500 })));
    expect(await fetchTeamSchedule(ref)).toEqual([]);

    const fetchMock = vi.fn(async () => json({ events: [event()] }));
    vi.stubGlobal('fetch', fetchMock);
    const first = await fetchTeamSchedule(ref);
    const second = await fetchTeamSchedule(ref);
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('skips malformed events instead of crashing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ events: [null, {}, event()] })));
    expect(await fetchTeamSchedule(ref)).toHaveLength(1);
  });
});

function game(overrides: Partial<ScheduleGame> = {}): ScheduleGame {
  return {
    id: 'g1',
    date: '2026-09-12T14:00:00Z',
    completed: true,
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 2,
    awayScore: 1,
    ...overrides,
  };
}

describe('selectForm', () => {
  it('returns the last N finished games, most recent first, from the team perspective', () => {
    const games = [
      game({ id: 'old', date: '2026-08-01T14:00:00Z', homeTeam: 'Arsenal', awayTeam: 'Everton', homeScore: 1, awayScore: 1 }),
      game({ id: 'mid', date: '2026-08-20T14:00:00Z', homeTeam: 'Fulham', awayTeam: 'Arsenal', homeScore: 0, awayScore: 3 }),
      game({ id: 'new', date: '2026-09-12T14:00:00Z', homeTeam: 'Arsenal', awayTeam: 'Chelsea', homeScore: 0, awayScore: 2 }),
      game({ id: 'future', date: '2026-10-01T14:00:00Z', completed: false, homeScore: null, awayScore: null }),
    ];
    const form = selectForm(games, 'Arsenal', 2);
    expect(form.map((g) => g.id)).toEqual(['new', 'mid']);
    expect(form[0]).toMatchObject({ result: 'L', goalsFor: 0, goalsAgainst: 2, opponent: 'Chelsea', homeAway: 'H' });
    expect(form[1]).toMatchObject({ result: 'W', goalsFor: 3, goalsAgainst: 0, opponent: 'Fulham', homeAway: 'A' });
  });

  it('skips rows that do not involve the team', () => {
    const games = [game({ homeTeam: 'Leeds', awayTeam: 'Leicester', homeScore: 1, awayScore: 0 })];
    expect(selectForm(games, 'Arsenal')).toEqual([]);
  });
});

describe('deriveHeadToHead', () => {
  it('keeps mutual completed games with the tally from the home perspective', () => {
    const homeSched = [
      game({ id: 'm1', date: '2026-09-12T14:00:00Z', homeTeam: 'Arsenal', awayTeam: 'Chelsea', homeScore: 2, awayScore: 1 }),
      game({ id: 'm2', date: '2026-04-04T14:00:00Z', homeTeam: 'Chelsea', awayTeam: 'Arsenal', homeScore: 1, awayScore: 1 }),
      game({ id: 'other', date: '2026-05-01T14:00:00Z', homeTeam: 'Arsenal', awayTeam: 'Everton', homeScore: 3, awayScore: 0 }),
    ];
    const awaySched = [
      game({ id: 'm3', date: '2025-11-01T14:00:00Z', homeTeam: 'Chelsea', awayTeam: 'Arsenal', homeScore: 2, awayScore: 0 }),
    ];
    const h2h = deriveHeadToHead(homeSched, awaySched, 'Arsenal', 'Chelsea');
    expect(h2h.games.map((g) => g.id)).toEqual(['m1', 'm2', 'm3']);
    expect(h2h).toMatchObject({ homeWins: 1, draws: 1, awayWins: 1 });
  });

  it('dedupes games present in both schedules', () => {
    const g = game({ id: 'm1' });
    const h2h = deriveHeadToHead([g], [{ ...g }], 'Arsenal', 'Chelsea');
    expect(h2h.games).toHaveLength(1);
  });
});

describe('fetchHeadToHead', () => {
  it('returns empty without team ids and merges schedules otherwise', async () => {
    expect(
      await fetchHeadToHead({ sportPath: 'soccer', slug: 'eng.1', homeName: 'A', awayName: 'B' }),
    ).toEqual({ games: [], homeWins: 0, draws: 0, awayWins: 0 });

    vi.stubGlobal('fetch', vi.fn(async () => json({ events: [event()] })));
    const h2h = await fetchHeadToHead({
      sportPath: 'soccer',
      slug: 'eng.1',
      homeTeamId: '359',
      awayTeamId: '363',
      homeName: 'Arsenal',
      awayName: 'Chelsea',
    });
    expect(h2h.games).toHaveLength(1);
    expect(h2h.homeWins).toBe(1);
  });

  /**
   * The live schedule endpoint sends `score` as an object, not a number:
   *   { "$ref": "...", "value": 2.0, "displayValue": "2", "winner": true }
   *
   * Until this was handled, `selectForm` treated every soccer game as unplayed
   * and Last-5 form never rendered anywhere in the app.
   */
  it('reads the object score shape the soccer schedule endpoint returns', async () => {
    const ref = { sportPath: 'soccer', slug: 'eng.1', teamId: '359' };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json({
          events: [
            {
              id: '1',
              date: '2026-10-24T14:00Z',
              competitions: [
                {
                  status: { type: { state: 'post', completed: true } },
                  competitors: [
                    {
                      homeAway: 'home',
                      team: { displayName: 'Arsenal' },
                      score: { $ref: 'http://x', value: 2.0, displayValue: '2', winner: true },
                    },
                    {
                      homeAway: 'away',
                      team: { displayName: 'Everton' },
                      score: { $ref: 'http://x', value: 0.0, displayValue: '0' },
                    },
                  ],
                },
              ],
            },
          ],
        }),
      ),
    );

    const games = await fetchTeamSchedule(ref);
    expect(games).toHaveLength(1);
    expect(games[0].homeScore).toBe(2);
    expect(games[0].awayScore).toBe(0);

    const form = selectForm(games, 'Arsenal', 5);
    expect(form).toHaveLength(1);
    expect(form[0].result).toBe('W');
  });

  it('still reads the plain string score shape', async () => {
    const ref = { sportPath: 'soccer', slug: 'eng.1', teamId: '359' };
    vi.stubGlobal('fetch', vi.fn(async () => json({ events: [event()] })));

    const games = await fetchTeamSchedule(ref);
    expect(games[0].homeScore).toBe(2);
    expect(games[0].awayScore).toBe(1);
  });
});
