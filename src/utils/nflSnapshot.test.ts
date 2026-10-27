import { describe, expect, it, vi } from 'vitest';
import {
  fetchNflSnapshot,
  parseNflBoard,
  renderNflScheduleLine,
  renderNflSnapshotSection,
  weekLabelOf,
  type NflSnapshot,
} from './nflSnapshot';

/**
 * The NFL snapshot is the only live-ish data that reaches the prerendered
 * document, and `/nfl-scores` is the site's biggest impression earner — so the
 * tests here are about the two ways this could do damage: inventing a game when
 * the feed is unavailable, and letting a build-time block read as live scores.
 */

const NOW = new Date('2026-10-28T06:12:00.000Z');

interface EventSpec {
  away: string;
  home: string;
  awayScore?: string;
  homeScore?: string;
  state: 'pre' | 'in' | 'post';
  label?: string;
  date: string;
}

function event(spec: EventSpec) {
  const side = (homeAway: 'home' | 'away', name: string, score?: string) => ({
    homeAway,
    score: score ?? '',
    team: { shortDisplayName: name, displayName: name },
  });
  return {
    date: spec.date,
    competitions: [
      {
        date: spec.date,
        status: {
          type: {
            state: spec.state,
            shortDetail: spec.label ?? (spec.state === 'post' ? 'Final' : '1:00 PM'),
          },
        },
        competitors: [side('away', spec.away, spec.awayScore), side('home', spec.home, spec.homeScore)],
      },
    ],
  };
}

function board(events: unknown[], overrides: Record<string, unknown> = {}) {
  return {
    leagues: [
      {
        calendar: [
          { value: '1', entries: [{ label: 'Preseason Week 1', value: '1' }] },
          {
            value: '2',
            entries: [
              { label: 'Week 7', value: '7' },
              { label: 'Week 8', value: '8' },
            ],
          },
          { value: '3', entries: [{ label: 'Wild Card', value: '1' }] },
        ],
      },
    ],
    season: { year: 2026, type: 2 },
    week: {
      number: 8,
      teamsOnBye: [{ shortDisplayName: 'Bills' }, { shortDisplayName: 'Chargers' }],
    },
    events,
    ...overrides,
  };
}

/** fetch stub answering one JSON payload. */
function stubFetch(payload: unknown, ok = true) {
  return vi.fn(async () => ({ ok, json: async () => payload }));
}

const final = (overrides: Partial<EventSpec> = {}) =>
  event({
    away: 'Dallas Cowboys',
    home: 'Philadelphia Eagles',
    awayScore: '17',
    homeScore: '24',
    state: 'post',
    date: '2026-10-26T00:20:00Z',
    ...overrides,
  });

describe('weekLabelOf', () => {
  it('uses the feed’s own name for the week', () => {
    expect(weekLabelOf(board([]), 8, 2)).toBe('Week 8');
  });

  it('names postseason rounds instead of numbering them', () => {
    // The postseason calendar entry for round 1 is "Wild Card"; calling that
    // "Week 1" would be wrong on the page.
    expect(weekLabelOf(board([]), 1, 3)).toBe('Wild Card');
  });

  it('does not mistake a preseason round for a regular-season one', () => {
    // Both seasons have a "1"; only the section matching season.type counts.
    expect(weekLabelOf(board([]), 1, 2)).toBe('Week 1');
    expect(weekLabelOf(board([]), 1, 1)).toBe('Preseason Week 1');
  });

  it('falls back to a plain week number when the calendar is missing', () => {
    expect(weekLabelOf({}, 8, null)).toBe('Week 8');
    expect(weekLabelOf({}, null, null)).toBeNull();
  });
});

