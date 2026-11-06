import { describe, expect, it } from 'vitest';
import { centreDataFrom, competitionFor, leadersFrom, toCentreGame } from './sportCenterData';
import type { LiveMatch } from '@/app/data/sportsData';
const match: LiveMatch = { id: 123, sport: 'basketball', league: 'National Basketball Association', homeTeam: 'Boston Celtics', awayTeam: 'New York Knicks', homeScore: 84, awayScore: 79, status: 'live', time: 'Q3 4:32', homeAbbr: 'BOS', awayAbbr: 'NYK', homeColor: '', awayColor: '', kickoffAt: '2026-11-05T12:00:00Z' };
describe('centre feed mapping', () => {
  it('recognises the full NBA label without swallowing WNBA or G League', () => {
    expect(competitionFor('basketball', match.league).id).toBe('nba');
    expect(competitionFor('basketball', 'NBA G League').id).toBe('g-league');
    expect(competitionFor('basketball', 'WNBA').id).toBe('wnba');
  });
  it('preserves real scores, identity, clock and matchday', () => {
    expect(toCentreGame('basketball', match)).toMatchObject({ id: 123, homeScore: 84, awayScore: 79, status: 'LIVE', clock: 'Q3 4:32', dateKey: '2026-11-5' });
  });
  it('links provider fixtures using the league key and real event id, not a hashed board id', () => {
    expect(toCentreGame('basketball', {...match, espnEventId: '401999', espnLeagueSlug: 'basketball/nba'}).detailHref).toBe('/basketball/match/nba/401999/boston-celtics-vs-new-york-knicks?from=center');
    expect(toCentreGame('nfl', {...match, sport: 'football', espnEventId: '402000', espnLeagueSlug: 'football/nfl'}).detailHref).toBe('/nfl/match/nfl/402000/boston-celtics-vs-new-york-knicks?from=center');
    expect(toCentreGame('basketball', match).detailHref).toBeUndefined();
  });
  it.each([['EuroLeague','Europe'],['Liga ACB','Europe'],['BBL','Europe'],['Basketball Africa League','Africa'],['CBA','Asia'],['B.LEAGUE','Asia'],['PBA','Asia'],['NBL','Oceania'],['NBA','North America']])('preserves %s geography through competition mapping', (league, region) => {
    expect(centreDataFrom('basketball',[{...match,league}]).competitions[0].region).toBe(region);
  });
  it('never shows pregame zeroes as played scores', () => {
    expect(toCentreGame('basketball', { ...match, status: 'scheduled' }).homeScore).toBeNull();
  });
  it('keeps an empty live feed empty across all collections', () => {
    expect(centreDataFrom('basketball', [])).toMatchObject({ games: [], leaders: [], standings: [], competitions: [] });
  });
  it('labels NFL leaders as season totals, not averages', () => {
    expect(leadersFrom({ league: 'nfl', name: 'NFL', stat: 'passingYards', label: 'Pass yds', players: [{ name: 'Test Player', display: '3,678', team: 'Team', position: 'QB', headshot: null, team_logo: null }] }, 'nfl')[0]).toMatchObject({ value: '3,678', valueLabel: 'Total' });
  });
  it('derives headline counts only from returned games', () => {
    const data = centreDataFrom('basketball', [match]);
    expect(data.stats?.slice(0, 3).map(s => s.value)).toEqual(['1', '01', '1']);
  });
});
