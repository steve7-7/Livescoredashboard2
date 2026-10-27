import { describe, expect, it } from 'vitest';

import type { TeamHub } from '../app/data/teamHubs';
import {
  fetchTeamSnapshots,
  headlinesFor,
  leagueNewsUrl,
  matchDateLabel,
  parseHeadline,
  parseNews,
  parseSchedule,
  parseScheduleEvent,
  renderTeamNewsSection,
  renderTeamScheduleSection,
  renderTeamSnapshotSection,
  snapshotLabel,
  teamScheduleUrl,
  type TeamSnapshot,
} from './teamSnapshot';

/**
 * The club snapshot is the fix for thirty `/team/*` pages that shared 95% of
 * their wording. That makes two failure modes worth pinning down:
 *
 *   1. it invents or mis-attributes content — a wrong scoreline on a club page
 *      is worse than a thin page, so events it cannot tie to the club must be
 *      dropped rather than guessed at;
 *   2. it renders nothing, or crashes the build, when ESPN is unreachable —
 *      which would silently restore the duplicate pages it exists to remove.
 */

const arsenal: TeamHub = {
  slug: 'arsenal',
  name: 'Arsenal',
  shortName: 'Arsenal',
  abbr: 'ARS',
  espnTeamId: '359',
  sportPath: 'soccer',
  leagueSlug: 'eng.1',
  leagueLabel: 'Premier League',
  color: '#EF0107',
  crest: 'https://a.espncdn.com/i/teamlogos/soccer/500/359.png',
  keywords: ['arsenal', 'gunners'],
  blurb: 'Every Arsenal story tracked on ScoreHub.',
};

const chelsea: TeamHub = {
  ...arsenal,
  slug: 'chelsea',
  name: 'Chelsea',
  shortName: 'Chelsea',
  abbr: 'CHE',
  espnTeamId: '363',
  keywords: ['chelsea', 'blues'],
  blurb: 'Latest Chelsea headlines.',
};

interface EventSpec {
  home: { name: string; id?: string; score?: string };
  away: { name: string; id?: string; score?: string };
  state: 'pre' | 'in' | 'post';
  date: string;
  /** Override the neutral venue case where ESPN reports no homeAway. */
  neutral?: boolean;
}

function event(spec: EventSpec) {
  const side = (
    homeAway: 'home' | 'away',
    entry: { name: string; id?: string; score?: string },
  ) => ({
    homeAway: spec.neutral ? undefined : homeAway,
    score: entry.score ?? '',
    team: {
      id: entry.id,
      displayName: entry.name,
      shortDisplayName: entry.name,
    },
  });
  return {
    date: spec.date,
    competitions: [
      {
        status: { type: { state: spec.state, completed: spec.state === 'post' } },
        competitors: [side('home', spec.home), side('away', spec.away)],
      },
    ],
  };
}

function ok(payload: unknown) {
  return { ok: true, json: async () => payload };
}

/** Routes a request to a payload by URL, so one fake serves a whole build. */
function routedFetch(routes: Record<string, unknown>, fallback: unknown = { ok: false }) {
  return async (url: string) => {
    const match = Object.keys(routes).find((key) => url.includes(key));
    return match ? ok(routes[match]) : (fallback as { ok: boolean; json: () => Promise<unknown> });
  };
}

