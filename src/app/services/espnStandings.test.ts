import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearStandingsCache, fetchLeagueTable, parseTable } from './espnStandings';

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
    expect(seenUrl).toContain('/apis/v2/sports/soccer/eng.1/standings');
  });

  it('resolves null on HTTP failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 404 })));
    expect(await fetchLeagueTable(ref)).toBeNull();
  });
});
