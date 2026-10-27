// League marks: which page gets which crest on its social card.
//
// The rules worth pinning are the ones that would put the WRONG competition on
// a page: a shared route must refuse to pick a winner, and the mark must be the
// same file the dashboard rail renders rather than a second logo URL.

import { describe, expect, it } from 'vitest';
import { LEAGUE_MARKS_BY_PATH, leagueMarkForPath } from './leagueMarks';
import { POPULAR_LEAGUES } from './popularLeagues';
import { absoluteImageUrl } from '@/utils/siteUrl';

describe('leagueMarkForPath', () => {
  it('gives each single-league page that league mark', () => {
    const expected: [string, string][] = [
      ['/nfl-scores', 'NFL'],
      ['/nba-scores', 'NBA'],
      ['/mlb-scores', 'MLB'],
      ['/nhl-scores', 'NHL'],
      ['/tennis-scores', 'ATP Tour'],
      ['/golf-scores', 'PGA Tour'],
      ['/mma-scores', 'UFC'],
      ['/f1-scores', 'Formula 1'],
      ['/premier-league-live-scores', 'Premier League'],
    ];

    for (const [path, name] of expected) {
      expect(leagueMarkForPath(path)?.name, `${path} mark`).toBe(name);
    }
  });

  it('uses the same logo file the dashboard rail renders', () => {
    // A second copy of these URLs would be free to drift from what visitors see.
    for (const league of POPULAR_LEAGUES) {
      const mark = leagueMarkForPath(league.href);
      if (!mark) continue;
      expect(mark.image).toBe(league.logo);
    }
  });

  it('refuses to pick a winner for a page several leagues share', () => {
    // /football-live-scores is the href of La Liga, Serie A and Bundesliga at
    // once. Picking one would caption the page with the wrong competition.
    const claimants = POPULAR_LEAGUES.filter((league) => league.href === '/football-live-scores');
    expect(claimants.length).toBeGreaterThan(1);
    expect(leagueMarkForPath('/football-live-scores')).toBeNull();
  });

  it('gives the table page the same league as its scores page', () => {
    expect(leagueMarkForPath('/premier-league-table')).toEqual(
      leagueMarkForPath('/premier-league-live-scores'),
    );
  });

  it('has no mark for pages that are not about one league', () => {
    for (const path of ['/', '/matches', '/predictions', '/team/arsenal', '/nba-scores-live']) {
      expect(leagueMarkForPath(path), `${path} should have no mark`).toBeNull();
    }
  });

  it('ignores a trailing slash, like the router does', () => {
    expect(leagueMarkForPath('/nfl-scores/')).toEqual(leagueMarkForPath('/nfl-scores'));
  });

  it('never hands out an empty image', () => {
    for (const [path, mark] of Object.entries(LEAGUE_MARKS_BY_PATH)) {
      expect(mark.image, `${path} image`).toMatch(/^(https?:\/\/|\/)/);
      expect(mark.name.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('absoluteImageUrl', () => {
  const origin = 'https://example.test';

  it('leaves an already-absolute image alone', () => {
    // The bug this prevents: https://sitehttps://a.espncdn.com/…
    const cdn = 'https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png';
    expect(absoluteImageUrl(cdn, origin)).toBe(cdn);
  });

  it('prefixes a site-relative image', () => {
    expect(absoluteImageUrl('/league-logos/atp-tour.png', origin)).toBe(
      'https://example.test/league-logos/atp-tour.png',
    );
    expect(absoluteImageUrl('league-logos/atp-tour.png', origin)).toBe(
      'https://example.test/league-logos/atp-tour.png',
    );
  });

  it('does not double the slash when the origin has a trailing one', () => {
    expect(absoluteImageUrl('/og-image.png', 'https://example.test/')).toBe(
      'https://example.test/og-image.png',
    );
  });

  it('resolves every registry mark to an absolute URL', () => {
    for (const mark of Object.values(LEAGUE_MARKS_BY_PATH)) {
      expect(absoluteImageUrl(mark.image, origin)).toMatch(/^https:\/\//);
    }
  });
});
