import { describe, expect, it } from 'vitest';
import {
  deriveMatchAlerts,
  matchInvolvesFavorite,
  normalizeTeamName,
  formatAlertTime,
  nextFavoritesForMatch,
} from './matchAlerts';
import { LiveMatch } from '@/app/data/sportsData';

function match(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 1,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 0,
    awayScore: 0,
    time: "10'",
    status: 'live',
    homeColor: '#000',
    awayColor: '#000',
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    ...overrides,
  };
}

describe('matchInvolvesFavorite', () => {
  it('matches by normalized team name (case/whitespace insensitive)', () => {
    expect(matchInvolvesFavorite(match(), ['arsenal'])).toBe(true);
    expect(matchInvolvesFavorite(match(), ['  Arsenal  '])).toBe(true);
    expect(matchInvolvesFavorite(match(), ['Chelsea'])).toBe(true);
    expect(matchInvolvesFavorite(match(), ['Liverpool'])).toBe(false);
    expect(matchInvolvesFavorite(match(), [])).toBe(false);
  });
});

describe('normalizeTeamName', () => {
  it('lowercases and trims', () => {
    expect(normalizeTeamName('  Manchester City ')).toBe('manchester city');
  });
});

describe('deriveMatchAlerts', () => {
  it('emits a "live" alert when a followed match appears after baseline', () => {
    const current = [match({ id: 1, status: 'live' })];
    const alerts = deriveMatchAlerts([match({ id: 2 })], current, ['arsenal'], 1000);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].type).toBe('live');
    expect(alerts[0].title).toContain('Arsenal vs Chelsea');
  });

  it('treats the first snapshot as baseline (no live spam on load)', () => {
    const current = [match({ status: 'live' })];
    expect(deriveMatchAlerts([], current, ['arsenal'], 1000)).toHaveLength(0);
  });

  it('emits a "goal" alert when the score changes', () => {
    const prev = [match({ homeScore: 1, awayScore: 0 })];
    const current = [match({ homeScore: 2, awayScore: 0 })];
    const alerts = deriveMatchAlerts(prev, current, ['arsenal'], 2000);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].type).toBe('goal');
    expect(alerts[0].title).toContain('Arsenal scores');
    expect(alerts[0].title).toContain('2-0');
  });

  it('emits a "final" alert when the match finishes', () => {
    const prev = [match({ status: 'live', homeScore: 1, awayScore: 1 })];
    const current = [match({ status: 'final', homeScore: 1, awayScore: 1 })];
    const alerts = deriveMatchAlerts(prev, current, ['chelsea'], 3000);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].type).toBe('final');
    expect(alerts[0].title).toContain('Full time');
  });

  it('does not alert for teams that are not followed', () => {
    const prev = [match({ id: 9, homeTeam: 'Liverpool', awayTeam: 'Everton' })];
    const current = [match({ id: 9, homeTeam: 'Liverpool', awayTeam: 'Everton', homeScore: 3 })];
    expect(deriveMatchAlerts(prev, current, ['arsenal'], 4000)).toHaveLength(0);
  });

  it('emits at most one alert per match per snapshot', () => {
    const prev = [match({ homeScore: 0, awayScore: 0 })];
    const current = [match({ homeScore: 2, awayScore: 1, status: 'final' })];
    const alerts = deriveMatchAlerts(prev, current, ['arsenal'], 5000);
    expect(alerts).toHaveLength(1);
  });
});

describe('formatAlertTime', () => {
  it('formats relative time buckets', () => {
    expect(formatAlertTime(5000, 5000 + 30_000)).toBe('Just now');
    expect(formatAlertTime(5000, 5000 + 5 * 60_000)).toBe('5m ago');
    expect(formatAlertTime(5000, 5000 + 3 * 3600_000)).toBe('3h ago');
    expect(formatAlertTime(5000, 5000 + 2 * 86400_000)).toBe('2d ago');
  });
});

describe('nextFavoritesForMatch', () => {
  it('follows both teams when the match is not followed', () => {
    const next = nextFavoritesForMatch(['Liverpool'], match({ homeTeam: 'Arsenal', awayTeam: 'Chelsea' }));
    expect(next).toEqual(['Liverpool', 'Arsenal', 'Chelsea']);
  });

  it('unfollows both teams when the match is followed', () => {
    const next = nextFavoritesForMatch(['Liverpool', 'Arsenal', 'Chelsea'], match({ homeTeam: 'Arsenal', awayTeam: 'Chelsea' }));
    expect(next).toEqual(['Liverpool']);
  });

  it('does not duplicate a team when home === away', () => {
    const next = nextFavoritesForMatch([], match({ homeTeam: 'Djokovic', awayTeam: 'Djokovic' }));
    expect(next).toEqual(['Djokovic']);
  });

  it('keeps a followed team when only one side is followed', () => {
    const next = nextFavoritesForMatch(['Arsenal'], match({ homeTeam: 'Arsenal', awayTeam: 'Chelsea' }));
    expect(next).toEqual([]);
  });
});
