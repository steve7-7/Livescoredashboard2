import { describe, expect, it } from 'vitest';
import {
  articleReaderPath,
  articleSport,
  liveMatches,
  matchPath,
  newsArticles,
  seedArticleBody,
  upcomingMatches,
} from './sportsData';

/**
 * Integrity of the demo fallback.
 *
 * The live API is unreachable or out of quota often enough that this seed is
 * what a lot of visitors actually see, so a malformed seed is a real bug rather
 * than a cosmetic one. The specific failure this guards against: the seed used
 * to carry `time: 'Final'` alongside `status: 'final'`, `time: '72''` with no
 * `minute` field, and no dates at all — so the fallback could not demonstrate
 * the very states the live path had to render.
 */

describe('demo live matches', () => {
  it('covers every lifecycle state, so the fallback exercises them all', () => {
    const statuses = new Set(liveMatches.map((m) => m.status));
    expect(statuses).toContain('live');
    expect(statuses).toContain('halftime');
    expect(statuses).toContain('final');
    expect(statuses).toContain('scheduled');
  });

  it('gives every match a kickoff timestamp', () => {
    for (const match of liveMatches) {
      expect(match.kickoffAt, `${match.homeTeam} vs ${match.awayTeam}`).toBeTruthy();
      expect(Number.isNaN(new Date(match.kickoffAt!).getTime())).toBe(false);
    }
  });

  it('uses FT and no minute for finished matches', () => {
    for (const match of liveMatches.filter((m) => m.status === 'final')) {
      expect(match.time, match.homeTeam).toBe('FT');
      expect(match.minute, match.homeTeam).toBeUndefined();
    }
  });

  it('uses HT and no minute for matches at half time', () => {
    for (const match of liveMatches.filter((m) => m.status === 'halftime')) {
      expect(match.time, match.homeTeam).toBe('HT');
      expect(match.minute, match.homeTeam).toBeUndefined();
    }
  });

  it('gives every in-play match a readable clock', () => {
    for (const match of liveMatches.filter((m) => m.status === 'live')) {
      expect(match.time, match.homeTeam).toBeTruthy();
      expect(match.time, match.homeTeam).not.toBe('LIVE');
      // A minute, if present, is the same thing the card shows.
      if (match.minute) expect(match.time).toBe(match.minute);
    }
  });

  it('never gives a fixture a score, a minute, or a zero clock', () => {
    for (const match of liveMatches.filter((m) => m.status === 'scheduled')) {
      expect(match.homeScore, match.homeTeam).toBe(0);
      expect(match.awayScore, match.homeTeam).toBe(0);
      expect(match.minute, match.homeTeam).toBeUndefined();
      expect(match.time, match.homeTeam).not.toMatch(/^0+'?$/);
      expect(match.time, match.homeTeam).not.toBe('FT');
    }
  });

  it('gives a scheduled match a kickoff in the future', () => {
    for (const match of liveMatches.filter((m) => m.status === 'scheduled')) {
      expect(new Date(match.kickoffAt!).getTime(), match.homeTeam).toBeGreaterThan(Date.now());
    }
  });

  it('gives a finished match a kickoff in the past', () => {
    for (const match of liveMatches.filter((m) => m.status === 'final')) {
      expect(new Date(match.kickoffAt!).getTime(), match.homeTeam).toBeLessThan(Date.now());
    }
  });

  it('gives every demo article a full on-site body', () => {
    for (const article of newsArticles) {
      const body = article.body ?? seedArticleBody(article.id);
      expect(body, article.title).toBeTruthy();
      expect(body!.length, article.title).toBeGreaterThanOrEqual(3);
    }
  });

  it('classifies articles into sports for the reader', () => {
    expect(articleSport({ leagueCode: 'NBA' } as never)).toBe('basketball');
    expect(articleSport({ leagueCode: 'EPL' } as never)).toBe('soccer');
    expect(articleSport({ category: 'NHL' } as never)).toBe('hockey');
    expect(articleSport({ category: 'Something Else' } as never)).toBeNull();
  });

  it('builds reader URLs with a sport hint for scoped fetching', () => {
    expect(articleReaderPath({ id: 5, category: 'Tennis' } as never)).toBe(
      '/sports-news/5?sport=tennis',
    );
    expect(articleReaderPath({ id: 99, category: 'Something Else' } as never)).toBe(
      '/sports-news/99',
    );
  });

  it('builds match-centre URLs from numeric or string ids', () => {
    expect(matchPath(3)).toBe('/match/3');
    expect(matchPath('740000')).toBe('/match/740000');
  });

  it('keeps the upcoming-fixtures seed free of scores', () => {
    // `UpcomingMatch` has no score fields at all — this is the type-level
    // guarantee, asserted so a future edit cannot quietly add one.
    for (const fixture of upcomingMatches) {
      expect('homeScore' in fixture).toBe(false);
      expect(fixture.date, fixture.homeTeam).toBeTruthy();
      expect(fixture.time, fixture.homeTeam).toBeTruthy();
    }
  });
});
