import { describe, expect, it } from 'vitest';
import {
  combineEspnVideoFeeds,
  isEspnClipApiUrl,
  isEspnClipPageUrl,
  parseEspnVideoFeed,
} from './espnVideoFeed';

const video = (id: number, published = '2026-09-25T10:00:00Z') => ({
  id,
  type: 'Media',
  headline: `Real clip ${id}`,
  description: 'Publisher description',
  published,
  images: [{ url: `https://a.espncdn.com/photo/${id}.jpg` }],
  links: {
    web: { href: `https://www.espn.com/video/clip/_/id/${id}` },
    api: { self: { href: `https://content.core.api.espn.com/v1/video/clips/${id}` } },
  },
  categories: [
    { type: 'league', league: { description: 'Premier League' } },
    { type: 'team', team: { shortDisplayName: 'Arsenal', description: 'Arsenal FC' } },
  ],
});

describe('ESPN highlights feed normalization', () => {
  it('extracts genuine clips and their ESPN thumbnail, source link, and teams', () => {
    const clips = parseEspnVideoFeed({ articles: [video(1)] }, 'eng.1', 'English football');
    expect(clips).toHaveLength(1);
    expect(clips[0]).toMatchObject({
      id: 'espn-eng.1-1', title: 'Real clip 1', leagueLabel: 'Premier League',
      teamLabels: ['Arsenal'], image: 'https://a.espncdn.com/photo/1.jpg',
      clipApiHref: 'https://content.core.api.espn.com/v1/video/clips/1',
    });
  });

  it('rejects text stories, unsafe clip links, and malformed news responses', () => {
    expect(parseEspnVideoFeed({}, 'eng.1', 'Premier League')).toEqual([]);
    const unsafe = { ...video(2), links: { web: { href: 'javascript:alert(1)' } } };
    const textStory = { ...video(3), type: 'Headline', links: { web: { href: 'https://www.espn.com/story/3' } } };
    expect(parseEspnVideoFeed({ articles: [unsafe, textStory, null, 'bad'] }, 'eng.1', 'Premier League')).toEqual([]);
    expect(isEspnClipPageUrl('https://espn.com/video/clip/_/id/5')).toBe(true);
    expect(isEspnClipPageUrl('https://espn.com.evil.test/video/5')).toBe(false);
    expect(isEspnClipApiUrl('https://content.core.api.espn.com/v1/video/clips/5')).toBe(true);
    expect(isEspnClipApiUrl('https://evil.test/v1/video/clips/5')).toBe(false);
  });

  it('sorts new clips first and removes the same video syndicated across leagues', () => {
    const first = parseEspnVideoFeed({ articles: [video(1)] }, 'eng.1', 'Premier League');
    const second = parseEspnVideoFeed({ articles: [video(2, '2026-09-25T11:00:00Z'), video(1)] }, 'esp.1', 'La Liga');
    expect(combineEspnVideoFeeds([first, second], 2).map((clip) => clip.id))
      .toEqual(['espn-esp.1-2', 'espn-eng.1-1']);
  });
});
