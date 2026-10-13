import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveMatch } from '@/app/data/sportsData';
import { fetchEspnMatches } from '@/app/services/espnMatches';
import {
  clipsToVideos,
  espnRefFromId,
  fetchEspnFinishedMatches,
  fetchMatchEspnVideos,
  fetchMatchHighlightVideos,
  isDirectMediaUrl,
  liveMatchToFinished,
  mergeFinishedMatches,
  parseEspnVideoEntries,
  youtubeSearchUrl,
  type FinishedMatch,
} from './matchHighlights';

vi.mock('@/app/services/espnMatches', () => ({
  fetchEspnMatches: vi.fn(),
}));

const fetchEspnMock = vi.mocked(fetchEspnMatches);

function live(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 1,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 2,
    awayScore: 1,
    time: 'FT',
    status: 'final',
    kickoffAt: '2026-09-20T16:30:00.000Z',
    homeColor: '#EF0107',
    awayColor: '#034694',
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    ...overrides,
  };
}

function finished(overrides: Partial<FinishedMatch> = {}): FinishedMatch {
  return {
    id: 'p1',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    league: 'Premier League',
    homeScore: 2,
    awayScore: 1,
    videos: [],
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('liveMatchToFinished', () => {
  it('maps an ESPN final onto a video-less highlights card', () => {
    const card = liveMatchToFinished(
      live({ espnEventId: '401879276', espnLeagueSlug: 'soccer/eng.1' }),
    );
    expect(card).toMatchObject({
      id: 'espn-soccer/eng.1-401879276',
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Premier League',
      homeScore: 2,
      awayScore: 1,
      finishedAt: '2026-09-20T16:30:00.000Z',
      videos: [],
    });
  });
});

describe('fetchEspnFinishedMatches', () => {
  it('keeps finals only, newest first, capped to the limit', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({ id: 1, status: 'live', kickoffAt: '2026-09-20T18:00:00.000Z' }),
        live({ id: 2, kickoffAt: '2026-09-19T16:30:00.000Z' }),
        live({ id: 3, status: 'scheduled', kickoffAt: '2026-09-21T16:30:00.000Z' }),
        live({ id: 4, kickoffAt: '2026-09-20T16:30:00.000Z' }),
      ],
      leaguesServed: 1,
    });

    const cards = await fetchEspnFinishedMatches(1);
    expect(cards).toHaveLength(1);
    expect(cards[0].finishedAt).toBe('2026-09-20T16:30:00.000Z');

    const all = await fetchEspnFinishedMatches();
    expect(all.map((c) => c.finishedAt)).toEqual([
      '2026-09-20T16:30:00.000Z',
      '2026-09-19T16:30:00.000Z',
    ]);
  });
});

describe('mergeFinishedMatches', () => {
  it('attaches provider videos to the matching ESPN final', () => {
    const provider = [
      finished({
        homeTeam: 'Bournemouth',
        videos: [{ title: 'Highlights', url: 'https://www.youtube.com/watch?v=abc' }],
      }),
    ];
    const espn = [
      finished({ id: 'espn-1', homeTeam: 'AFC Bournemouth', awayTeam: 'Chelsea' }),
    ];

    const merged = mergeFinishedMatches(provider, espn);
    expect(merged).toHaveLength(1);
    // ESPN card keeps its identity and score; provider supplies the video.
    expect(merged[0].id).toBe('espn-1');
    expect(merged[0].videos).toHaveLength(1);
    expect(merged[0].videos[0].url).toContain('youtube.com');
  });

  it('requires both legs to match and keeps provider-only cards', () => {
    const provider = [
      finished({ id: 'p-other', homeTeam: 'Arsenal', awayTeam: 'Spurs' }),
    ];
    const espn = [finished({ id: 'espn-1', homeTeam: 'Arsenal', awayTeam: 'Chelsea' })];

    const merged = mergeFinishedMatches(provider, espn);
    expect(merged.map((m) => m.id)).toEqual(['espn-1', 'p-other']);
    expect(merged[0].videos).toHaveLength(0);
  });

  it('attaches each provider card at most once', () => {
    const provider = [
      finished({ videos: [{ title: 'H', url: 'https://example.com/v.mp4' }] }),
    ];
    const espn = [
      finished({ id: 'e1' }),
      finished({ id: 'e2', homeTeam: 'Arsenal FC', awayTeam: 'Chelsea FC' }),
    ];

    const merged = mergeFinishedMatches(provider, espn);
    expect(merged[0].videos).toHaveLength(1);
    expect(merged[1].videos).toHaveLength(0);
  });
});

describe('clipsToVideos', () => {
  it('reads every URL shape and drops clips without one', () => {
    const videos = clipsToVideos([
      { title: 'Full Highlights', url: 'https://www.youtube.com/watch?v=a', duration: '8:45' },
      { name: 'Goals', videoUrl: 'https://youtu.be/b', thumbnail: 'https://img/x.jpg' },
      { title: 'Recap', embedUrl: 'https://www.dailymotion.com/embed/video/c' },
      { title: 'No URL here' },
      null,
      'junk',
    ]);
    expect(videos).toHaveLength(3);
    expect(videos[0]).toMatchObject({ title: 'Full Highlights', duration: '8:45' });
    expect(videos[1]).toMatchObject({ title: 'Goals', thumbnail: 'https://img/x.jpg' });
    expect(videos[2].url).toContain('dailymotion.com');
  });

  it('returns [] for non-array payloads', () => {
    expect(clipsToVideos(null)).toEqual([]);
    expect(clipsToVideos({})).toEqual([]);
  });
});

