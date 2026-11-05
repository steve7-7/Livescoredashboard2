import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import oddsApi, { BATCH_SIZE, clearOddsCache, FREE_MATCHES, MAX_MATCHES } from '../../../api/matches/odds';
import { dayStamp } from '../../../shared/espnOdds';

function response() {
  return {
    status: vi.fn().mockReturnThis(),
    setHeader: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
}

type Resp = ReturnType<typeof response>;
const payloadOf = (res: Resp) => res.json.mock.calls[0][0] as Record<string, any>;
const fetchedUrls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.map((call) => String(call[0]));

/** One scoreboard event carrying (or omitting) embedded odds. */
function boardEvent(overrides: Record<string, any> = {}) {
  const {
    id = '401000001',
    state = 'pre',
    date = '2026-10-20T17:00:00Z',
    home = 'Seattle Seahawks',
    away = 'New England Patriots',
    moneyHome = -175,
    moneyAway = 145,
    spread = -3.5,
    overUnder = 44.5,
    ...rest
  } = overrides;
  return {
    id,
    date,
    competitions: [
      {
        id: `${id}-comp`,
        status: { type: { state } },
        venue: { fullName: 'Lumen Field' },
        competitors: [
          {
            homeAway: 'home',
            form: 'DLWWL',
            records: [{ name: 'All Splits', type: 'total', summary: '4-1-3' }],
            team: { displayName: home, logo: 'https://x/home.png' },
          },
          {
            homeAway: 'away',
            form: 'WWDLW',
            records: [{ name: 'All Splits', type: 'total', summary: '6-0-2' }],
            team: { displayName: away, logo: 'https://x/away.png' },
          },
        ],
        odds: [
          {
            provider: { id: '100', name: 'DraftKings' },
            details: `${home} ${spread}`,
            spread,
            overUnder,
            homeTeamOdds: { moneyLine: moneyHome },
            awayTeamOdds: { moneyLine: moneyAway },
          },
        ],
      },
    ],
    ...rest,
  };
}

const board = (events: unknown[], leagueName = 'National Football League') => ({
  events,
  leagues: [{ name: leagueName }],
});

/** Route stubbed scoreboards by league path; unlisted paths return an empty board. */
function stubBoards(boards: Record<string, unknown>) {
  const fetchMock = vi.fn(async (url: unknown) => {
    const href = String(url);
    const match = href.match(/\/sports\/(.+?)\/scoreboard/);
    const path = match ? match[1] : '';
    if (boards[path] instanceof Response) return boards[path];
    return new Response(JSON.stringify(boards[path] ?? { events: [] }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => clearOddsCache());
afterEach(() => vi.unstubAllGlobals());

describe('form and record on aggregated rows', () => {
  beforeEach(() => {
    clearOddsCache();
    vi.useFakeTimers({ now: new Date('2026-10-20T12:00:00Z') });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(board([boardEvent()])), { status: 200 })),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('carries each competitor’s form and record through to the row', async () => {
    const res = response();
    await oddsApi({ method: 'GET', query: { leagues: 'nfl' } } as any, res as any);
    const [match] = payloadOf(res).matches;
    expect(match.home_form).toBe('DLWWL');
    expect(match.away_form).toBe('WWDLW');
    expect(match.home_record).toBe('4-1-3');
    expect(match.away_record).toBe('6-0-2');
  });

  it('leaves them null when the board omits them, rather than inventing a strip', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const event = boardEvent();
        delete (event.competitions[0].competitors[0] as any).form;
        delete (event.competitions[0].competitors[0] as any).records;
        return new Response(JSON.stringify(board([event])), { status: 200 });
      }),
    );
    const res = response();
    await oddsApi({ method: 'GET', query: { leagues: 'nfl' } } as any, res as any);
    const [match] = payloadOf(res).matches;
    expect(match.home_form).toBeNull();
    expect(match.home_record).toBeNull();
    // The other side still carries its own.
    expect(match.away_form).toBe('WWDLW');
  });
});

describe('odds aggregator', () => {
  it('reads the default primary slate and flags rows past the free allowance', async () => {
    const events = Array.from({ length: 8 }, (_, i) =>
      boardEvent({ id: `40100000${i}`, date: `2026-10-2${i % 9}T17:00:00Z` }),
    );
    const fetchMock = stubBoards({ 'football/nfl': board(events) });
    const res = response();

    await oddsApi({ method: 'GET', query: {} }, res);

    expect(res.status).toHaveBeenCalledWith(200);
    const payload = payloadOf(res);
    expect(payload.success).toBe(true);
    expect(payload.bookmaker).toBe('ESPN');
    expect(payload.provider).toBe('espn');
    // One fetch per primary board, all on today's board (no dates param).
    const urls = fetchedUrls(fetchMock);
    expect(urls).toHaveLength(10);
    expect(urls.every((u) => !u.includes('dates='))).toBe(true);
    expect(urls[0]).toContain('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard');

    expect(payload.matches).toHaveLength(8);
    expect(payload.matches.map((m: any) => m.is_premium)).toEqual([
      false, false, false, false, false, false, true, true,
    ]);
    expect(FREE_MATCHES).toBe(6);
    // Sorted by kickoff, earliest first.
    const kickoffs = payload.matches.map((m: any) => m.kickoff);
    expect([...kickoffs].sort()).toEqual(kickoffs);
  });

  it('normalizes one fixture into the documented row shape', async () => {
    stubBoards({ 'football/nfl': board([boardEvent()]) });
    const res = response();

    await oddsApi({ method: 'GET', query: { leagues: 'football/nfl' } }, res);

    const [row] = payloadOf(res).matches;
    expect(row).toMatchObject({
      event_id: '401000001',
      competition_id: '401000001-comp',
      sport: 'football',
      league: 'National Football League',
      league_path: 'football/nfl',
      home_team: 'Seattle Seahawks',
      away_team: 'New England Patriots',
      home_logo: 'https://x/home.png',
      kickoff: '2026-10-20T17:00:00Z',
      venue: 'Lumen Field',
      is_premium: false,
    });
    expect(row.odds).toMatchObject({
      home: 1.571,
      away: 2.45,
      spread: -3.5,
      over_under: 44.5,
      provider: 'ESPN',
    });
  });

  it('drops started fixtures, sides-less events and rows without any odds', async () => {
    stubBoards({
      'football/nfl': board([
        boardEvent({ id: '1', state: 'in' }),
        boardEvent({ id: '2', state: 'post' }),
        { id: '3', date: '2026-10-20T17:00:00Z', competitions: [{ competitors: [] }] },
        boardEvent({ id: '4', moneyHome: null, moneyAway: null, spread: null, overUnder: null }),
        boardEvent({ id: '5' }),
        boardEvent({ id: '5' }), // duplicate event id
      ]),
    });
    const res = response();

    await oddsApi({ method: 'GET', query: { leagues: 'football/nfl' } }, res);

    expect(payloadOf(res).matches.map((m: any) => m.event_id)).toEqual(['5']);
  });

  it('falls back to the board path when ESPN omits the league name', async () => {
    stubBoards({ 'football/nfl': { events: [boardEvent()] } });
    const res = response();

    await oddsApi({ method: 'GET', query: { leagues: 'football/nfl' } }, res);

    expect(payloadOf(res).matches[0].league).toBe('football/nfl');
  });

  it('narrows to the requested sports, including their secondary boards', async () => {
    const fetchMock = stubBoards({});
    const res = response();

    await oddsApi({ method: 'GET', query: { sports: 'basketball' } }, res);

    const urls = fetchedUrls(fetchMock);
    expect(urls).toHaveLength(3);
    expect(urls.join('|')).toContain('basketball/nba');
    expect(urls.join('|')).toContain('basketball/wnba');
    expect(urls.join('|')).toContain('basketball/mens-college-basketball');
    expect(payloadOf(res).requestedLeagues).toHaveLength(3);
  });

  it('accepts explicit ESPN paths and short league keys', async () => {
    const fetchMock = stubBoards({});
    const res = response();

    await oddsApi({ method: 'GET', query: { leagues: 'nfl,basketball/nba' } }, res);

    const urls = fetchedUrls(fetchMock);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain('/football/nfl/scoreboard');
    expect(urls[1]).toContain('/basketball/nba/scoreboard');
  });

  it('backfills further days until each board meets its per-league cap', async () => {
    const fetchMock = stubBoards({ 'football/nfl': board([boardEvent({ id: 'late' })]) });
    // Offset 0 is empty; offset 1+ carry the fixture. Route by URL.
    fetchMock.mockImplementation(async (url: unknown) => {
      const href = String(url);
      if (!href.includes('dates=')) return new Response(JSON.stringify({ events: [] }));
      return new Response(JSON.stringify(board([boardEvent({ id: 'late' })])));
    });
    const res = response();

    await oddsApi({ method: 'GET', query: { leagues: 'nfl', perLeague: '2', days: '3' } }, res);

    const urls = fetchedUrls(fetchMock);
    expect(urls[0]).not.toContain('dates=');
    expect(urls[1]).toContain(`dates=${dayStamp(1)}&limit=100`);
    // The cap (2) is never met by the single backfilled row, so day 3 is read too.
    expect(urls[2]).toContain(`dates=${dayStamp(2)}`);
    expect(payloadOf(res).matches.map((m: any) => m.event_id)).toEqual(['late']);
  });

  it('stops scanning a board once its per-league cap is met', async () => {
    const fetchMock = stubBoards({
      'football/nfl': board([boardEvent({ id: 'a' }), boardEvent({ id: 'b' }), boardEvent({ id: 'c' })]),
    });
    const res = response();

    await oddsApi({ method: 'GET', query: { leagues: 'nfl', perLeague: '2', days: '5' } }, res);

    // Cap met on day one — no backfill fetches at all.
    expect(fetchedUrls(fetchMock)).toHaveLength(1);
    expect(payloadOf(res).matches).toHaveLength(2);
  });

  it('clamps days and limit into range', async () => {
    const fetchMock = stubBoards({});
    await oddsApi({ method: 'GET', query: { leagues: 'nfl', perLeague: '1', days: '99' } }, response());
    expect(fetchedUrls(fetchMock)).toHaveLength(10);

    const events = Array.from({ length: 8 }, (_, i) => boardEvent({ id: `x${i}` }));
    stubBoards({ 'football/nfl': board(events) });
    const res = response();
    await oddsApi({ method: 'GET', query: { leagues: 'nfl', limit: '2' } }, res);
    expect(payloadOf(res).matches).toHaveLength(2);
    expect(MAX_MATCHES).toBe(48);
    expect(BATCH_SIZE).toBe(20);
  });

  it('reads POST JSON bodies the same way as query strings', async () => {
    const fetchMock = stubBoards({});
    const res = response();

    await oddsApi(
      { method: 'POST', query: {}, body: { sports: ['tennis'], perLeague: 4, days: 2 } },
      res,
    );

    const urls = fetchedUrls(fetchMock);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.every((u) => u.includes('/tennis/'))).toBe(true);
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it.each([
    { sports: '../evil' },
    { leagues: 'https://evil.example.com/x' },
    { sports: 'cricket' },
    { leagues: 'soccer/nope.1' },
    { sports: 'cricket', leagues: 'soccer/nope.1' },
  ])('rejects invalid requests without fetching: %j', async (query) => {
    const fetchMock = stubBoards({});
    const res = response();

    await oddsApi({ method: 'GET', query }, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('warns about unknown values while still serving the known ones', async () => {
    stubBoards({ 'football/nfl': board([boardEvent()]) });
    const res = response();

    await oddsApi({ method: 'GET', query: { sports: 'football,cricket', leagues: 'nfl,soccer/nope.1' } }, res);

    const payload = payloadOf(res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(payload.matches).toHaveLength(1);
    expect(payload.warnings.join('|')).toContain('cricket');
    expect(payload.warnings.join('|')).toContain('soccer/nope.1');
  });

  it('degrades per board: one failed upstream still serves the rest', async () => {
    stubBoards({
      'football/nfl': new Response('boom', { status: 500 }),
      'basketball/nba': board([boardEvent({ id: 'ok', home: 'Lakers', away: 'Celtics' })]),
    });
    const res = response();

    await oddsApi({ method: 'GET', query: { leagues: 'nfl,nba' } }, res);

    const payload = payloadOf(res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(payload.success).toBe(true);
    expect(payload.matches.map((m: any) => m.event_id)).toEqual(['ok']);
    expect(payload.leagues).toEqual(['basketball/nba']);
    expect(payload.warnings.join('|')).toContain('football/nfl');
  });

  it('returns success:false with 200 when no board carries odds', async () => {
    stubBoards({ 'football/nfl': new Response('boom', { status: 500 }) });
    const res = response();

    await oddsApi({ method: 'GET', query: { leagues: 'nfl' } }, res);

    const payload = payloadOf(res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(payload.success).toBe(false);
    expect(payload.matches).toEqual([]);
  });

  it('collapses repeat reads of the same slate into one upstream round', async () => {
    const fetchMock = stubBoards({ 'football/nfl': board([boardEvent()]) });
    const query = { leagues: 'nfl' };

    await oddsApi({ method: 'GET', query }, response());
    const second = response();
    await oddsApi({ method: 'GET', query }, second);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.status).toHaveBeenCalledWith(200);
    expect(payloadOf(second).matches).toHaveLength(1);
  });

  it('rejects non-GET/POST methods', async () => {
    const res = response();
    await oddsApi({ method: 'PUT', query: {} }, res);
    expect(res.status).toHaveBeenCalledWith(405);
    expect(res.setHeader).toHaveBeenCalledWith('Allow', 'GET, POST');
  });
});