describe('parseScheduleEvent', () => {
  it('reads a completed game from the club’s side', () => {
    const match = parseScheduleEvent(
      event({
        home: { name: 'Arsenal', id: '359', score: '3' },
        away: { name: 'Chelsea', id: '363', score: '1' },
        state: 'post',
        date: '2026-10-25T14:00:00Z',
      }),
      arsenal,
    );

    expect(match).not.toBeNull();
    expect(match!.result).toBe('W');
    expect(match!.opponent).toBe('Chelsea');
    expect(match!.homeAway).toBe('H');
    expect(match!.completed).toBe(true);
    expect(match!.homeScore).toBe(3);
    expect(match!.awayScore).toBe(1);
  });

  it('reports a loss and an away trip when the club is the away side', () => {
    const match = parseScheduleEvent(
      event({
        home: { name: 'Manchester City', id: '382', score: '2' },
        away: { name: 'Arsenal', id: '359', score: '0' },
        state: 'post',
        date: '2026-10-18T15:30:00Z',
      }),
      arsenal,
    );

    expect(match!.result).toBe('L');
    expect(match!.homeAway).toBe('A');
    expect(match!.opponent).toBe('Manchester City');
  });

  it('reports a draw', () => {
    const match = parseScheduleEvent(
      event({
        home: { name: 'Arsenal', id: '359', score: '1' },
        away: { name: 'Liverpool', id: '364', score: '1' },
        state: 'post',
        date: '2026-10-11T14:00:00Z',
      }),
      arsenal,
    );

    expect(match!.result).toBe('D');
  });

  it('trusts the ESPN id over the display name', () => {
    // A feed that abbreviates the club ("Arsenal FC") would break a name-only
    // match; the id is what makes this reliable.
    const match = parseScheduleEvent(
      event({
        home: { name: 'Arsenal FC', id: '359', score: '2' },
        away: { name: 'Chelsea FC', id: '363', score: '2' },
        state: 'post',
        date: '2026-10-04T14:00:00Z',
      }),
      arsenal,
    );

    expect(match!.result).toBe('D');
    expect(match!.opponent).toBe('Chelsea FC');
  });

  it('drops an event the club does not appear in', () => {
    // Guessing here would print another team's score on the club's page.
    const match = parseScheduleEvent(
      event({
        home: { name: 'Manchester United', id: '360', score: '1' },
        away: { name: 'Chelsea', id: '363', score: '0' },
        state: 'post',
        date: '2026-10-04T14:00:00Z',
      }),
      arsenal,
    );

    expect(match).toBeNull();
  });

  it('treats an unplayed game as a fixture, not a result', () => {
    const match = parseScheduleEvent(
      event({
        home: { name: 'Arsenal', id: '359' },
        away: { name: 'Tottenham Hotspur', id: '367' },
        state: 'pre',
        date: '2026-11-01T16:30:00Z',
      }),
      arsenal,
    );

    expect(match!.completed).toBe(false);
    expect(match!.result).toBeNull();
    expect(match!.homeAway).toBe('H');
  });

  it('accepts scores sent as objects or numbers, which ESPN varies by sport', () => {
    const asObject = {
      date: '2026-10-25T14:00:00Z',
      competitions: [
        {
          status: { type: { state: 'post', completed: true } },
          competitors: [
            { homeAway: 'home', score: { value: 3, displayValue: '3' }, team: { id: '359', displayName: 'Arsenal' } },
            { homeAway: 'away', score: 1, team: { id: '363', displayName: 'Chelsea' } },
          ],
        },
      ],
    };

    expect(parseScheduleEvent(asObject, arsenal)!.result).toBe('W');
  });

  it('returns null for junk instead of throwing', () => {
    for (const junk of [null, undefined, 42, 'nope', {}, { competitions: [] }]) {
      expect(parseScheduleEvent(junk, arsenal)).toBeNull();
    }
  });
});

