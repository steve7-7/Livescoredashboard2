// `/api/leaders` — the one server function every leaders table reads.
//
// What is locked here:
//
//   • the sport path comes from the league, so a request cannot steer the
//     function at an arbitrary ESPN path;
//   • football asks ESPN's football leaders endpoint, not basketball's;
//   · a stat the league does not publish falls back to that league's own first
//     stat instead of borrowing another sport's numbers;
//   · `available` lists only stats the payload actually carried, so the UI can
//     offer tabs that lead somewhere.

import { afterEach, describe, expect, it, vi } from 'vitest';
import leagueLeaders from '../../../api/leaders/index';

function response() {
  const res = {
    code: 0,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    status(code: number) {
      res.code = code;
      return res;
    },
    setHeader(name: string, value: string) {
      res.headers[name] = value;
      return res;
    },
    json(payload: unknown) {
      res.body = payload;
      return res;
    },
  };
  return res;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** The payload shape ESPN returns, trimmed to the fields the function reads. */
function leadersPayload(categories: Array<{ name: string; abbreviation?: string; players: string[] }>) {
  return {
    leaders: {
      id: '0',
      name: 'TOTAL',
      categories: categories.map((category) => ({
        name: category.name,
        displayName: category.name,
        abbreviation: category.abbreviation ?? 'YDS',
        leaders: category.players.map((name, index) => ({
          displayValue: String(2000 - index * 100),
          value: 2000 - index * 100,
          athlete: {
            displayName: name,
            headshot: { href: `https://a.espncdn.com/i/headshots/nfl/players/full/${index}.png` },
            position: { abbreviation: 'QB' },
          },
          team: {
            displayName: 'Green Bay Packers',
            logos: [{ href: 'https://a.espncdn.com/i/teamlogos/nfl/500/gb.png' }],
          },
        })),
      })),
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('/api/leaders', () => {
  it('reads ESPN’s football leaders for the NFL', async () => {
    let seen = '';
    vi.stubGlobal('fetch', async (input: unknown) => {
      seen = String(input);
      return json(leadersPayload([{ name: 'passingYards', players: ['Jordan Love', 'Josh Allen'] }]));
    });

    const res = response();
    await leagueLeaders({ method: 'GET', query: { league: 'nfl', stat: 'passingYards', limit: '8' } }, res);

    expect(seen).toBe('https://site.api.espn.com/apis/site/v3/sports/football/nfl/leaders');
    const body = res.body as Record<string, any>;
    expect(res.code).toBe(200);
    expect(body.name).toBe('NFL');
    expect(body.sport).toBe('football');
    expect(body.stat).toBe('passingYards');
    expect(body.players[0]).toMatchObject({
      name: 'Jordan Love',
      position: 'QB',
      team: 'Green Bay Packers',
      display: '2000',
      headshot: 'https://a.espncdn.com/i/headshots/nfl/players/full/0.png',
      team_logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/gb.png',
    });
  });

  it('still reads basketball for the NBA, on the basketball path', async () => {
    let seen = '';
    vi.stubGlobal('fetch', async (input: unknown) => {
      seen = String(input);
      return json(leadersPayload([{ name: 'pointsPerGame', abbreviation: 'PPG', players: ['Luka Doncic'] }]));
    });

    const res = response();
    await leagueLeaders({ method: 'GET', query: { league: 'nba', stat: 'points' } }, res);

    expect(seen).toBe('https://site.api.espn.com/apis/site/v3/sports/basketball/nba/leaders');
    const body = res.body as Record<string, any>;
    expect(body.sport).toBe('basketball');
    expect(body.label).toBe('PPG');
    expect(body.players[0].name).toBe('Luka Doncic');
  });

  it('falls back to the league’s own first stat when asked for another sport’s', async () => {
    // `points` is not an NFL stat. The answer must be the NFL's passing yards,
    // never a borrowed basketball table.
    vi.stubGlobal('fetch', async () =>
      json(leadersPayload([{ name: 'passingYards', players: ['Jordan Love'] }])),
    );

    const res = response();
    await leagueLeaders({ method: 'GET', query: { league: 'nfl', stat: 'points' } }, res);

    const body = res.body as Record<string, any>;
    expect(body.stat).toBe('passingYards');
    expect(body.players[0].name).toBe('Jordan Love');
  });

  it('reports which stats the payload carried, so the UI offers no dead tab', async () => {
    vi.stubGlobal('fetch', async () =>
      json(
        leadersPayload([
          { name: 'passingYards', players: ['Jordan Love'] },
          { name: 'receivingYards', players: ['Amon-Ra St. Brown'] },
          { name: 'sacks', abbreviation: 'SACKS', players: ['Micah Parsons'] },
        ]),
      ),
    );

    const res = response();
    await leagueLeaders({ method: 'GET', query: { league: 'nfl', stat: 'passingYards' } }, res);

    const body = res.body as Record<string, any>;
    expect(body.available).toEqual(['passingYards', 'receivingYards', 'sacks']);
    // Rushing never appeared, so it is not offered.
    expect(body.available).not.toContain('rushingYards');
  });

  it('answers empty — not with another league — when a category is missing', async () => {
    vi.stubGlobal('fetch', async () => json(leadersPayload([{ name: 'rushingYards', players: ['Saquon Barkley'] }])));

    const res = response();
    await leagueLeaders({ method: 'GET', query: { league: 'nfl', stat: 'passingYards' } }, res);

    const body = res.body as Record<string, any>;
    expect(res.code).toBe(200);
    expect(body.players).toEqual([]);
    expect(body.available).toEqual(['rushingYards']);
  });

  it('answers empty rather than failing when ESPN is down', async () => {
    vi.stubGlobal('fetch', async () => new Response('nope', { status: 503 }));

    const res = response();
    await leagueLeaders({ method: 'GET', query: { league: 'nfl', stat: 'passingYards' } }, res);

    const body = res.body as Record<string, any>;
    expect(res.code).toBe(200);
    expect(body.players).toEqual([]);
    expect(body.name).toBe('NFL');
  });

  it('rejects anything but GET', async () => {
    const res = response();
    await leagueLeaders({ method: 'POST', query: { league: 'nfl' } }, res);

    expect(res.code).toBe(405);
    expect(res.headers.Allow).toBe('GET');
  });

  it('never lets the client pick the upstream path', async () => {
    // An unknown league name is ignored, not interpolated into the URL.
    let seen = '';
    vi.stubGlobal('fetch', async (input: unknown) => {
      seen = String(input);
      return json(leadersPayload([]));
    });

    const res = response();
    await leagueLeaders({ method: 'GET', query: { league: '../../evil', stat: 'points' } }, res);

    expect(seen).toBe('https://site.api.espn.com/apis/site/v3/sports/basketball/nba/leaders');
    expect((res.body as Record<string, any>).league).toBe('nba');
  });
});
