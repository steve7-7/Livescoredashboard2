import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearSecondOpinionCaches,
  compareOpinion,
  favoriteOf,
  fetchEspnSecondOpinion,
  resolveEventRef,
  resolvePickOutcome,
} from './espnSecondOpinion';

const KICKOFF = '2026-10-20T19:00:00.000Z';

function boardEvent(home: string, away: string, id = '704624') {
  return {
    id,
    competitions: [
      {
        id,
        competitors: [
          { homeAway: 'home', team: { displayName: home, shortDisplayName: home, abbreviation: home.slice(0, 3).toUpperCase() } },
          { homeAway: 'away', team: { displayName: away, shortDisplayName: away, abbreviation: away.slice(0, 3).toUpperCase() } },
        ],
      },
    ],
  };
}

/** URL router: boards per `dates` stamp, predictor/probabilities payloads. */
function stubUpstream(opts: {
  boards?: Record<string, unknown>;
  predictor?: unknown;
  probabilities?: unknown;
}) {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (url: string) => {
    calls.push(url);
    if (url.includes('/scoreboard')) {
      const stamp = new URL(url, 'http://localhost').searchParams.get('dates') ?? '';
      const events = opts.boards?.[stamp] ?? [];
      return new Response(JSON.stringify({ events }));
    }
    if (url.includes('/predictor')) return new Response(JSON.stringify(opts.predictor ?? {}));
    if (url.includes('/probabilities')) return new Response(JSON.stringify(opts.probabilities ?? {}));
    throw new Error(`unexpected upstream call: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

beforeEach(() => {
  clearSecondOpinionCaches();
  vi.unstubAllGlobals();
});

describe('fetchEspnSecondOpinion', () => {
  it('resolves an exact fixture and reads the predictor', async () => {
    const { calls } = stubUpstream({
      boards: { 20261020: [boardEvent('Arsenal', 'Chelsea')] },
      predictor: {
        homeTeam: { id: '12', winChance: 58 },
        awayTeam: { id: '34', winChance: 20 },
        tie: { chance: 22 },
      },
    });

    const opinion = await fetchEspnSecondOpinion({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Premier League',
      date: KICKOFF,
    });

    expect(opinion).toEqual({ home: 58, draw: 22, away: 20, favorite: 'home', source: 'predictor', eventId: '704624' });
    expect(calls[0]).toContain('site/v2/sports/soccer/eng.1/scoreboard');
    expect(calls[0]).toContain('dates=20261020');
    expect(calls[1]).toContain('v2/sports/soccer/leagues/eng.1/events/704624/competitions/704624/predictor');
    expect(calls[1]).toContain('host=core');
  });

  it('makes no request when the league is unknown to ESPN', async () => {
    const { fetchMock } = stubUpstream({});
    const opinion = await fetchEspnSecondOpinion({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Martian Premier Division',
      date: KICKOFF,
    });
    expect(opinion).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('makes no request for an unparseable kickoff', async () => {
    const { fetchMock } = stubUpstream({});
    const opinion = await fetchEspnSecondOpinion({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Premier League',
      date: 'not-a-date',
    });
    expect(opinion).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('checks neighbouring days when the kickoff board misses', async () => {
    const { calls } = stubUpstream({
      boards: { 20261019: [boardEvent('Arsenal', 'Chelsea')] },
      predictor: { homeWinPercentage: 60, awayWinPercentage: 40 },
    });

    const opinion = await fetchEspnSecondOpinion({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Premier League',
      date: KICKOFF,
    });

    expect(opinion?.favorite).toBe('home');
    const stamps = calls.filter((c) => c.includes('/scoreboard')).map((c) => c.match(/dates=(\d+)/)?.[1]);
    expect(stamps).toEqual(['20261020', '20261019']);
  });

  it('returns null when the fixture is on none of the boards', async () => {
    const { calls } = stubUpstream({ boards: { 20261020: [boardEvent('Liverpool', 'Everton')] } });
    const opinion = await fetchEspnSecondOpinion({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Premier League',
      date: KICKOFF,
    });
    expect(opinion).toBeNull();
    expect(calls.some((c) => c.includes('/predictor') || c.includes('/probabilities'))).toBe(false);
  });

  it('fuzzy-matches when ESPN spells a side differently', async () => {
    stubUpstream({
      boards: { 20261020: [boardEvent('Newcastle United', 'Tottenham Hotspur')] },
      predictor: { homeWinPercentage: 55, awayWinPercentage: 45 },
    });
    const opinion = await fetchEspnSecondOpinion({
      homeTeam: 'Newcastle',
      awayTeam: 'Tottenham Hotspur',
      league: 'Premier League',
      date: KICKOFF,
    });
    expect(opinion?.favorite).toBe('home');
  });

  it('resolves duplicate pairings to nothing instead of guessing a leg', async () => {
    const { calls } = stubUpstream({
      boards: { 20261020: [boardEvent('Arsenal', 'Chelsea', '704624'), boardEvent('Arsenal', 'Chelsea', '704625')] },
    });
    const opinion = await fetchEspnSecondOpinion({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Premier League',
      date: KICKOFF,
    });
    expect(opinion).toBeNull();
    expect(calls.some((c) => c.includes('/predictor') || c.includes('/probabilities'))).toBe(false);
  });

  it('falls back to probabilities when the predictor is empty', async () => {
    stubUpstream({
      boards: { 20261020: [boardEvent('Arsenal', 'Chelsea')] },
      predictor: {},
      probabilities: { homeWinPercentage: 45, tiePercentage: 27, awayWinPercentage: 28 },
    });
    const opinion = await fetchEspnSecondOpinion({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Premier League',
      date: KICKOFF,
    });
    expect(opinion).toEqual({ home: 45, draw: 27, away: 28, favorite: 'home', source: 'probabilities', eventId: '704624' });
  });

  it('returns null when neither read answers', async () => {
    stubUpstream({
      boards: { 20261020: [boardEvent('Arsenal', 'Chelsea')] },
      predictor: {},
      probabilities: {},
    });
    const opinion = await fetchEspnSecondOpinion({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Premier League',
      date: KICKOFF,
    });
    expect(opinion).toBeNull();
  });

  it('never calls the core API for non-numeric event ids', async () => {
    const { calls } = stubUpstream({
      boards: { 20261020: [boardEvent('Arsenal', 'Chelsea', 'abc')] },
    });
    const opinion = await fetchEspnSecondOpinion({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Premier League',
      date: KICKOFF,
    });
    expect(opinion).toBeNull();
    expect(calls.some((c) => c.includes('host=core'))).toBe(false);
  });

  it('shares one board fetch across fixtures on the same league and day', async () => {
    const { calls } = stubUpstream({
      boards: {
        20261020: [boardEvent('Arsenal', 'Chelsea'), boardEvent('Liverpool', 'Everton', '704626')],
      },
      predictor: { homeWinPercentage: 50, awayWinPercentage: 50 },
    });
    await Promise.all([
      fetchEspnSecondOpinion({ homeTeam: 'Arsenal', awayTeam: 'Chelsea', league: 'Premier League', date: KICKOFF }),
      fetchEspnSecondOpinion({ homeTeam: 'Liverpool', awayTeam: 'Everton', league: 'Premier League', date: KICKOFF }),
    ]);
    expect(calls.filter((c) => c.includes('/scoreboard'))).toHaveLength(1);
  });

  it('never throws on upstream garbage', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    const opinion = await fetchEspnSecondOpinion({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Premier League',
      date: KICKOFF,
    });
    expect(opinion).toBeNull();
  });
});

describe('resolvePickOutcome', () => {
  it.each([
    ['1', 'Arsenal win', 'home'],
    ['X', 'Draw', 'draw'],
    ['2', 'Chelsea win', 'away'],
    ['x', 'Draw', 'draw'],
  ])('maps classic code %s to %s', (code, label, outcome) => {
    expect(resolvePickOutcome(code, label, 'Arsenal', 'Chelsea')).toBe(outcome);
  });

  it.each([
    ['Arsenal win', 'home'],
    ['Chelsea win', 'away'],
    ['Draw', 'draw'],
    ['Full-time draw', 'draw'],
  ])('reads codeless labels by naming exactly one side: %s', (label, outcome) => {
    expect(resolvePickOutcome(undefined, label, 'Arsenal', 'Chelsea')).toBe(outcome);
  });

  it.each([
    ['1X', 'Arsenal or draw'],
    ['X2', 'Chelsea or draw'],
    ['12', 'Arsenal or Chelsea'],
    ['over_2.5', 'Over 2.5 goals'],
    ['btts_yes', 'Both teams to score'],
    ['', ''],
  ])('returns null for multi-outcome or scoreless markets: %s', (code, label) => {
    expect(resolvePickOutcome(code || undefined, label, 'Arsenal', 'Chelsea')).toBeNull();
  });
});

describe('favoriteOf / compareOpinion', () => {
  it('picks the argmax and breaks ties to null', () => {
    expect(favoriteOf({ home: 58, draw: 22, away: 20 })).toBe('home');
    expect(favoriteOf({ home: 20, draw: 27, away: 53 })).toBe('away');
    expect(favoriteOf({ home: null, draw: 60, away: 40 })).toBe('draw');
    expect(favoriteOf({ home: 50, draw: null, away: 50 })).toBeNull();
    expect(favoriteOf({ home: null, draw: null, away: null })).toBeNull();
  });

  it('compares only when both sides name a favourite', () => {
    expect(compareOpinion({ favorite: 'home' }, 'home')).toBe(true);
    expect(compareOpinion({ favorite: 'away' }, 'home')).toBe(false);
    expect(compareOpinion({ favorite: 'home' }, null)).toBeNull();
    expect(compareOpinion({ favorite: null }, 'home')).toBeNull();
  });
});

describe('resolveEventRef', () => {
  it('names the exact fixture from the scoreboard', async () => {
    stubUpstream({ boards: { 20261020: [boardEvent('Arsenal', 'Chelsea', '704624')] } });

    await expect(
      resolveEventRef({
        homeTeam: 'Arsenal',
        awayTeam: 'Chelsea',
        league: 'Premier League',
        date: KICKOFF,
      }),
    ).resolves.toEqual({
      sport: 'soccer',
      league: 'eng.1',
      eventId: '704624',
      competitionId: '704624',
    });
  });

  it('returns nothing for a league ESPN does not carry', async () => {
    const { fetchMock } = stubUpstream({ boards: {} });
    await expect(
      resolveEventRef({
        homeTeam: 'Arsenal',
        awayTeam: 'Chelsea',
        league: 'Imaginary Super League',
        date: KICKOFF,
      }),
    ).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses an ambiguous pairing rather than picking a fixture', async () => {
    // Two legs of the same pairing share a board (postponed + rescheduled).
    stubUpstream({
      boards: { 20261020: [boardEvent('Arsenal', 'Chelsea', '1'), boardEvent('Arsenal', 'Chelsea', '2')] },
    });

    await expect(
      resolveEventRef({
        homeTeam: 'Arsenal',
        awayTeam: 'Chelsea',
        league: 'Premier League',
        date: KICKOFF,
      }),
    ).resolves.toBeNull();
  });

  it('returns nothing for an unparseable kickoff', async () => {
    stubUpstream({ boards: { 20261020: [boardEvent('Arsenal', 'Chelsea')] } });
    await expect(
      resolveEventRef({
        homeTeam: 'Arsenal',
        awayTeam: 'Chelsea',
        league: 'Premier League',
        date: 'not a date',
      }),
    ).resolves.toBeNull();
  });
});