describe('parseSchedule', () => {
  it('orders results newest-first and fixtures soonest-first, then caps them', () => {
    const events = [
      // Six completed games so the five-result cap is exercised.
      ...Array.from({ length: 6 }, (_, index) =>
        event({
          home: { name: 'Arsenal', id: '359', score: '1' },
          away: { name: `Opponent ${index}`, id: String(900 + index), score: '0' },
          state: 'post',
          date: `2026-09-${String(10 + index).padStart(2, '0')}T14:00:00Z`,
        }),
      ),
      // Five upcoming games so the three-fixture cap is exercised.
      ...Array.from({ length: 5 }, (_, index) =>
        event({
          home: { name: 'Arsenal', id: '359' },
          away: { name: `Future ${index}`, id: String(950 + index) },
          state: 'pre',
          date: `2026-11-${String(10 + index).padStart(2, '0')}T14:00:00Z`,
        }),
      ),
    ];

    const { results, fixtures } = parseSchedule({ events }, arsenal);

    expect(results).toHaveLength(5);
    expect(fixtures).toHaveLength(3);
    // Newest result first: 15 Sep, then backwards.
    expect(results[0].date).toBe('2026-09-15T14:00:00Z');
    expect(results[4].date).toBe('2026-09-11T14:00:00Z');
    // Soonest fixture first, ascending.
    expect(fixtures[0].date).toBe('2026-11-10T14:00:00Z');
  });

  it('survives a payload with no events', () => {
    expect(parseSchedule({}, arsenal)).toEqual({ results: [], fixtures: [] });
    expect(parseSchedule(null, arsenal)).toEqual({ results: [], fixtures: [] });
  });
});

describe('parseHeadline and parseNews', () => {
  const article = {
    headline: 'Arsenal close in on midfield signing',
    description: 'The Gunners are expected to complete the deal this week.',
    published: '2026-10-26T09:00:00Z',
    links: { web: { href: 'https://www.espn.com/soccer/story/_/id/1' } },
    categories: [
      { type: 'league', description: 'Premier League' },
      { type: 'team', team: { id: 359 } },
    ],
  };

  it('extracts the title, link, publish time and team tags', () => {
    const headline = parseHeadline(article);
    expect(headline!.title).toBe('Arsenal close in on midfield signing');
    expect(headline!.url).toBe('https://www.espn.com/soccer/story/_/id/1');
    expect(headline!.published).toBe('2026-10-26T09:00:00Z');
    expect(headline!.teamIds).toEqual(['359']);
  });

  it('reads the self link when there is no web link', () => {
    const headline = parseHeadline({
      headline: 'Story',
      links: { web: { self: { href: 'https://www.espn.com/self' } } },
    });
    expect(headline!.url).toBe('https://www.espn.com/self');
  });

  it('drops an article with no headline', () => {
    expect(parseHeadline({ description: 'orphan' })).toBeNull();
  });

  it('reads the articles array and tolerates a malformed envelope', () => {
    expect(parseNews({ articles: [article] })).toHaveLength(1);
    expect(parseNews({ articles: [article, null, 7] })).toHaveLength(1);
    expect(parseNews(null)).toEqual([]);
  });
});

describe('headlinesFor', () => {
  const tagged = (title: string, id: string, published: string) => ({
    title,
    url: `https://espn.example/${id}-${title}`,
    published,
    teamIds: [id],
    searchText: title.toLowerCase(),
  });

  it('keeps the stories tagged with the club and ignores the rest', () => {
    const articles = [
      tagged('Arsenal beat Chelsea', '359', '2026-10-25T00:00:00Z'),
      tagged('City drop points', '382', '2026-10-25T00:00:00Z'),
    ];
    const picked = headlinesFor(arsenal, articles);
    expect(picked).toHaveLength(1);
    expect(picked[0].title).toBe('Arsenal beat Chelsea');
  });

  it('falls back to a keyword mention when the feed carries no team tags', () => {
    // Without this fallback, one untagged feed blanks all thirty club pages and
    // the duplicate problem comes straight back.
    const untagged = [
      { title: 'Gunners eye January move', url: '', published: '2026-10-24T00:00:00Z', teamIds: [], searchText: 'gunners eye january move' },
    ];
    expect(headlinesFor(arsenal, untagged)).toHaveLength(1);
  });

  it('matches whole words only', () => {
    // "Arsenals" is not a mention of Arsenal; a substring test would say it is.
    const near = [
      { title: 'Arsenals of the world', url: '', published: '2026-10-24T00:00:00Z', teamIds: [], searchText: 'arsenals of the world' },
    ];
    expect(headlinesFor(arsenal, near)).toHaveLength(0);
  });

  it('sorts newest first and caps the list', () => {
    const many = Array.from({ length: 9 }, (_, index) =>
      tagged(`Story ${index}`, '359', `2026-10-${String(10 + index).padStart(2, '0')}T00:00:00Z`),
    );
    const picked = headlinesFor(arsenal, many);
    expect(picked).toHaveLength(5);
    expect(picked[0].title).toBe('Story 8');
  });

  it('never puts a Chelsea story on the Arsenal page', () => {
    const articles = [
      tagged('Chelsea appoint a coach', '363', '2026-10-25T00:00:00Z'),
      { title: 'Chelsea win', url: '', published: '2026-10-25T00:00:00Z', teamIds: [], searchText: 'chelsea win' },
    ];
    expect(headlinesFor(arsenal, articles)).toHaveLength(0);
  });
});

