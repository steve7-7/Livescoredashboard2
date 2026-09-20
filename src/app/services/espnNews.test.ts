import { describe, expect, it, vi, afterEach } from 'vitest';
import { fetchEspnNews, ESPN_NEWS_LEAGUES } from './espnNews';

function mockLeagueResponse(slug: string, articles: unknown[]) {
  return JSON.stringify({
    header: `${slug} news`,
    articles,
  });
}

const makeArticle = (id: number, headline: string, published: string, leagueSlug = 'eng.1') => ({
  id,
  headline,
  description: `${headline} — short description.`,
  published,
  lastModified: published,
  type: 'Headline',
  images: [{ url: `https://cdn.example/img-${id}.jpg` }],
  categories: [{ type: 'league', league: { description: leagueSlug.toUpperCase() } }],
  links: { web: { href: `https://www.espn.com/soccer/story/_/id/${id}` } },
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchEspnNews', () => {
  it('fans out to every configured league slug', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      calls.push(String(input));
      return Promise.resolve(
        new Response(mockLeagueResponse('any', [makeArticle(1, 'Story', new Date().toISOString())]), {
          headers: { 'Content-Type': 'application/json' },
        })
      );
    });

    await fetchEspnNews();
    for (const league of ESPN_NEWS_LEAGUES) {
      expect(calls.some((u) => u.includes(`/soccer/${league.slug}/news`))).toBe(true);
    }
  });

  it('dedupes articles by ESPN id and sorts newest-first', async () => {
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/eng.1/')) {
        return Promise.resolve(
          new Response(
            mockLeagueResponse('eng.1', [
              makeArticle(100, 'Old shared story', '2026-09-19T10:00:00Z', 'eng.1'),
              makeArticle(101, 'EPL-only story', '2026-09-19T15:00:00Z', 'eng.1'),
            ]),
            { headers: { 'Content-Type': 'application/json' } }
          )
        );
      }
      if (url.includes('/uefa.champions/')) {
        return Promise.resolve(
          new Response(
            mockLeagueResponse('uefa.champions', [
              // Same id as the EPL story — should dedupe.
              makeArticle(100, 'Old shared story', '2026-09-19T10:00:00Z', 'uefa.champions'),
              makeArticle(200, 'Brand new UCL story', '2026-09-19T20:00:00Z', 'uefa.champions'),
            ]),
            { headers: { 'Content-Type': 'application/json' } }
          )
        );
      }
      return Promise.resolve(new Response(mockLeagueResponse('other', []), { headers: { 'Content-Type': 'application/json' } }));
    });

    const { articles } = await fetchEspnNews();
    const ids = articles.map((a) => a.id);
    expect(ids).toEqual([200, 101, 100]);
    expect(articles.length).toBe(3);
    // ESPN cards surface a clickable URL.
    expect(articles[0].url).toMatch(/espn\.com/);
    // Read time is derived from excerpt length and always present.
    for (const a of articles) {
      expect(a.readTime).toMatch(/min read/);
    }
  });

  it('returns empty articles (not a thrown error) when every league fails', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    const { articles, leaguesServed } = await fetchEspnNews();
    expect(articles).toEqual([]);
    expect(leaguesServed).toBe(0);
  });
});
