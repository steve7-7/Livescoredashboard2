/**
 * Wiring contract for the basketball server proxy and its browser client.
 *
 * Both halves of this path were previously only covered *indirectly*: every
 * page/guard test mocks `@/app/services/basketballMatches` away, and
 * `api/matches/basketball.ts` had no test of its own. That meant the seam
 * between them — the exact response shape the handler emits and the client
 * consumes — was unguarded, even though a mismatch there silently empties the
 * basketball pages.
 *
 * These cases drive the **real** handler with a stubbed ESPN upstream, then
 * feed its real response into the **real** client, and finally apply the same
 * league predicates the landing pages use. If someone renames a payload field,
 * drops `leagueName`, or changes how a league is matched, the mismatch is
 * caught here instead of showing up as "no games" in production.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LiveMatch } from '@/app/data/sportsData';

const isoFromNow = (ms: number) => new Date(Date.now() + ms).toISOString();

function competitor(
  homeAway: 'home' | 'away',
  score: string,
  name: string,
  linescores?: number[],
) {
  return {
    homeAway,
    score,
    ...(linescores ? { linescores: linescores.map((value) => ({ value })) } : {}),
    team: {
      displayName: name,
      abbreviation: name.slice(0, 3).toUpperCase(),
      color: 'ff0000',
      logo: `https://example.com/${name.replace(/\s+/g, '')}.png`,
    },
  };
}

/** A live NBA game — third quarter, so linescores and clock both matter. */
function nbaScoreboard() {
  return {
    leagues: [{ name: 'NBA', logos: [{ href: 'https://example.com/nba.png' }] }],
    events: [
      {
        id: '401810001',
        date: isoFromNow(-2_700_000),
        name: 'Boston Celtics at New York Knicks',
        competitions: [
          {
            status: {
              clock: 1_440,
              displayClock: '4:21',
              period: 3,
              type: { state: 'in', detail: 'Q3 4:21', shortDetail: 'Q3 4:21' },
            },
            competitors: [
              competitor('home', '78', 'New York Knicks', [24, 27, 27]),
              competitor('away', '82', 'Boston Celtics', [30, 26, 26]),
            ],
          },
        ],
      },
    ],
  };
}

/** An upcoming WNBA tip-off. */
function wnbaScoreboard() {
  return {
    leagues: [{ name: 'WNBA', logos: [{ href: 'https://example.com/wnba.png' }] }],
    events: [
      {
        id: '401820002',
        date: isoFromNow(7_200_000),
        name: 'Las Vegas Aces at New York Liberty',
        competitions: [
          {
            status: {
              clock: 0,
              displayClock: '0:00',
              period: 0,
              type: { state: 'pre', detail: 'Tonight 7:00 PM', shortDetail: '7:00 PM' },
            },
            competitors: [
              competitor('home', '0', 'New York Liberty'),
              competitor('away', '0', 'Las Vegas Aces'),
            ],
          },
        ],
      },
    ],
  };
}

/** A finished college game. */
function collegeScoreboard() {
  return {
    leagues: [{ name: "NCAA Men's Basketball", logos: [{ href: 'https://example.com/ncaa.png' }] }],
    events: [
      {
        id: '401830003',
        date: isoFromNow(-90_000_000),
        name: 'Duke at North Carolina',
        competitions: [
          {
            status: {
              clock: 0,
              displayClock: '0:00',
              period: 2,
              type: { state: 'post', detail: 'Final', shortDetail: 'Final' },
            },
            competitors: [
              competitor('home', '71', 'North Carolina', [35, 36]),
              competitor('away', '77', 'Duke', [40, 37]),
            ],
          },
        ],
      },
    ],
  };
}

