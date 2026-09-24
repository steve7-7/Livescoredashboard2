import { describe, expect, it } from 'vitest';
import { parseSummary } from './espnSummary';

function fixture() {
  return {
    header: { competitions: [{ competitors: [
      { homeAway: 'away', team: { id: 'a', displayName: 'Away' }, score: '1' },
      { homeAway: 'home', team: { id: 'h', displayName: 'Home' }, score: '2' },
    ] }] },
    boxscore: { teams: [
      { team: { id: 'a' }, statistics: [{ name: 'possessionPct', displayValue: '40.5' }, { name: 'totalShots', displayValue: '0' }] },
      { team: { id: 'h' }, statistics: [{ name: 'possessionPct', displayValue: '59.5' }, { name: 'totalShots', displayValue: '12' }] },
    ] },
  };
}
describe('published ESPN statistics and lineups', () => {
  it('only presents season top scorers with published goal totals', () => {
    const raw = fixture();
    Object.assign(raw.header.competitions[0].competitors[1], { leaders: [{ name: 'goals', leaders: [
      { athlete: { displayName: 'Home leader' }, displayValue: '19' },
    ] }] });
    Object.assign(raw.header.competitions[0].competitors[0], { leaders: [{ name: 'goals', leaders: [
      { athlete: { displayName: 'Away leader' } },
    ] }] });
    const parsed = parseSummary(raw, '1', 'soccer/eng.1')!;
    expect(parsed.home.topScorer).toEqual({ name: 'Home leader', goals: 19 });
    expect(parsed.away.topScorer).toBeNull();
  });

  it('ignores non-text venue fields rather than showing [object Object]', () => {
    const raw = fixture();
    Object.assign(raw.header.competitions[0], { venue: { fullName: { name: 'Malformed' }, address: { city: 'Manchester' } } });
    const parsed = parseSummary(raw, '1', 'soccer/eng.1')!;
    expect(parsed.venue).toBeUndefined();
    expect(parsed.city).toBe('Manchester');
  });

  it('retains all published broadcast networks in the match summary', () => {
    const raw = fixture();
    Object.assign(raw.header.competitions[0], { broadcasts: [
      { names: ['ESPN', 'ABC'] }, { names: ['ESPN'], text: 'ESPN Deportes' },
    ] });
    expect(parseSummary(raw, '1', 'soccer/eng.1')?.broadcast).toBe('ESPN, ABC, ESPN Deportes');
  });

  it('attributes scorers only when their published team matches a competitor', () => {
    const raw = fixture();
    Object.assign(raw.header.competitions[0], { details: [
      { scoringPlay: true, team: { id: 'h' }, clock: { displayValue: "23'" }, athletesInvolved: [{ displayName: 'Home scorer' }] },
      { scoringPlay: true, team: { id: 'a' }, clock: { displayValue: "51'" }, athletesInvolved: [{ displayName: 'Away scorer' }] },
      { scoringPlay: true, clock: { displayValue: "60'" }, athletesInvolved: [{ displayName: 'Unknown side' }] },
    ] });
    const result = parseSummary(raw, '1', 'soccer/eng.1')!;
    expect(result.scorers.home.map((entry) => entry.name)).toEqual(['Home scorer']);
    expect(result.scorers.away.map((entry) => entry.name)).toEqual(['Away scorer']);
  });

  it('reads boxscore teams by team ID, not order, preserving percentages and real zeroes', () => {
    const result = parseSummary(fixture(), '1', 'soccer/eng.1')!;
    expect(result.home.stats?.possession).toBe(59.5);
    expect(result.away.stats?.shots).toBe(0);
    expect(result.home.stats?.corners).toBeNull();
    expect(result.teamStatistics).toEqual([
      { key: 'possessionPct', label: 'Possession', home: '59.5%', away: '40.5%' },
      { key: 'totalShots', label: 'Shots', home: '12', away: '0' },
    ]);
  });
  it('keeps header statistics as a fallback but prefers boxscore values', () => {
    const raw = fixture();
    Object.assign(raw.header.competitions[0].competitors[1], { statistics: [
      { name: 'totalShots', displayValue: '1' }, { name: 'wonCorners', displayValue: '3' },
    ] });
    const result = parseSummary(raw, '1', 'soccer/eng.1')!;
    expect(result.home.stats?.shots).toBe(12);
    expect(result.teamStatistics?.find(r => r.key === 'wonCorners')).toMatchObject({ home: '3', away: null });
  });
  it('preserves non-soccer boxscore stats including ratios and one-sided missing values', () => {
    const raw = fixture();
    raw.boxscore.teams[0].statistics = [{ name: 'fieldGoalsMade-fieldGoalsAttempted', displayValue: '38-82' }];
    raw.boxscore.teams[1].statistics = [{ name: 'rebounds', displayValue: '42' }];
    const result = parseSummary(raw, '1', 'basketball/nba')!;
    expect(result.hasSoccerStats).toBe(false);
    expect(result.teamStatistics).toContainEqual({ key: 'rebounds', label: 'Rebounds', home: '42', away: null });
    expect(result.teamStatistics?.find(r => r.key.startsWith('fieldGoals'))?.away).toBe('38-82');
  });
  it('ignores placeholders instead of converting them to zero', () => {
    const raw = fixture();
    raw.boxscore.teams.forEach(team => { team.statistics = [{ name: 'possessionPct', displayValue: '--' }]; });
    const result = parseSummary(raw, '1', 'soccer/eng.1')!;
    expect(result.teamStatistics).toEqual([]);
    expect(result.home.stats?.possession).toBeNull();
  });
  it('parses explicit soccer roster starters and bench players and preserves unknown shirt numbers', () => {
    const raw = { ...fixture(), rosters: [
      { team: { id: 'a' }, formation: '4-4-2', roster: [{ starter: true, athlete: { id: '2', displayName: 'Away Starter', jersey: '9' } }] },
      { team: { id: 'h' }, formation: '4-3-3', roster: [
        { starter: true, athlete: { id: '1', displayName: 'Home Starter' } },
        { starter: false, athlete: { id: '3', displayName: 'Home Bench', jersey: '12' } },
        { athlete: { id: '4', displayName: 'Unclassified Squad Player' } },
      ] },
    ] };
    const result = parseSummary(raw, '1', 'soccer/eng.1')!;
    expect(result.lineups?.home.formation).toBe('4-3-3');
    expect(result.lineups?.home.starters).toEqual([{ name: 'Home Starter', number: undefined, position: undefined }]);
    expect(result.lineups?.home.substitutes[0].name).toBe('Home Bench');
    expect(result.lineups?.away.starters[0].number).toBe(9);
  });
  it('reads boxscore athlete groups for basketball and deduplicates players', () => {
    const raw = fixture();
    const group = { athletes: [{ starter: true, athlete: { id: 'p1', displayName: 'NBA Starter', jersey: '0', position: { abbreviation: 'PG' } } }] };
    Object.assign(raw.boxscore, { players: [{ team: { id: 'h' }, statistics: [group, group] }] });
    const result = parseSummary(raw, '1', 'basketball/nba')!;
    expect(result.lineups?.home.starters).toEqual([{ name: 'NBA Starter', number: 0, position: 'PG' }]);
    expect(result.lineups?.away.starters).toEqual([]);
  });
  it('does not present an unclassified squad roster as a starting lineup', () => {
    const raw = { ...fixture(), rosters: [{ team: { id: 'h' }, roster: [{ athlete: { displayName: 'Squad Player' } }] }] };
    expect(parseSummary(raw, '1', 'soccer/eng.1')?.lineups).toBeNull();
  });
});
