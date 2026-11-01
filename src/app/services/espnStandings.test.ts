import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearStandingsCache,
  fetchLeagueTable,
  parseTable,
  parseConferenceTables,
  fetchConferenceTables,
  fetchLeagueGroups,
  parseGroups,
} from './espnStandings';

afterEach(() => {
  vi.unstubAllGlobals();
  clearStandingsCache();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function entry(overrides: Record<string, unknown> = {}) {
  return {
    team: {
      displayName: 'Manchester City',
      shortDisplayName: 'Man City',
      abbreviation: 'MNC',
      logos: [{ href: 'https://a.espncdn.com/i/teamlogos/soccer/500/382.png' }],
    },
    note: { color: '#81D6AC', description: 'Champions League', rank: 1 },
    stats: [
      { name: 'gamesPlayed', value: 5 },
      { name: 'wins', value: 5 },
      { name: 'ties', value: 0 },
      { name: 'losses', value: 0 },
      { name: 'pointsFor', value: 13 },
      { name: 'pointsAgainst', value: 5 },
      { name: 'pointDifferential', value: 8 },
      { name: 'points', value: 15 },
      { name: 'rank', value: 1 },
    ],
    ...overrides,
  };
}

const PAYLOAD = {
  children: [
    {
      abbreviation: '2026-2027',
      name: '2026-27 English Premier League',
      standings: {
        entries: [
          entry(),
          entry({
            team: {
              displayName: 'Arsenal',
              shortDisplayName: 'Arsenal',
              abbreviation: 'ARS',
              logos: [{ href: 'https://a.espncdn.com/i/teamlogos/soccer/500/359.png' }],
            },
            note: { color: '#81D6AC', description: 'Champions League', rank: 2 },
            stats: [
              { name: 'gamesPlayed', value: 5 },
              { name: 'wins', value: 4 },
              { name: 'ties', value: 0 },
              { name: 'losses', value: 1 },
              { name: 'pointsFor', value: 8 },
              { name: 'pointsAgainst', value: 4 },
              { name: 'pointDifferential', value: 4 },
              { name: 'points', value: 12 },
              { name: 'rank', value: 2 },
            ],
          }),
        ],
      },
    },
  ],
};

describe('parseTable', () => {
  it('maps v2 standings entries to rows with zones', () => {
    const table = parseTable(PAYLOAD, 'Premier League');
    expect(table?.seasonLabel).toBe('2026-2027');
    expect(table?.rows).toHaveLength(2);
    expect(table?.rows[0]).toMatchObject({
      rank: 1,
      team: 'Manchester City',
      shortName: 'Man City',
      abbr: 'MNC',
      played: 5,
      won: 5,
      drawn: 0,
      lost: 0,
      gf: 13,
      ga: 5,
      gd: 8,
      points: 15,
      zone: 'Champions League',
      zoneColor: '#81D6AC',
    });
    expect(table?.rows[0].logo).toContain('382.png');
  });

  it('sorts by rank and tolerates missing zones', () => {
    const table = parseTable(
      {
        children: [
          {
            name: 'X',
            standings: {
              entries: [
                entry({ note: undefined, stats: [{ name: 'rank', value: 2 }] }),
                entry({ note: undefined, stats: [{ name: 'rank', value: 1 }] }),
              ],
            },
          },
        ],
      },
      'X',
    );
    expect(table?.rows.map((r) => r.rank)).toEqual([1, 2]);
    expect(table?.rows[0].zone).toBeUndefined();
  });

  it('returns null for empty payloads', () => {
    expect(parseTable({}, 'X')).toBeNull();
    expect(parseTable({ children: [] }, 'X')).toBeNull();
    expect(parseTable({ children: [{ standings: { entries: [] } }] }, 'X')).toBeNull();
  });

  it('parses the root-level college hockey shape with OT losses', () => {
    // NCAA boards answer WITHOUT children[] — the table sits at the root,
    // stat names vary in case (`OTLosses` here, `otLosses` on the NHL), and
    // there is no rank stat, so entry order stands.
    const table = parseTable(
      {
        name: "NCAA Women's Hockey",
        abbreviation: 'CWHOC',
        standings: {
          seasonDisplayName: '2024-25',
          entries: [
            {
              team: {
                displayName: 'Cornell Big Red',
                shortDisplayName: 'Cornell',
                abbreviation: 'COR',
                logos: [{ href: 'https://a.espncdn.com/i/teamlogos/ncaa/500/172.png' }],
              },
              stats: [
                { name: 'OTLosses', value: 1 },
                { name: 'gamesPlayed', value: 33 },
                { name: 'wins', value: 24 },
                { name: 'ties', value: 5 },
                { name: 'losses', value: 4 },
                { name: 'pointsFor', value: 90 },
                { name: 'pointsAgainst', value: 40 },
                { name: 'pointDifferential', value: 50 },
                { name: 'points', value: 53 },
              ],
            },
          ],
        },
      },
      'NCAA W Hockey',
    );
    expect(table?.seasonLabel).toBe('2024-25');
    expect(table?.rows[0]).toMatchObject({
      rank: 1,
      team: 'Cornell Big Red',
      played: 33,
      won: 24,
      drawn: 5,
      lost: 4,
      otl: 1,
      gf: 90,
      ga: 40,
      gd: 50,
      points: 53,
    });
  });

  it('leaves otl undefined for leagues without the stat (soccer)', () => {
    const table = parseTable(PAYLOAD, 'Premier League');
    expect(table?.rows[0].otl).toBeUndefined();
  });
});

describe('fetchLeagueTable', () => {
  const ref = { sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' };

  it('fetches the v2 standings endpoint and caches briefly', async () => {
    let seenUrl = '';
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      seenUrl = String(input);
      return json(PAYLOAD);
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchLeagueTable(ref);
    const second = await fetchLeagueTable(ref);
    expect(first?.rows).toHaveLength(2);
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(seenUrl).toContain('/api/espn?path=v2/sports/soccer/eng.1/standings');
  });

  it('resolves null on HTTP failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 404 })));
    expect(await fetchLeagueTable(ref)).toBeNull();
  });
});

describe('parseConferenceTables (roadmap 2.3)', () => {
  const conference = (name: string, team: string) => ({
    name,
    abbreviation: name.split(' ')[0].slice(0, 4),
    standings: {
      seasonDisplayName: '2026-27',
      entries: [
        {
          team: { displayName: team, shortDisplayName: team, abbreviation: 'TST' },
          stats: [
            { name: 'rank', value: 1 },
            { name: 'gamesPlayed', value: 4 },
            { name: 'wins', value: 3 },
            { name: 'losses', value: 1 },
            { name: 'points', value: 6 },
            { name: 'pointsFor', value: 400 },
            { name: 'pointsAgainst', value: 380 },
            { name: 'pointDifferential', value: 20 },
          ],
        },
      ],
    },
  });

  it('returns one table per conference, in ESPN order', () => {
    const tables = parseConferenceTables(
      {
        children: [
          conference('Eastern Conference', 'Boston Celtics'),
          conference('Western Conference', 'Denver Nuggets'),
        ],
      },
      'NBA',
    );
    expect(tables?.groups.map((g) => g.name)).toEqual(['Eastern Conference', 'Western Conference']);
    expect(tables?.groups[1].table.rows[0].team).toBe('Denver Nuggets');
    expect(tables?.groups[0].table.seasonLabel).toBe('2026-27');
  });

  it('returns null for a single-table answer, so it is never read as a conference board', () => {
    expect(parseConferenceTables({ children: [conference('Eastern Conference', 'Boston Celtics')] }, 'NBA')).toBeNull();
    expect(parseConferenceTables({ standings: { entries: [] } }, 'NBA')).toBeNull();
  });

  it('drops a conference with no rows and returns null if fewer than two remain', () => {
    expect(
      parseConferenceTables(
        {
          children: [
            conference('Eastern Conference', 'Boston Celtics'),
            { name: 'Western Conference', standings: { entries: [] } },
          ],
        },
        'NBA',
      ),
    ).toBeNull();
  });
});

describe('fetchConferenceTables (roadmap 2.3)', () => {
  const ref = { sportPath: 'basketball', slug: 'nba', label: 'NBA' };
  const payload = {
    children: [
      { name: 'Eastern Conference', standings: { entries: [{ team: { displayName: 'Boston Celtics' }, stats: [{ name: 'wins', value: 3 }] }] } },
      { name: 'Western Conference', standings: { entries: [{ team: { displayName: 'Denver Nuggets' }, stats: [{ name: 'wins', value: 2 }] }] } },
    ],
  };

  it('fetches the NBA standings endpoint and caches briefly', async () => {
    let seenUrl = '';
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      seenUrl = String(input);
      return json(payload);
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchConferenceTables({ ...ref, slug: 'nba' });
    const second = await fetchConferenceTables({ ...ref, slug: 'nba' });
    expect(first?.groups).toHaveLength(2);
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(seenUrl).toContain('/api/espn?path=v2/sports/basketball/nba/standings');
  });

  it('resolves null on HTTP failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 503 })));
    expect(await fetchConferenceTables({ sportPath: 'basketball', slug: 'nba-unavailable', label: 'NBA' })).toBeNull();
  });
});

describe('parseGroups — a league table in whatever shape it publishes', () => {
  const entry = (team: string, stats: Array<{ name: string; value: number }>) => ({
    team: { displayName: team, shortDisplayName: team, abbreviation: team.slice(0, 3).toUpperCase() },
    stats,
  });
  const record = (wins: number, losses: number, extra: Array<{ name: string; value: number }> = []) => [
    { name: 'wins', value: wins },
    { name: 'losses', value: losses },
    ...extra,
  ];

  it('reads conferences when the feed splits the league (NBA)', () => {
    const groups = parseGroups(
      {
        children: [
          {
            name: 'Eastern Conference',
            standings: { seasonDisplayName: '2026-27', entries: [entry('Boston Celtics', record(7, 1))] },
          },
          {
            name: 'Western Conference',
            standings: { seasonDisplayName: '2026-27', entries: [entry('Denver Nuggets', record(6, 2))] },
          },
        ],
      },
      'NBA',
    );
    expect(groups?.map((group) => group.name)).toEqual(['Eastern Conference', 'Western Conference']);
  });

  it('merges a conference’s divisions when it has no table of its own (NFL)', () => {
    // The NFL shape: AFC/NFC hold divisions, and only the divisions carry a
    // table. Two 4-team divisions must not both start at rank 1.
    const division = (team: string, wins: number, losses: number) => ({
      standings: { entries: [entry(team, record(wins, losses))] },
    });
    const groups = parseGroups(
      {
        children: [
          {
            name: 'AFC',
            children: [
              { name: 'AFC East', ...division('Buffalo Bills', 7, 2) },
              { name: 'AFC West', ...division('Kansas City Chiefs', 8, 1) },
            ],
          },
          {
            name: 'NFC',
            children: [
              { name: 'NFC East', ...division('Philadelphia Eagles', 6, 3) },
              { name: 'NFC North', ...division('Detroit Lions', 7, 2) },
            ],
          },
        ],
      },
      'NFL',
    );

    expect(groups?.map((group) => group.name)).toEqual(['AFC', 'NFC']);
    const afc = groups![0].table.rows;
    // Best record first, and one continuous rank across the merged divisions.
    expect(afc.map((row) => row.team)).toEqual(['Kansas City Chiefs', 'Buffalo Bills']);
    expect(afc.map((row) => row.rank)).toEqual([1, 2]);
  });

  it('falls back to one table when the league has no conferences (WNBA)', () => {
    const groups = parseGroups(
      { children: [{ standings: { entries: [entry('Las Vegas Aces', record(9, 1))] } }] },
      'WNBA',
    );
    expect(groups).toEqual([
      expect.objectContaining({
        name: 'WNBA',
        table: expect.objectContaining({ rows: [expect.objectContaining({ team: 'Las Vegas Aces' })] }),
      }),
    ]);
  });

  it('returns null when there is no table to read', () => {
    expect(parseGroups({}, 'NFL')).toBeNull();
    expect(parseGroups(null, 'NFL')).toBeNull();
    expect(parseGroups({ children: [{ standings: { entries: [] } }] }, 'NFL')).toBeNull();
  });

  it('carries win percentage and games behind off the payload', () => {
    const groups = parseGroups(
      {
        children: [
          { name: 'East', standings: { entries: [entry('Boston Celtics', record(7, 1, [{ name: 'winPercent', value: 0.875 }, { name: 'gamesBehind', value: 0 }]))] } },
          { name: 'West', standings: { entries: [entry('Denver Nuggets', record(6, 2))] } },
        ],
      },
      'NBA',
    );
    expect(groups![0].table.rows[0].pct).toBe(0.875);
    expect(groups![0].table.rows[0].gb).toBe(0);
    // Absent in the feed → absent on the row, so the table can drop the column.
    expect(groups![1].table.rows[0].pct).toBeUndefined();
  });
});

describe('fetchLeagueGroups', () => {
  const ref = { sportPath: 'football', slug: 'nfl', label: 'NFL' };

  it('caches a table it managed to read', async () => {
    const fetchMock = vi.fn(async () => json({ children: [{ standings: { entries: [{ team: { displayName: 'Kansas City Chiefs' }, stats: [{ name: 'wins', value: 7 }] }] } }] }));
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchLeagueGroups(ref);
    const second = await fetchLeagueGroups(ref);
    expect(first?.[0].table.rows[0].team).toBe('Kansas City Chiefs');
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never caches a failure as an answer', async () => {
    // The bug this guards: `null` memoised for the session left the page saying
    // "table unavailable" long after ESPN recovered.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-01T00:00:00Z'));

    const failing = vi.fn(async () => new Response('boom', { status: 503 }));
    vi.stubGlobal('fetch', failing);

    expect(await fetchLeagueGroups({ sportPath: 'football', slug: 'nfl', label: 'NFL' })).toBeNull();
    // Inside the 30s backoff a burst still gets one upstream attempt.
    expect(await fetchLeagueGroups({ sportPath: 'football', slug: 'nfl', label: 'NFL' })).toBeNull();
    expect(failing).toHaveBeenCalledTimes(1);

    // After the backoff, the next read really tries again — and succeeds.
    vi.setSystemTime(new Date('2026-11-01T00:00:31Z'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json({ children: [{ standings: { entries: [{ team: { displayName: 'Detroit Lions' }, stats: [{ name: 'wins', value: 8 }] }] } }] }),
      ),
    );
    const recovered = await fetchLeagueGroups({ sportPath: 'football', slug: 'nfl', label: 'NFL' });
    expect(recovered?.[0].table.rows[0].team).toBe('Detroit Lions');

    vi.useRealTimers();
  });

  it('honours a deliberate retry inside the backoff window', async () => {
    // "Try again" is a visitor asking now. The 30s backoff collapses a burst of
    // background callers; it must not refuse that click and leave the section
    // looking broken for half a minute.
    const failing = vi.fn(async () => new Response('boom', { status: 503 }));
    vi.stubGlobal('fetch', failing);
    expect(await fetchLeagueGroups(ref)).toBeNull();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json({ children: [{ standings: { entries: [{ team: { displayName: 'Buffalo Bills' }, stats: [{ name: 'wins', value: 7 }] }] } }] }),
      ),
    );
    const retried = await fetchLeagueGroups(ref, { force: true });
    expect(retried?.[0].table.rows[0].team).toBe('Buffalo Bills');
  });
});
