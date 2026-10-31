import { describe, expect, it } from 'vitest';
import type { LiveMatch } from '@/app/data/sportsData';
import {
  buildMatchSearchText,
  filterMatchesBySearch,
  leagueAliases,
  matchesSearch,
  searchTokens,
} from './matchSearch';

function nflRow(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 401,
    sport: 'football',
    league: 'National Football League',
    homeTeam: 'Kansas City Chiefs',
    awayTeam: 'Buffalo Bills',
    homeScore: 24,
    awayScore: 21,
    time: 'Q3 8:42',
    status: 'live',
    homeColor: '#E31837',
    awayColor: '#00338D',
    homeAbbr: 'KC',
    awayAbbr: 'BUF',
    ...overrides,
  };
}

describe('leagueAliases', () => {
  it('gives the formal NFL label its short name', () => {
    // The feed stamps the formal name; nobody types it.
    expect(leagueAliases('National Football League')).toContain('nfl');
    expect(leagueAliases('NFL')).toContain('nfl');
  });

  it('does not leak the NFL alias onto college football', () => {
    const aliases = leagueAliases('College Football');
    expect(aliases).not.toContain('nfl');
    expect(aliases).toContain('ncaaf');
  });

  it('keeps the WNBA out of the NBA', () => {
    // "Women's National Basketball Association" contains the NBA's formal name.
    expect(leagueAliases("Women's National Basketball Association")).toEqual(['wnba', 'womens nba']);
    expect(leagueAliases('National Basketball Association')).toContain('nba');
    expect(leagueAliases('National Basketball Association')).not.toContain('wnba');
  });

  it('maps the soccer leagues visitors search by initialism', () => {
    expect(leagueAliases('English Premier League')).toContain('epl');
    expect(leagueAliases('UEFA Champions League')).toContain('ucl');
  });

  it('offers nothing for a label it does not know', () => {
    expect(leagueAliases('Some Regional Cup')).toEqual([]);
    expect(leagueAliases('')).toEqual([]);
  });
});

describe('searchTokens', () => {
  it('splits on any whitespace and lower-cases', () => {
    expect(searchTokens('  Kansas   CHIEFS ')).toEqual(['kansas', 'chiefs']);
  });

  it('has no tokens for an empty query', () => {
    expect(searchTokens('')).toEqual([]);
    expect(searchTokens(undefined)).toEqual([]);
    expect(searchTokens('   ')).toEqual([]);
  });
});

describe('matchesSearch', () => {
  it('finds the NFL by the word a visitor types', () => {
    expect(matchesSearch(nflRow(), 'nfl')).toBe(true);
  });

  it('finds a team by its abbreviation', () => {
    // `KC` only ever lived in `homeAbbr`, which the old filter never read.
    expect(matchesSearch(nflRow(), 'kc')).toBe(true);
    expect(matchesSearch(nflRow(), 'buf')).toBe(true);
  });

  it('requires every word of a multi-word query', () => {
    expect(matchesSearch(nflRow(), 'kansas chiefs')).toBe(true);
    expect(matchesSearch(nflRow(), 'chiefs kansas')).toBe(true);
    // Both words live in the row (one per side), and both sides play this
    // match — so "kansas bills" is a fair way to ask for this fixture.
    expect(matchesSearch(nflRow(), 'kansas bills')).toBe(true);
    // A word that is not in the row at all still fails, of course.
    expect(matchesSearch(nflRow(), 'kansas dolphins')).toBe(false);
  });

  it('matches everything when the query is empty', () => {
    expect(matchesSearch(nflRow(), '')).toBe(true);
  });

  it('does not match a rival competition through a shared word', () => {
    const soccer = nflRow({
      sport: 'soccer',
      league: 'Premier League',
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      homeAbbr: 'ARS',
      awayAbbr: 'CHE',
    });
    expect(matchesSearch(soccer, 'nfl')).toBe(false);
    expect(matchesSearch(soccer, 'epl')).toBe(true);
    // "football" finds both: it is the NFL's bucket here, and the sport the
    // rest of the world calls soccer. Naming both is honest; hiding one is not.
    expect(matchesSearch(soccer, 'football')).toBe(true);
  });
});

describe('buildMatchSearchText', () => {
  it('carries teams, abbreviations, the league and its short name', () => {
    const text = buildMatchSearchText(nflRow());
    for (const part of ['kansas city chiefs', 'buffalo bills', 'kc', 'buf', 'national football league', 'nfl']) {
      expect(text).toContain(part);
    }
  });

  it('skips fields the row does not carry', () => {
    const text = buildMatchSearchText({ homeTeam: 'A', awayTeam: 'B', league: 'C' });
    expect(text).toBe('a b c');
  });
});

describe('filterMatchesBySearch', () => {
  const rows = [
    nflRow({ id: 1 }),
    nflRow({ id: 2, league: 'College Football', homeTeam: 'Georgia Bulldogs', awayTeam: 'Alabama Crimson Tide', homeAbbr: 'UGA', awayAbbr: 'ALA' }),
    nflRow({ id: 3, sport: 'basketball', league: 'National Basketball Association', homeTeam: 'Boston Celtics', awayTeam: 'New York Knicks', homeAbbr: 'BOS', awayAbbr: 'NYK' }),
  ];

  it('returns every row for an empty query', () => {
    expect(filterMatchesBySearch(rows, '')).toHaveLength(3);
  });

  it('narrows to the competition the keyword names', () => {
    const nfl = filterMatchesBySearch(rows, 'nfl');
    expect(nfl.map((r) => r.id)).toEqual([1]);
  });

  it('narrows to a team', () => {
    expect(filterMatchesBySearch(rows, 'celtics').map((r) => r.id)).toEqual([3]);
    expect(filterMatchesBySearch(rows, 'uga').map((r) => r.id)).toEqual([2]);
  });

  it('keeps the source order', () => {
    expect(filterMatchesBySearch(rows, 'football').map((r) => r.id)).toEqual([1, 2]);
  });

  it('returns nothing when nothing matches', () => {
    expect(filterMatchesBySearch(rows, 'netball')).toEqual([]);
  });
});
