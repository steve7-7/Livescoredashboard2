import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchEspnNews, ESPN_NEWS_LEAGUES } from './espnNews';
import { espnStoryUrl, fetchTransferStories, isTransferStory } from './espnTransfers';

vi.mock('./espnNews', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./espnNews')>()),
  fetchEspnNews: vi.fn(),
}));

const fetchNewsMock = vi.mocked(fetchEspnNews);

afterEach(() => {
  vi.clearAllMocks();
});

describe('isTransferStory', () => {
  it('spots transfer language in headlines and excerpts', () => {
    expect(isTransferStory('Arsenal agree £80m deal for striker', '')).toBe(true);
    expect(isTransferStory('Sesko completes loan move', '')).toBe(true);
    expect(isTransferStory('Here we go: defender joins Madrid', '')).toBe(true);
    expect(isTransferStory('Keeper runs down his contract', '')).toBe(true);
    expect(isTransferStory('Match report', 'The winger was outstanding throughout')).toBe(false);
  });

  it('rejects bare fragments that appear in ordinary prose', () => {
    expect(isTransferStory('A sign of things to come for United', '')).toBe(false);
    expect(isTransferStory('City deal with injury crisis', '')).toBe(false);
    expect(isTransferStory('Midfielder joins Madrid', '')).toBe(true);
    expect(isTransferStory('Title race joins the run-in', '')).toBe(false);
  });
});

describe('espnStoryUrl', () => {
  it('only accepts HTTPS links on ESPN domains', () => {
    expect(espnStoryUrl('https://www.espn.com/soccer/story/1')).toBe('https://www.espn.com/soccer/story/1');
    expect(espnStoryUrl('javascript:alert(1)')).toBeNull();
    expect(espnStoryUrl('http://espn.com/story/1')).toBeNull();
    expect(espnStoryUrl('https://espn.com.evil.test/story/1')).toBeNull();
    expect(espnStoryUrl('/story/1')).toBeNull();
  });
});

describe('fetchTransferStories', () => {
  it('filters the news wire to transfer stories and caps the count', async () => {
    fetchNewsMock.mockResolvedValue({
      articles: [
        {
          id: 1,
          title: 'Chelsea sign £60m forward',
          excerpt: 'Done deal confirmed',
          image: 'https://img/1.jpg',
          category: 'Premier League',
          author: 'ESPN',
          time: '2h ago',
          readTime: '1 min read',
          url: 'https://www.espn.com/story/1',
          league: 'Premier League',
        },
        {
          id: 2,
          title: 'Tactical analysis: the high press',
          excerpt: 'How pressing shapes the title race',
          image: '',
          category: 'Premier League',
          author: 'ESPN',
          time: '3h ago',
          readTime: '4 min read',
        },
      ],
      leaguesServed: 6,
    });

    const stories = await fetchTransferStories(8);
    expect(fetchNewsMock).toHaveBeenCalledWith(undefined, ESPN_NEWS_LEAGUES, { limit: 60 });
    expect(stories).toHaveLength(1);
    expect(stories[0]).toMatchObject({
      id: 'espn-transfer-1',
      headline: 'Chelsea sign £60m forward',
      link: 'https://www.espn.com/story/1',
      league: 'Premier League',
    });
  });

  it('resolves [] when the wire fails', async () => {
    fetchNewsMock.mockRejectedValue(new Error('down'));
    expect(await fetchTransferStories()).toEqual([]);
  });
});