describe('fetchMatchHighlightVideos', () => {
  it('queries the per-match edge route by team names and parses clips', async () => {
    let seenUrl = '';
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      seenUrl = String(input);
      return Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            highlights: [{ title: 'H', url: 'https://www.youtube.com/watch?v=z' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    const videos = await fetchMatchHighlightVideos(finished({ id: 'espn-x' }));
    expect(seenUrl).toContain('/highlights/espn-x?');
    expect(seenUrl).toContain('home=Arsenal');
    expect(seenUrl).toContain('away=Chelsea');
    expect(videos).toHaveLength(1);
    expect(videos[0].url).toContain('youtube.com');
  });

  it('resolves [] on HTTP failure, provider miss, or garbage', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response('nope', { status: 503 })),
    );
    expect(await fetchMatchHighlightVideos(finished())).toEqual([]);

    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(JSON.stringify({ success: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    expect(await fetchMatchHighlightVideos(finished())).toEqual([]);
  });
});

describe('espnRefFromId', () => {
  it('recovers sportSlug + eventId from an ESPN finals card id', () => {
    expect(espnRefFromId('espn-soccer/eng.1-401879276')).toEqual({
      sportSlug: 'soccer/eng.1',
      eventId: '401879276',
    });
  });

  it('returns null for provider ids and ids without a sport path', () => {
    expect(espnRefFromId('p1')).toBeNull();
    expect(espnRefFromId('demo-1')).toBeNull();
    expect(espnRefFromId('espn-401879276')).toBeNull(); // no league slug
  });
});

describe('parseEspnVideoEntries', () => {
  it('parses summary videos, putting the media stream ahead of the clip page', () => {
    const videos = parseEspnVideoEntries({
      videos: [
        {
          headline: 'Full Match Highlights',
          thumbnail: 'https://a.espncdn.com/motion/thumb.jpg',
          duration: 372,
          links: {
            web: { href: 'https://www.espn.com/video/clip/_/id/12345' },
            source: { href: 'https://media.video-cdn.espn.com/motion/clip.mp4' },
          },
        },
      ],
    });
    expect(videos).toHaveLength(2);
    expect(videos[0]).toMatchObject({
      title: 'Full Match Highlights',
      url: 'https://media.video-cdn.espn.com/motion/clip.mp4',
      thumbnail: 'https://a.espncdn.com/motion/thumb.jpg',
      duration: '6:12',
    });
    expect(videos[1].url).toContain('espn.com/video/clip');
    expect(videos[1].title).toContain('ESPN clip page');
  });

  it('falls back to the clip page when no media stream is offered', () => {
    const videos = parseEspnVideoEntries({
      videos: [{ headline: 'Recap', links: { web: { href: 'https://www.espn.com/video/clip/_/id/9' } } }],
    });
    expect(videos).toHaveLength(1);
    expect(videos[0].url).toContain('espn.com');
    expect(videos[0].duration).toBeUndefined();
  });

  it('drops entries without any URL and non-array payloads', () => {
    expect(parseEspnVideoEntries({ videos: [{ headline: 'No links' }, null] })).toEqual([]);
    expect(parseEspnVideoEntries(null)).toEqual([]);
    expect(parseEspnVideoEntries({})).toEqual([]);
  });
});

describe('isDirectMediaUrl', () => {
  it('flags media files and CDN hosts, not web pages', () => {
    expect(isDirectMediaUrl('https://a.com/clip.mp4')).toBe(true);
    expect(isDirectMediaUrl('https://a.com/master.m3u8')).toBe(true);
    expect(isDirectMediaUrl('https://media.video-cdn.espn.com/motion/abc')).toBe(true);
    expect(isDirectMediaUrl('https://www.youtube.com/watch?v=x')).toBe(false);
    expect(isDirectMediaUrl('not a url')).toBe(false);
  });
});

describe('fetchMatchEspnVideos', () => {
  it('looks up the summary endpoint for ESPN-minted card ids', async () => {
    let seenUrl = '';
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      seenUrl = String(input);
      return Promise.resolve(
        new Response(
          JSON.stringify({
            videos: [
              {
                headline: 'Highlights',
                links: { source: { href: 'https://media.video-cdn.espn.com/motion/h.mp4' } },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    const videos = await fetchMatchEspnVideos(
      finished({ id: 'espn-soccer/eng.1-401879276' }),
    );
    expect(seenUrl).toContain('/api/espn?path=site/v2/sports/soccer/eng.1/summary');
    expect(seenUrl).toContain('event=401879276');
    expect(videos).toHaveLength(1);
    expect(videos[0].url).toContain('.mp4');
  });

  it('skips the network call for provider ids and resolves [] on failure', async () => {
    let called = false;
    vi.stubGlobal('fetch', () => {
      called = true;
      return Promise.resolve(new Response('err', { status: 500 }));
    });
    expect(await fetchMatchEspnVideos(finished({ id: 'p1' }))).toEqual([]);
    expect(called).toBe(false);
    expect(await fetchMatchEspnVideos(finished({ id: 'espn-soccer/eng.1-1' }))).toEqual([]);
    expect(called).toBe(true);
  });
});

describe('youtubeSearchUrl', () => {
  it('builds a video-search URL from both teams and the league', () => {
    const url = youtubeSearchUrl(finished({ awayTeam: 'Real Madrid CF' }));
    expect(url).toMatch(/^https:\/\/www\.youtube\.com\/results\?search_query=/);
    expect(decodeURIComponent(url)).toContain('Arsenal Real Madrid CF highlights Premier League');
  });
});
