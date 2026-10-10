import { describe, expect, it } from 'vitest';
import type { NewsArticle } from '@/app/data/sportsData';
import { TOP_CLUB_HUBS, resolveTeamHub, teamNewsPath } from '@/app/data/teamHubs';
import { articlesForTeam, containsPhrase, hasTeamTag, otherTeamHubs } from './teamNews';

/** The two registry entry points fans search for most. */
const ARSENAL = resolveTeamHub('arsenal')!;
const SPURS = resolveTeamHub('tottenham-hotspur')!;

function article(overrides: Partial<NewsArticle> & { id: number; title: string }): NewsArticle {
  return {
    excerpt: 'Summary text for the story.',
    image: '',
    category: 'Premier League',
    author: 'ESPN',
    time: 'an hour ago',
    readTime: '2 min read',
    ...overrides,
  };
}

describe('team hub registry', () => {
  it('covers the top Premier League clubs with ESPN team ids and crests', () => {
    expect(TOP_CLUB_HUBS.map((t) => t.slug)).toEqual([
      'arsenal',
      'chelsea',
      'liverpool',
      'manchester-city',
      'manchester-united',
      'tottenham-hotspur',
    ]);
    for (const hub of TOP_CLUB_HUBS) {
      expect(hub.espnTeamId).toMatch(/^\d+$/);
      expect(hub.crest).toContain(hub.espnTeamId);
      expect(hub.keywords.length).toBeGreaterThan(0);
    }
  });

  it('resolves slugs case-insensitively and rejects unknown clubs', () => {
    expect(resolveTeamHub('Arsenal')?.name).toBe('Arsenal');
    expect(resolveTeamHub('manchester-united')?.name).toBe('Manchester United');
    // real-madrid is a covered hub now; unknown slugs still reject.
    expect(resolveTeamHub('real-madrid')?.name).toBe('Real Madrid');
    expect(resolveTeamHub('river-plate')).toBeNull();
    expect(resolveTeamHub(undefined)).toBeNull();
  });

  it('builds shareable page URLs', () => {
    expect(teamNewsPath('arsenal')).toBe('/team/arsenal');
    expect(teamNewsPath('manchester-united')).toBe('/team/manchester-united');
  });
});

describe('containsPhrase', () => {
  it('matches whole words only, case-insensitively', () => {
    expect(containsPhrase('Arsenal win again', 'arsenal')).toBe(true);
    expect(containsPhrase('arsenalisation of the squad', 'arsenal')).toBe(false);
    expect(containsPhrase('MAN UTD draw at home', 'man utd')).toBe(true);
    expect(containsPhrase('man utdroid', 'man utd')).toBe(false);
  });
});

describe('articlesForTeam', () => {
  it('picks up live stories by provider team tag', () => {
    const tagged = article({
      id: 1,
      title: 'Transfer rumours: striker search continues',
      teamTags: [
        { id: '359', name: 'Arsenal' },
        { id: '364', name: 'Liverpool' },
      ],
    });
    const unrelated = article({ id: 2, title: 'Match report', teamTags: [{ id: '363', name: 'Chelsea' }] });

    expect(articlesForTeam([tagged, unrelated], ARSENAL)).toEqual([tagged]);
    expect(articlesForTeam([tagged, unrelated], resolveTeamHub('liverpool')!)).toEqual([tagged]);
    expect(articlesForTeam([tagged, unrelated], resolveTeamHub('chelsea')!)).toEqual([unrelated]);
  });

  it('falls back to club keywords for untagged soccer stories', () => {
    const story = article({ id: 3, title: 'Arsenal held at the Emirates', category: 'General' });
    expect(articlesForTeam([story], ARSENAL)).toEqual([story]);
    expect(hasTeamTag(story, ARSENAL)).toBe(false);
  });

  it('never keyword-matches basketball stories — "Spurs" there is San Antonio', () => {
    const nbaSpurs = article({
      id: 4,
      title: 'Spurs edge Lakers in overtime',
      sport: 'basketball',
      category: 'NBA',
    });
    expect(articlesForTeam([nbaSpurs], SPURS)).toEqual([]);
  });

  it('keeps tag matches even on stories from other sports', () => {
    // The provider tag is authoritative regardless of the sport bucket.
    const tagged = article({
      id: 5,
      title: 'International duty watch',
      sport: 'basketball',
      teamTags: [{ id: '367', name: 'Tottenham Hotspur' }],
    });
    expect(articlesForTeam([tagged], SPURS)).toEqual([tagged]);
  });

  it('preserves feed order and ignores stories with no claim to the club', () => {
    const first = article({ id: 6, title: 'Arsenal tactical preview', teamTags: [{ id: '359', name: 'Arsenal' }] });
    const second = article({ id: 7, title: 'Gunners train before kickoff' });
    const other = article({ id: 8, title: 'Chelsea strengthen midfield', teamTags: [{ id: '363', name: 'Chelsea' }] });

    expect(articlesForTeam([first, other, second], ARSENAL)).toEqual([first, second]);
  });

  it('handles articles that carry no team tags at all', () => {
    const plain = article({ id: 9, title: 'League-wide broadcast update' });
    expect(articlesForTeam([plain], ARSENAL)).toEqual([]);
  });
});

describe('otherTeamHubs', () => {
  it('lists every hub except the current club', () => {
    const rest = otherTeamHubs('arsenal', TOP_CLUB_HUBS);
    expect(rest).toHaveLength(TOP_CLUB_HUBS.length - 1);
    expect(rest.every((hub) => hub.slug !== 'arsenal')).toBe(true);
  });
});
