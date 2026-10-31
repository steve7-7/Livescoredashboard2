import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildTeamIndex,
  clearTeamsCache,
  fetchLeagueTeams,
  lookupTeam,
  resolveTeamEntries,
} from './espnTeams';

afterEach(() => {
  vi.unstubAllGlobals();
  clearTeamsCache();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function teamEntry(overrides: Record<string, unknown> = {}) {
  return {
    team: {
      id: '359',
      displayName: 'Arsenal',
      shortDisplayName: 'Arsenal',
      nickname: 'Gunners',
      abbreviation: 'ARS',
      color: 'EF0107',
      logos: [{ href: 'https://a.espncdn.com/i/teamlogos/soccer/500/359.png' }],
      ...overrides,
    },
  };
}

function teamsPayload(entries: unknown[]) {
  return { sports: [{ leagues: [{ teams: entries }] }] };
}

describe('fetchLeagueTeams', () => {
  it('parses the site-API directory shape', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json(
          teamsPayload([
            teamEntry(),
            teamEntry({
              id: '363',
              displayName: 'Chelsea',
              shortDisplayName: 'Chelsea',
              nickname: 'Blues',
              abbreviation: 'CHE',
              color: '034694',
              logos: [{ href: 'https://a.espncdn.com/i/teamlogos/soccer/500/363.png' }],
            }),
          ]),
        ),
      ),
    );

    const teams = await fetchLeagueTeams('soccer', 'eng.1');
    expect(teams).toEqual([
      {
        id: '359',
        name: 'Arsenal',
        shortName: 'Arsenal',
        abbr: 'ARS',
        logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/359.png',
        color: '#EF0107',
      },
      {
        id: '363',
        name: 'Chelsea',
        shortName: 'Chelsea',
        abbr: 'CHE',
        logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/363.png',
        color: '#034694',
      },
    ]);
  });

  it('caches successes for the session', async () => {
    const fetchMock = vi.fn(async () => json(teamsPayload([teamEntry()])));
    vi.stubGlobal('fetch', fetchMock);
    await fetchLeagueTeams('soccer', 'eng.1');
    await fetchLeagueTeams('soccer', 'eng.1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('resolves [] on failure without pinning it for the session', async () => {
    // A cached `[]` used to survive every later call, so one bad moment left
    // the whole app on initials badges until a reload — and a reload during the
    // same outage re-failed. The failure is now remembered for 30s (to collapse
    // a burst), then retried.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-01T00:00:00Z'));
    const failing = vi.fn(async () => new Response('x', { status: 404 }));
    vi.stubGlobal('fetch', failing);

    expect(await fetchLeagueTeams('soccer', 'nope.9')).toEqual([]);
    expect(await fetchLeagueTeams('soccer', 'nope.9')).toEqual([]);
    // Both calls inside the backoff window — one upstream attempt.
    expect(failing).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date('2026-11-01T00:00:31Z'));
    expect(await fetchLeagueTeams('soccer', 'nope.9')).toEqual([]);
    expect(failing).toHaveBeenCalledTimes(2);

    vi.useRealTimers();
  });
});

describe('lookupTeam', () => {
  const index = buildTeamIndex([
    { id: '360', name: 'Manchester United', shortName: 'Man United', abbr: 'MUN', logo: 'u.png' },
    { id: '382', name: 'Manchester City', shortName: 'Man City', abbr: 'MCI', logo: 'c.png' },
    { id: '21', name: 'Bayern Munich', shortName: 'Bayern', abbr: 'BAY', logo: 'b.png' },
  ]);

  it('matches exact names, short names, and abbreviations', () => {
    expect(lookupTeam(index, 'Manchester United')?.id).toBe('360');
    expect(lookupTeam(index, 'Man City')?.id).toBe('382');
    expect(lookupTeam(index, 'BAY')?.id).toBe('21');
  });

  it('tolerates provider spelling differences', () => {
    expect(lookupTeam(index, 'Man United')?.id).toBe('360');
    expect(lookupTeam(index, 'FC Bayern')?.id).toBe('21');
    expect(lookupTeam(index, 'manchester united fc')?.id).toBe('360');
  });

  it('returns null for unknown or empty names', () => {
    expect(lookupTeam(index, 'Wrexham')).toBeNull();
    expect(lookupTeam(index, '')).toBeNull();
    // Single shared words must not fuzzy-match ("United" alone is ambiguous).
    expect(lookupTeam(index, 'United')).toBeNull();
  });
});

describe('resolveTeamEntries', () => {
  it('fans out across leagues and maps only the hits', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/eng.1/teams')) return json(teamsPayload([teamEntry()]));
        return json(teamsPayload([]));
      }),
    );

    const hits = await resolveTeamEntries(
      ['Arsenal', 'Real Madrid'],
      [
        { sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' },
        { sportPath: 'soccer', slug: 'esp.1', label: 'La Liga' },
      ],
    );
    expect(hits.get('Arsenal')?.id).toBe('359');
    expect(hits.has('Real Madrid')).toBe(false);
  });
});