describe('fetchTeamSnapshots', () => {
  const now = new Date('2026-10-27T09:14:00Z');

  it('builds a snapshot per club from the schedule and league news feeds', async () => {
    const fetchImpl = routedFetch({
      '/news': {
        articles: [
          {
            headline: 'Arsenal close in on signing',
            published: '2026-10-26T09:00:00Z',
            links: { web: { href: 'https://www.espn.com/a' } },
            categories: [{ type: 'team', team: { id: 359 } }],
          },
          {
            headline: 'Chelsea sack manager',
            published: '2026-10-25T09:00:00Z',
            links: { web: { href: 'https://www.espn.com/b' } },
            categories: [{ type: 'team', team: { id: 363 } }],
          },
        ],
      },
      '/teams/359/schedule': {
        events: [
          event({
            home: { name: 'Arsenal', id: '359', score: '3' },
            away: { name: 'Chelsea', id: '363', score: '1' },
            state: 'post',
            date: '2026-10-25T14:00:00Z',
          }),
          event({
            home: { name: 'Arsenal', id: '359' },
            away: { name: 'Liverpool', id: '364' },
            state: 'pre',
            date: '2026-11-01T16:30:00Z',
          }),
        ],
      },
      '/teams/363/schedule': {
        events: [
          event({
            home: { name: 'Arsenal', id: '359', score: '3' },
            away: { name: 'Chelsea', id: '363', score: '1' },
            state: 'post',
            date: '2026-10-25T14:00:00Z',
          }),
        ],
      },
    });

    const snapshots = await fetchTeamSnapshots([arsenal, chelsea], { fetchImpl, now });

    expect(Object.keys(snapshots).sort()).toEqual(['arsenal', 'chelsea']);
    expect(snapshots.arsenal.results).toHaveLength(1);
    expect(snapshots.arsenal.results[0].result).toBe('W');
    expect(snapshots.arsenal.fixtures).toHaveLength(1);
    expect(snapshots.arsenal.headlines[0].title).toBe('Arsenal close in on signing');
    // Chelsea lost the same game, and gets its own headline, not Arsenal's.
    expect(snapshots.chelsea.results[0].result).toBe('L');
    expect(snapshots.chelsea.headlines[0].title).toBe('Chelsea sack manager');
  });

  it('fetches the league news feed once for clubs that share a league', async () => {
    const seen: string[] = [];
    const fetchImpl = async (url: string) => {
      seen.push(url);
      return ok(url.includes('/news') ? { articles: [] } : { events: [] });
    };

    await fetchTeamSnapshots([arsenal, chelsea], { fetchImpl, now });

    const newsCalls = seen.filter((url) => url.includes('/news'));
    expect(newsCalls).toHaveLength(1);
  });

  it('resolves to {} — never throws — when every request fails', async () => {
    const failing = async () => {
      throw new Error('ECONNREFUSED');
    };
    await expect(
      fetchTeamSnapshots([arsenal, chelsea], { fetchImpl: failing, now }),
    ).resolves.toEqual({});
  });

  it('resolves to {} — never throws — when responses are not ok', async () => {
    const notOk = async () => ({ ok: false, json: async () => ({}) });
    await expect(
      fetchTeamSnapshots([arsenal], { fetchImpl: notOk, now }),
    ).resolves.toEqual({});
  });

  it('omits clubs that produced nothing rather than emitting empty snapshots', async () => {
    // An empty snapshot would render an empty section, and a page with an empty
    // section is still a thin page.
    const empty = async () => ok({ events: [], articles: [] });
    await expect(fetchTeamSnapshots([arsenal], { fetchImpl: empty, now })).resolves.toEqual({});
  });

  it('handles malformed JSON without throwing', async () => {
    const badJson = async () => ({
      ok: true,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });
    await expect(fetchTeamSnapshots([arsenal], { fetchImpl: badJson, now })).resolves.toEqual({});
  });

  it('returns {} for an empty hub list without touching the network', async () => {
    const never = async () => {
      throw new Error('should not be called');
    };
    await expect(fetchTeamSnapshots([], { fetchImpl: never, now })).resolves.toEqual({});
  });

  it('gives up at the deadline instead of waiting out every request', async () => {
    // A build step that can hang is worse than one that renders nothing: it
    // turns a slow upstream into a stuck deploy. The fetch below never resolves
    // on its own and only settles when it is aborted.
    const hanging = (_url: string, init?: { signal?: AbortSignal }) =>
      new Promise<never>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      });

    const started = Date.now();
    const snapshots = await fetchTeamSnapshots([arsenal, chelsea], {
      fetchImpl: hanging as never,
      now,
      deadlineMs: 40,
      timeoutMs: 10_000,
    });
    const elapsed = Date.now() - started;

    expect(snapshots).toEqual({});
    // Well under the 10s per-request budget: the deadline is what ended it.
    expect(elapsed).toBeLessThan(2_000);
  });

  it('honours the injected base URL, which is how the build is verified offline', async () => {
    const seen: string[] = [];
    const fetchImpl = async (url: string) => {
      seen.push(url);
      return ok(url.includes('/news') ? { articles: [] } : { events: [] });
    };

    await fetchTeamSnapshots([arsenal], { fetchImpl, now, baseUrl: 'http://127.0.0.1:9/fake' });

    expect(seen.every((url) => url.startsWith('http://127.0.0.1:9/fake/'))).toBe(true);
  });
});

