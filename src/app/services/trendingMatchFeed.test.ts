import { describe, expect, it } from 'vitest';
import {
  parseTrendingScoreboard,
  selectTrendingMatches,
  TRENDING_LEAGUES,
  type TrendingMatch,
} from './trendingMatchFeed';

const soccer = TRENDING_LEAGUES[0];
function event(id: number, state: string, kickoffAt: string, homeScore?: string, awayScore?: string) {
  return {
    id: String(id), date: kickoffAt,
    competitions: [{ date: kickoffAt, status: { displayClock: "68'", type: { state, shortDetail: "68'" } },
      competitors: [
        { homeAway: 'away', team: { displayName: 'Chelsea', abbreviation: 'CHE' }, score: awayScore },
        { homeAway: 'home', team: { displayName: 'Arsenal', abbreviation: 'ARS' }, score: homeScore },
      ],
    }],
  };
}
const now = Date.parse('2026-09-25T12:00:00Z');
const after = new Date(now + 2 * 60 * 60_000).toISOString();

function match(id: number, status: TrendingMatch['status'], homeScore: number | null,
  awayScore: number | null, kickoffAt = after): TrendingMatch {
  return {
    id, sport: 'soccer', league: 'Premier League', homeTeam: `Home ${id}`,
    awayTeam: 'Away', homeAbbr: 'HOM', awayAbbr: 'AWA', status,
    homeScore, awayScore, time: status === 'live' ? "70'" : status === 'final' ? 'FT' : '',
    kickoffAt, espnEventId: String(id), espnLeagueSlug: 'soccer/eng.1',
  };
}

describe('ESPN trending match feed', () => {
  it('uses the scoreboard status and actual scores, never inventing a pre-game 0:0', () => {
    const live = event(1, 'in', after, '2', '1');
    const scheduled = event(2, 'pre', after);
    const finished = event(3, 'post', after, '3', '0');
    const rows = parseTrendingScoreboard({ events: [live, scheduled, finished] }, soccer);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      id: 1, status: 'live', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
      homeScore: 2, awayScore: 1, time: "68'", espnLeagueSlug: 'soccer/eng.1',
    });
    expect(rows[1]).toMatchObject({ status: 'scheduled', homeScore: null, awayScore: null, time: '' });
    expect(rows[2]).toMatchObject({ status: 'final', homeScore: 3, awayScore: 0, time: 'FT' });
  });

  it('filters invalid events rather than manufacturing teams, states, or match IDs', () => {
    const broken = { ...event(4, 'in', after), competitions: [{ competitors: [{ homeAway: 'away', team: { displayName: 'Chelsea' } }] }] };
    const invalid = { ...event(5, 'paused', after), id: 'NaN' };
    const missingScore = event(6, 'in', after);
    const canceled = event(7, 'post', after, '0', '0');
    Object.assign(canceled.competitions[0].status.type, { name: 'STATUS_CANCELED' });
    expect(parseTrendingScoreboard({ events: [broken, invalid, missingScore, canceled, null, {}] }, soccer)).toEqual([]);
    expect(parseTrendingScoreboard({}, soccer)).toEqual([]);
  });

  it('ranks live close games first, deduplicates, and excludes stale finals/far fixtures', () => {
    const close = match(1, 'live', 2, 2);
    const wide = match(2, 'live', 4, 0);
    const upcoming = match(3, 'scheduled', null, null);
    const staleFinal = match(4, 'final', 1, 0, new Date(now - 3 * 86_400_000).toISOString());
    const farFixture = match(5, 'scheduled', null, null, new Date(now + 8 * 86_400_000).toISOString());
    const selected = selectTrendingMatches([[wide, upcoming, staleFinal], [close, close, farFixture]], now, 8);
    expect(selected.selection).toBe('live');
    expect(selected.matches.map((row) => row.id)).toEqual([1, 2, 3]);
  });

  it('says upcoming, recent, or empty when there is no game in play', () => {
    expect(selectTrendingMatches([[match(1, 'scheduled', null, null)]], now).selection).toBe('upcoming');
    expect(selectTrendingMatches([[match(2, 'final', 2, 1, new Date(now - 3600_000).toISOString())]], now).selection).toBe('recent');
    expect(selectTrendingMatches([], now)).toEqual({ matches: [], selection: 'empty' });
  });
});