function jsonResponse(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

interface Captured {
  payload: Record<string, unknown>;
  status: number;
  headers: Record<string, string>;
}

/** Run the real serverless handler against fake req/res objects. */
async function callHandler(): Promise<Captured> {
  const handler = (await import('../../../api/matches/basketball')).default;
  const captured: Captured = { payload: {}, status: 200, headers: {} };
  const res = {
    status(code: number) {
      captured.status = code;
      return res;
    },
    setHeader(name: string, value: string) {
      captured.headers[name] = value;
      return res;
    },
    json(body: unknown) {
      captured.payload = body as Record<string, unknown>;
      return res;
    },
  };
  await handler({ method: 'GET' }, res as never);
  return captured;
}

/** Healthy upstream serving all three basketball boards. */
function allBoardsUp() {
  return vi.fn(async (url: string | URL) => {
    const target = String(url);
    if (target.endsWith('basketball/nba/scoreboard')) return jsonResponse(nbaScoreboard());
    if (target.endsWith('basketball/wnba/scoreboard')) return jsonResponse(wnbaScoreboard());
    if (target.endsWith('mens-college-basketball/scoreboard')) return jsonResponse(collegeScoreboard());
    throw new Error(`unexpected upstream call: ${target}`);
  });
}

/** Load the browser client against a fixed server payload. */
async function loadClient(payload: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(payload)));
  return (await import('./basketballMatches')).fetchBasketballMatchesViaServer();
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('basketball server proxy → browser client', () => {
  it('serves every basketball board the pages filter on', async () => {
    vi.resetModules(); // fresh handler module each time (it memoises for 60s)
    const upstream = allBoardsUp();
    vi.stubGlobal('fetch', upstream);

    const { payload, status } = await callHandler();

    expect(status).toBe(200);
    expect(payload.success).toBe(true);
    expect(payload.source).toBe('espn');
    expect((payload.leagues as Array<{ slug: string }>).map((l) => l.slug)).toEqual([
      'basketball/nba',
      'basketball/wnba',
      'basketball/mens-college-basketball',
    ]);
    // The label is what the page filters match on — losing it empties a page.
    expect((payload.leagues as Array<{ leagueName: string }>).map((l) => l.leagueName)).toEqual([
      'NBA',
      'WNBA',
      "NCAA Men's Basketball",
    ]);
    expect(upstream).toHaveBeenCalledTimes(3);
  });

  it('normalizes the payload into the LiveMatch rows the pages render', async () => {
    vi.resetModules();
    vi.stubGlobal('fetch', allBoardsUp());
    const { payload } = await callHandler();

    const { matches, leaguesServed } = await loadClient(payload);

    expect(leaguesServed).toBe(3);
    expect(matches).toHaveLength(3);
    expect(matches.every((m: LiveMatch) => m.sport === 'basketball')).toBe(true);

    const nba = matches.find((m) => m.homeTeam.includes('Knicks'))!;
    expect(nba.league).toBe('NBA');
    expect(nba.status).toBe('live');
    expect(nba.homeScore + nba.awayScore).toBe(160);
    expect(nba.leagueLogo).toBe('https://example.com/nba.png');
    expect(nba.homeLogo).toBeTruthy();

    const wnba = matches.find((m) => m.homeTeam.includes('Liberty'))!;
    expect(wnba.league).toBe('WNBA');
    expect(wnba.status).toBe('scheduled');

    const college = matches.find((m) => m.homeTeam.includes('Carolina'))!;
    expect(college.league).toBe("NCAA Men's Basketball");
    expect(college.status).toBe('final');
  });

  it('produces league names that survive the landing-page predicates', async () => {
    vi.resetModules();
    vi.stubGlobal('fetch', allBoardsUp());
    const { payload } = await callHandler();
    const { matches } = await loadClient(payload);

    // Mirrors SportsLandingPage's isNbaOnly / isWnba / isCollegeBasketball.
    // "NBA" must not swallow WNBA, and college must match its own feed label.
    const isNbaOnly = (league: string) => /\bnba\b/i.test(league) && !/wnba/i.test(league);
    const isWnba = (league: string) => /\bwnba\b/i.test(league);
    const isCollege = (league: string) => /college|ncaa/i.test(league);

    expect(matches.filter((m) => isNbaOnly(m.league)).map((m) => m.league)).toEqual(['NBA']);
    expect(matches.filter((m) => isWnba(m.league)).map((m) => m.league)).toEqual(['WNBA']);
    expect(matches.filter((m) => isCollege(m.league)).map((m) => m.league)).toEqual([
      "NCAA Men's Basketball",
    ]);
  });

  it('treats one unreachable board as a partial outage, not a failure', async () => {
    vi.resetModules();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) =>
        String(url).endsWith('basketball/nba/scoreboard')
          ? jsonResponse(nbaScoreboard())
          : ({ ok: false, status: 503, json: async () => ({}) } as unknown as Response),
      ),
    );

    const { payload, status } = await callHandler();

    expect(status).toBe(200);
    expect(payload.success).toBe(true);
    expect(payload.leagues).toHaveLength(1);
    expect((payload.leagues as Array<{ slug: string }>)[0].slug).toBe('basketball/nba');
  });

  it('degrades to an empty result the hook turns into its labelled demo state', async () => {
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ENETUNREACH'); }));

    const captured = await callHandler();
    expect(captured.status).toBe(503);
    expect(captured.payload).toMatchObject({ success: false, leagues: [], source: 'unavailable' });
    expect(captured.headers['Cache-Control']).toBe('no-store');

    // The client must never throw — the hook's catch would show a hard error
    // instead of the honest demo fallback.
    await expect(loadClient(captured.payload)).resolves.toEqual({ matches: [], leaguesServed: 0 });
  });

  it('turns a malformed payload into an empty result rather than crashing', async () => {
    vi.resetModules();
    await expect(loadClient({ success: false, leagues: [] })).resolves.toEqual({
      matches: [],
      leaguesServed: 0,
    });
    await expect(loadClient({ success: true })).resolves.toEqual({
      matches: [],
      leaguesServed: 0,
    });
  });

  it('ignores a board whose slug is not a basketball league', async () => {
    vi.resetModules();
    const { matches, leaguesServed } = await loadClient({
      success: true,
      source: 'espn',
      leagues: [
        { slug: 'soccer/eng.1', label: 'Premier League', events: [], leagueName: 'Premier League' },
      ],
    });

    expect(matches).toEqual([]);
    expect(leaguesServed).toBe(0);
  });

  it('fans out to ESPN once a minute, not once per page view', async () => {
    vi.resetModules();
    const upstream = allBoardsUp();
    vi.stubGlobal('fetch', upstream);

    await callHandler();
    const second = await callHandler();

    expect(upstream).toHaveBeenCalledTimes(3);
    expect(second.status).toBe(200);
    expect(second.headers['Cache-Control']).toContain('s-maxage');
  });
});