describe('URL builders', () => {
  it('points the schedule at the club and the news at the league', () => {
    expect(teamScheduleUrl(arsenal)).toBe(
      'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/teams/359/schedule',
    );
    expect(leagueNewsUrl(arsenal)).toBe(
      'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news?limit=40',
    );
  });

  it('keeps the basketball path for basketball clubs', () => {
    const nba: TeamHub = { ...arsenal, sportPath: 'basketball', leagueSlug: 'nba' };
    expect(teamScheduleUrl(nba)).toContain('/basketball/nba/teams/359/schedule');
  });
});

describe('renderTeamScheduleSection', () => {
  const snapshot: TeamSnapshot = {
    slug: 'arsenal',
    name: 'Arsenal',
    builtAt: '2026-10-27T09:14:00Z',
    results: [
      {
        date: '2026-10-25T14:00:00Z',
        homeTeam: 'Arsenal',
        awayTeam: 'Chelsea',
        homeScore: 3,
        awayScore: 1,
        opponent: 'Chelsea',
        homeAway: 'H',
        result: 'W',
        completed: true,
      },
    ],
    fixtures: [
      {
        date: '2026-11-01T16:30:00Z',
        homeTeam: 'Arsenal',
        awayTeam: 'Liverpool',
        homeScore: null,
        awayScore: null,
        opponent: 'Liverpool',
        homeAway: 'H',
        result: null,
        completed: false,
      },
    ],
    headlines: [],
  };

  it('prints the scoreline, the outcome and the date', () => {
    const html = renderTeamScheduleSection(snapshot);
    expect(html).toContain('Arsenal 3–1 Chelsea');
    expect(html).toContain('>W<');
    expect(html).toContain('25 Oct 2026');
    expect(html).toContain('Arsenal v Liverpool');
  });

  it('stamps itself as a build-time snapshot, never as live scores', () => {
    const html = renderTeamScheduleSection(snapshot);
    expect(html).toContain('when this page was last built');
    expect(html).toContain('27 October 2026');
    expect(html).not.toMatch(/live score:/i);
  });

  it('emits nothing when the club has no schedule data', () => {
    expect(renderTeamScheduleSection({ ...snapshot, results: [], fixtures: [] })).toBe('');
  });

  it('escapes the feed text so a stray tag cannot break the document', () => {
    const html = renderTeamScheduleSection({
      ...snapshot,
      results: [
        { ...snapshot.results[0], homeTeam: '<script>alert(1)</script>', awayTeam: 'A & B' },
      ],
      fixtures: [],
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('A &amp; B');
  });
});

describe('renderTeamNewsSection', () => {
  const snapshot: TeamSnapshot = {
    slug: 'arsenal',
    name: 'Arsenal',
    builtAt: '2026-10-27T09:14:00Z',
    results: [],
    fixtures: [],
    headlines: [
      { title: 'Arsenal close in on signing', url: 'https://www.espn.com/a', published: '2026-10-26T09:00:00Z' },
    ],
  };

  it('links each headline to the original publisher', () => {
    const html = renderTeamNewsSection(snapshot);
    expect(html).toContain('href="https://www.espn.com/a"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('26 Oct 2026');
  });

  it('renders the text but no anchor when the feed gave no URL', () => {
    const html = renderTeamNewsSection({
      ...snapshot,
      headlines: [{ title: 'No link story', url: '', published: '' }],
    });
    expect(html).toContain('No link story');
    expect(html).not.toContain('<a href');
  });

  it('emits nothing when there are no headlines', () => {
    expect(renderTeamNewsSection({ ...snapshot, headlines: [] })).toBe('');
  });

  it('escapes a hostile headline', () => {
    const html = renderTeamNewsSection({
      ...snapshot,
      headlines: [{ title: '<img src=x onerror=alert(1)>', url: 'https://www.espn.com/x', published: '' }],
    });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});

describe('renderTeamSnapshotSection', () => {
  it('renders both blocks when both have content', () => {
    const html = renderTeamSnapshotSection({
      slug: 'arsenal',
      name: 'Arsenal',
      builtAt: '2026-10-27T09:14:00Z',
      results: [
        {
          date: '2026-10-25T14:00:00Z',
          homeTeam: 'Arsenal',
          awayTeam: 'Chelsea',
          homeScore: 3,
          awayScore: 1,
          opponent: 'Chelsea',
          homeAway: 'H',
          result: 'W',
          completed: true,
        },
      ],
      fixtures: [],
      headlines: [{ title: 'Story', url: 'https://www.espn.com/a', published: '2026-10-26T09:00:00Z' }],
    });
    expect(html).toContain('Arsenal form and fixtures');
    expect(html).toContain('Arsenal headlines');
  });

  it('renders nothing at all for an empty snapshot', () => {
    expect(
      renderTeamSnapshotSection({
        slug: 'arsenal',
        name: 'Arsenal',
        builtAt: '2026-10-27T09:14:00Z',
        results: [],
        fixtures: [],
        headlines: [],
      }),
    ).toBe('');
  });
});

describe('date labels', () => {
  it('formats a match date and degrades quietly on junk', () => {
    expect(matchDateLabel('2026-10-25T14:00:00Z')).toBe('25 Oct 2026');
    expect(matchDateLabel('')).toBe('');
    expect(matchDateLabel('not-a-date')).toBe('');
  });

  it('formats the snapshot stamp and degrades quietly on junk', () => {
    expect(snapshotLabel('2026-10-27T09:14:00Z')).toBe('Tuesday, 27 October 2026 at 09:14 UTC');
    expect(snapshotLabel('')).toBe('build time');
  });
});
