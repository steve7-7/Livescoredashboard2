import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearLeagueMetaCache } from './espnLeagueMeta';
import { clearTeamsCache } from './espnTeams';
import { clearScorersCache, fetchTopScorers, idFromRef, parseShortLine } from './espnScorers';

afterEach(() => {
  vi.unstubAllGlobals();
  clearScorersCache();
  clearLeagueMetaCache();
  clearTeamsCache();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('idFromRef / parseShortLine', () => {
  it('extracts ids from core-API refs', () => {
    expect(
      idFromRef('http://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/seasons/2026/athletes/253989?lang=en', 'athletes'),
    ).toBe('253989');
    expect(idFromRef('http://x/teams/382?lang=en', 'teams')).toBe('382');
    expect(idFromRef('garbage', 'athletes')).toBe('');
  });

  it('parses the matches/assists shorthand', () => {
    expect(parseShortLine('M: 4, G: 4: A: 0')).toEqual({ matches: 4, assists: 0 });
    expect(parseShortLine('n/a')).toEqual({});
  });
});

describe('fetchTopScorers', () => {
  const ref = { sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' };

  function stubAll() {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/soccer/leagues/eng.1&')) {
          return json({ displayName: 'Premier League', season: { year: 2026 } });
        }
        if (url.includes('/leaders')) {
          return json({
            categories: [
              {
                name: 'goalsLeaders',
                leaders: [
                  {
                    value: 4,
                    shortDisplayValue: 'M: 4, G: 4: A: 0',
                    athlete: { $ref: 'http://sports.core.api.espn.com/v2/sports/soccer/athletes/253989?lang=en' },
                    team: { $ref: 'http://sports.core.api.espn.com/v2/sports/soccer/teams/382?lang=en' },
                  },
                  {
                    value: 3,
                    shortDisplayValue: 'M: 5, G: 3: A: 3',
                    athlete: { $ref: 'http://sports.core.api.espn.com/v2/sports/soccer/athletes/132659?lang=en' },
                    team: { $ref: 'http://sports.core.api.espn.com/v2/sports/soccer/teams/331?lang=en' },
                  },
                ],
              },
            ],
          });
        }
        if (url.includes('/athletes/253989')) return json({ displayName: 'Erling Haaland' });
        if (url.includes('/athletes/132659')) return json({ fullName: 'João Pedro' });
        if (url.includes('/teams')) {
          return json({
            sports: [
              {
                leagues: [
                  {
                    teams: [
                      { team: { id: '382', displayName: 'Manchester City', shortDisplayName: 'Man City', logos: [{ href: 'https://x/382.png' }] } },
                      { team: { id: '331', displayName: 'Brighton & Hove Albion', shortDisplayName: 'Brighton', logos: [{ href: 'https://x/331.png' }] } },
                    ],
                  },
                ],
              },
            ],
          });
        }
        return new Response('miss', { status: 404 });
      });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('joins leaders, athlete names, and team crests', async () => {
    stubAll();
    const rows = await fetchTopScorers(ref, 10);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      rank: 1,
      name: 'Erling Haaland',
      athleteId: '253989',
      team: 'Man City',
      teamLogo: 'https://x/382.png',
      goals: 4,
      assists: 0,
      matches: 4,
    });
    expect(rows[0].headshot).toBe('https://a.espncdn.com/i/headshots/soccer/players/full/253989.png');
    expect(rows[1]).toMatchObject({ name: 'João Pedro', goals: 3, assists: 3 });
  });

  it('deduplicates simultaneous requests and returns the requested row limits', async () => {
    const fetchMock = stubAll();
    const [topOne, topTen] = await Promise.all([
      fetchTopScorers(ref, 1),
      fetchTopScorers(ref, 10),
    ]);
    expect(topOne).toHaveLength(1);
    expect(topTen).toHaveLength(2);
    expect(fetchMock.mock.calls.filter(([input]) => String(input).includes('/leaders'))).toHaveLength(1);
  });

  it('drops leaders whose athlete lookup fails', async () => {
    stubAll();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/soccer/leagues/eng.1&')) return json({ season: { year: 2026 } });
        if (url.includes('/leaders')) {
          return json({
            categories: [
              {
                name: 'goalsLeaders',
                leaders: [
                  {
                    value: 4,
                    athlete: { $ref: 'http://x/athletes/1?lang=en' },
                    team: { $ref: 'http://x/teams/382?lang=en' },
                  },
                ],
              },
            ],
          });
        }
        return new Response('miss', { status: 404 });
      }),
    );
    // Teams lookup fails too — athlete name missing means the row is dropped.
    expect(await fetchTopScorers(ref, 10)).toEqual([]);
  });

  it('returns [] when the leaders endpoint is missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes('/soccer/leagues/eng.1&')
          ? json({ season: { year: 2026 } })
          : new Response('x', { status: 404 }),
      ),
    );
    expect(await fetchTopScorers(ref, 5)).toEqual([]);
  });
});