describe('parseNflBoard', () => {
  it('reads the week, the season and the bye list', () => {
    const parsed = parseNflBoard(board([]));
    expect(parsed).toMatchObject({ season: 2026, week: 8, weekLabel: 'Week 8' });
    expect(parsed.byes).toEqual(['Bills', 'Chargers']);
  });

  it('survives a payload that is not a board at all', () => {
    for (const value of [null, undefined, 42, 'nope', []]) {
      expect(parseNflBoard(value)).toMatchObject({ week: null, games: [], byes: [] });
    }
  });

  it('drops a "final" with no score rather than printing one blank side', () => {
    const parsed = parseNflBoard(board([final({ homeScore: undefined })]));
    expect(parsed.games).toEqual([]);
  });

  it('drops a row missing a side, keeping the well-formed ones', () => {
    const broken = {
      date: '2026-10-26T00:20:00Z',
      competitions: [
        {
          status: { type: { state: 'post', shortDetail: 'Final' } },
          competitors: [{ homeAway: 'home', score: '24', team: { shortDisplayName: 'Eagles' } }],
        },
      ],
    };
    const parsed = parseNflBoard(board([broken, final()]));
    expect(parsed.games).toHaveLength(1);
  });
});

describe('fetchNflSnapshot', () => {
  it('sorts finals newest first and fixtures soonest first', async () => {
    const fetchImpl = stubFetch(
      board([
        final({ date: '2026-10-20T00:20:00Z', away: 'Old', home: 'Game', awayScore: '3', homeScore: '6' }),
        final({ date: '2026-10-27T00:15:00Z', away: 'New', home: 'Game', awayScore: '9', homeScore: '10' }),
        event({ away: 'Later', home: 'Fixture', state: 'pre', date: '2026-11-01T17:00:00Z' }),
        event({ away: 'Sooner', home: 'Fixture', state: 'pre', date: '2026-10-29T17:00:00Z' }),
      ]),
    );

    const snapshot = await fetchNflSnapshot({ fetchImpl, now: NOW });

    expect(snapshot?.results.map((game) => game.scoreline)).toEqual([
      'New 9, Game 10',
      'Old 3, Game 6',
    ]);
    expect(snapshot?.schedule.map((game) => game.scoreline)).toEqual([
      'Sooner at Fixture',
      'Later at Fixture',
    ]);
  });

  it('counts games in progress without printing their scores', async () => {
    const fetchImpl = stubFetch(
      board([
        event({
          away: 'Detroit Lions',
          home: 'Green Bay Packers',
          awayScore: '13',
          homeScore: '10',
          state: 'in',
          label: 'Q3 8:42',
          date: '2026-10-28T00:15:00Z',
        }),
      ]),
    );

    const snapshot = await fetchNflSnapshot({ fetchImpl, now: NOW });

    expect(snapshot?.inProgress).toBe(1);
    expect(snapshot?.results).toEqual([]);
    // The score must not leak into the build-time block, which is stamped and
    // explicitly not a live board.
    expect(JSON.stringify(snapshot)).not.toContain('13');
    expect(JSON.stringify(snapshot)).not.toContain('Q3');
  });

  it('resolves to null rather than throwing when the feed fails', async () => {
    const failing = vi.fn(async () => {
      throw new Error('ETIMEDOUT');
    });
    await expect(fetchNflSnapshot({ fetchImpl: failing, now: NOW })).resolves.toBeNull();

    const notOk = stubFetch({}, false);
    await expect(fetchNflSnapshot({ fetchImpl: notOk, now: NOW })).resolves.toBeNull();

    const empty = stubFetch(board([]));
    await expect(fetchNflSnapshot({ fetchImpl: empty, now: NOW })).resolves.toBeNull();
  });

  it('caps each list so the block stays a summary', async () => {
    const many = Array.from({ length: 20 }, (_, index) =>
      final({ away: `Away ${index}`, home: `Home ${index}`, date: `2026-10-0${(index % 9) + 1}T00:00:00Z` }),
    );
    const snapshot = await fetchNflSnapshot({ fetchImpl: stubFetch(board(many)), now: NOW });
    expect(snapshot?.results.length).toBe(6);
  });

  it('stamps itself with the build instant, not a game time', async () => {
    const snapshot = await fetchNflSnapshot({ fetchImpl: stubFetch(board([final()])), now: NOW });
    expect(snapshot?.builtAt).toBe(NOW.toISOString());
  });
});

