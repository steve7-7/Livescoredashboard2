import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  fetchEspnNews,
  ESPN_NEWS_ALL_FEEDS,
  ESPN_NEWS_LEAGUES,
  ESPN_NEWS_LEAGUES_BY_SPORT,
  ESPN_NEWS_SPORT_GROUPS,
  articleSportKey,
} from './espnNews';
import type { NewsArticle } from '@/app/data/sportsData';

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

describe('fetchEspnNews per-sport leagues', () => {
  it('polls one sport’s feeds when given a league subset', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      calls.push(String(input));
      return Promise.resolve(
        new Response(mockLeagueResponse('nba', [makeArticle(1, 'Story', new Date().toISOString())]), {
          headers: { 'Content-Type': 'application/json' },
        })
      );
    });

    const { articles, leaguesServed } = await fetchEspnNews(
      undefined,
      ESPN_NEWS_LEAGUES_BY_SPORT.basketball,
    );
    // Basketball polls three boards: NBA, WNBA and men's college basketball.
    expect(calls).toHaveLength(3);
    expect(calls[0]).toContain('/basketball/nba/news');
    expect(calls).toContainEqual(expect.stringContaining('/basketball/wnba/news'));
    expect(calls).toContainEqual(
      expect.stringContaining('/basketball/mens-college-basketball/news'),
    );
    // Every stub answers, so every board counts as served.
    expect(leaguesServed).toBe(3);
    expect(articles[0].league).toBe('NBA');
  });

  it('covers the basketball boards the match list also covers', () => {
    expect(ESPN_NEWS_LEAGUES_BY_SPORT.basketball.map((l) => l.path)).toEqual([
      'basketball/nba',
      'basketball/wnba',
      'basketball/mens-college-basketball',
    ]);
  });

  it('makes no requests for an empty league set', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const { articles, leaguesServed } = await fetchEspnNews(undefined, []);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(articles).toEqual([]);
    expect(leaguesServed).toBe(0);
  });

  it('covers every sport, tennis tours included', () => {
    for (const [sport, leagues] of Object.entries(ESPN_NEWS_LEAGUES_BY_SPORT)) {
      expect(leagues.length, sport).toBeGreaterThan(0);
    }
    expect(ESPN_NEWS_LEAGUES_BY_SPORT.tennis.map((l) => l.path)).toEqual([
      'tennis/atp',
      'tennis/wta',
    ]);
    // The default set is still the soccer set the dashboard relies on.
    expect(ESPN_NEWS_LEAGUES_BY_SPORT.soccer).toBe(ESPN_NEWS_LEAGUES);
  });
});

describe('sport groups (news-page chooser)', () => {
  it('spans every app sport plus the news-only sports', () => {
    expect(ESPN_NEWS_SPORT_GROUPS.map((g) => g.key)).toEqual([
      'soccer',
      'basketball',
      'football',
      'baseball',
      'hockey',
      'tennis',
      'golf',
      'mma',
      'motorsport',
    ]);
    // The app-sport groups reuse the per-sport section feeds, so a chip and
    // the sport's own page can never disagree about their sources.
    expect(ESPN_NEWS_SPORT_GROUPS[0].leagues).toBe(ESPN_NEWS_LEAGUES);
    // 6 soccer + 3 basketball + NFL + MLB + 3 hockey + 2 tennis + 2 golf + UFC + F1.
    expect(ESPN_NEWS_ALL_FEEDS).toHaveLength(20);
    expect(ESPN_NEWS_ALL_FEEDS.every((f) => typeof f.sport === 'string')).toBe(true);
    const paths = new Set(ESPN_NEWS_ALL_FEEDS.map((f) => f.path));
    for (const p of [
      'golf/pga',
      'golf/lpga',
      'mma/ufc',
      'racing/f1',
      'tennis/atp',
      'hockey/mens-college-hockey',
      'hockey/womens-college-hockey',
    ]) {
      expect(paths.has(p)).toBe(true);
    }
  });

  it('tags live articles with their sport group', async () => {
    vi.stubGlobal(
      'fetch',
      () =>
        Promise.resolve(
          new Response(
            mockLeagueResponse('ufc', [makeArticle(7, 'Title fight in Abu Dhabi', new Date().toISOString())]),
            { headers: { 'Content-Type': 'application/json' } },
          ),
        ),
    );
    const ufc = ESPN_NEWS_ALL_FEEDS.find((f) => f.path === 'mma/ufc')!;
    const { articles } = await fetchEspnNews(undefined, [ufc]);
    expect(articles).toHaveLength(1);
    expect(articles[0].sport).toBe('mma');
    expect(articleSportKey(articles[0])).toBe('mma');
  });

  it('extracts provider team tags for team-news pages', async () => {
    // Mirrors the shape ESPN sends: categories entries with type "team",
    // carrying both a top-level teamId and a nested team.id.
    const tagged = {
      ...makeArticle(42, 'Arsenal, Liverpool eye winger', new Date().toISOString()),
      categories: [
        { type: 'league', league: { description: 'English Premier League' } },
        { type: 'team', description: 'Liverpool', teamId: 364, team: { id: 364, description: 'Liverpool' } },
        { type: 'team', description: 'Arsenal', team: { id: 359, description: 'Arsenal' } },
      ],
    };
    vi.stubGlobal(
      'fetch',
      () =>
        Promise.resolve(
          new Response(mockLeagueResponse('eng.1', [tagged]), {
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
    );
    const epl = ESPN_NEWS_ALL_FEEDS.find((f) => f.slug === 'eng.1')!;
    const { articles } = await fetchEspnNews(undefined, [epl]);
    expect(articles).toHaveLength(1);
    expect(articles[0].teamTags).toEqual([
      { id: '364', name: 'Liverpool' },
      { id: '359', name: 'Arsenal' },
    ]);
  });

  it('resolves seed articles from their category label', () => {
    expect(articleSportKey({ category: 'UFC' } as NewsArticle)).toBe('mma');
    expect(articleSportKey({ category: 'F1' } as NewsArticle)).toBe('motorsport');
    expect(articleSportKey({ category: 'NBA' } as NewsArticle)).toBe('basketball');
    expect(articleSportKey({ category: 'Rugby' } as NewsArticle)).toBeNull();
  });

  it('spread mode keeps every feed alive under a tight cap', async () => {
    const flooded = Array.from({ length: 10 }, (_, i) =>
      makeArticle(100 + i, `EPL flood ${i}`, `2026-09-21T1${i % 6}:00:00Z`, 'eng.1'),
    );
    const lone = [makeArticle(500, 'LaLiga exclusive', '2026-09-01T10:00:00Z', 'esp.1')];
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes('/eng.1/') ? flooded : lone;
      return Promise.resolve(
        new Response(mockLeagueResponse('x', body), {
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    const feeds = [ESPN_NEWS_LEAGUES[0], ESPN_NEWS_LEAGUES[1]];
    // Plain recency cap: the flood eats the whole list.
    const plain = await fetchEspnNews(undefined, feeds, { limit: 2 });
    expect(plain.articles.map((a) => a.leagueCode)).toEqual(['EPL', 'EPL']);

    // Spread mode: each feed contributes its newest before the cap bites.
    const spread = await fetchEspnNews(undefined, feeds, { limit: 2, spread: true });
    const codes = spread.articles.map((a) => a.leagueCode).sort();
    expect(codes).toEqual(['EPL', 'LaLiga']);
  });
});