describe('renderNflSnapshotSection', () => {
  const snapshot: NflSnapshot = {
    builtAt: NOW.toISOString(),
    season: 2026,
    week: 8,
    weekLabel: 'Week 8',
    results: [{ scoreline: 'Dallas Cowboys 17, Philadelphia Eagles 24', status: 'Final' }],
    schedule: [{ scoreline: 'New York Giants at Washington Commanders', status: 'Sun, 1:00 PM ET' }],
    inProgress: 1,
    byes: ['Bills', 'Chargers'],
  };

  it('names the week and states it is a build-time snapshot', () => {
    const html = renderNflSnapshotSection(snapshot);
    expect(html).toContain('NFL Week 8 snapshot');
    expect(html).toContain('when this page was last built');
    expect(html).toContain('always fresher than this list');
    expect(html).toContain('Wednesday, 28 October 2026 at 06:12 UTC');
  });

  it('prints the games, the bye list and the in-progress count', () => {
    const html = renderNflSnapshotSection(snapshot);
    expect(html).toContain('Dallas Cowboys 17, Philadelphia Eagles 24');
    expect(html).toContain('New York Giants at Washington Commanders');
    expect(html).toContain('Bills, Chargers');
    expect(html).toContain('1 game was in progress');
  });

  it('escapes provider text instead of interpolating it', () => {
    const html = renderNflSnapshotSection({
      ...snapshot,
      results: [{ scoreline: '<script>alert(1)</script>', status: 'Final' }],
      inProgress: 0,
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('renders nothing at all when there is nothing to say', () => {
    // An empty section would be a heading with no content — noise in the
    // document and a lie about having data.
    expect(renderNflSnapshotSection({ ...snapshot, results: [], schedule: [], inProgress: 0, byes: [] })).toBe('');
  });

  it('falls back to a neutral heading without a week label', () => {
    const html = renderNflSnapshotSection({ ...snapshot, week: null, weekLabel: null });
    expect(html).toContain('>NFL snapshot<');
    expect(html).not.toContain('Week null');
  });
});

describe('renderNflScheduleLine', () => {
  const base: NflSnapshot = {
    builtAt: NOW.toISOString(),
    season: 2026,
    week: 8,
    weekLabel: 'Week 8',
    results: [],
    schedule: [{ scoreline: 'New York Giants at Washington Commanders', status: 'Sun, 1:00 PM ET' }],
    inProgress: 0,
    byes: [],
  };
  const text = (html: string) => html.replace(/<[^>]+>/g, '');

  it('leads with the week and the next game', () => {
    expect(text(renderNflScheduleLine(base))).toBe(
      'Week 8: 1 game still to play, starting New York Giants at Washington Commanders (Sun, 1:00 PM ET).',
    );
  });

  it('counts games already under way', () => {
    expect(text(renderNflScheduleLine({ ...base, inProgress: 2 }))).toBe(
      'Week 8: 2 games under way and 1 still to play, starting New York Giants at Washington Commanders (Sun, 1:00 PM ET).',
    );
  });

  it('says the slate is done rather than inventing a next game', () => {
    const done = { ...base, schedule: [], results: [{ scoreline: 'A 3, B 6', status: 'Final' }] };
    expect(text(renderNflScheduleLine(done))).toBe('Week 8: every game on this slate has finished.');
  });

  it('never claims a week it was not given', () => {
    const html = renderNflScheduleLine({ ...base, week: null, weekLabel: null });
    expect(text(html).startsWith('1 game still to play')).toBe(true);
    expect(text(html)).not.toContain('Week');
  });
});
