import { describe, expect, it, vi } from 'vitest';
import {
  fetchNbaSnapshot,
  renderNbaSnapshotSection,
  renderNbaTonightLine,
  snapshotStamp,
  type NbaSnapshot,
} from './nbaSnapshot';

/**
 * The snapshot is the only place where live-ish data reaches the prerendered
 * document, so the tests here are about the two ways that could go wrong:
 * inventing content when the feed is unavailable, or presenting a build-time
 * list as live scores.
 */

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
        status: {
          type: {
            state: spec.state,
            shortDetail: spec.label ?? (spec.state === 'post' ? 'Final' : '7:30 PM'),
          },
        },
        competitors: [
          side('away', spec.away, spec.awayScore),
          side('home', spec.home, spec.homeScore),
        ],
      },
    ],
  };
}

function board(events: unknown[]) {
  return { ok: true, json: async () => ({ events }) };
}

/** fetch stub that answers the today board, then yesterday's dated board. */
function stubFetch(today: unknown[], yesterday: unknown[] = []) {
  return vi.fn(async (url: string) => (url.includes('dates=') ? board(yesterday) : board(today)));
}

const NOW = new Date('2026-10-08T14:03:00.000Z');

describe('fetchNbaSnapshot', () => {
  it('lists yesterday’s finals and today’s schedule without inventing either', async () => {
    const fetchImpl = stubFetch(
      [
        event({ away: 'Boston Celtics', home: 'New York Knicks', awayScore: '112', homeScore: '104', state: 'post', date: '2026-10-08T02:00:00Z' }),
        event({ away: 'Utah Jazz', home: 'Denver Nuggets', state: 'pre', date: '2026-10-09T01:00:00Z', label: '9:00 PM' }),
      ],
      [event({ away: 'Los Angeles Lakers', home: 'Golden State Warriors', awayScore: '99', homeScore: '121', state: 'post', date: '2026-10-08T02:30:00Z' })],
    );

    const snapshot = await fetchNbaSnapshot({ fetchImpl, now: NOW, endpoint: 'https://example.test/board' });
    expect(snapshot).not.toBeNull();
    expect(snapshot!.builtAt).toBe(NOW.toISOString());
    expect(snapshot!.results.map((game) => game.scoreline)).toEqual([
      'Boston Celtics 112, New York Knicks 104',
      'Los Angeles Lakers 99, Golden State Warriors 121',
    ]);
    expect(snapshot!.schedule.count).toBe(1);
    // 01:00 UTC on the 9th is 9:00 PM ET on the 8th — the NBA's own evening.
    expect(snapshot!.schedule.firstTip).toBe('9:00 PM ET');
  });

  it('calls the NBA board for today and the dated board for yesterday (ET day boundary)', async () => {
    const fetchImpl = stubFetch([]);
    await fetchNbaSnapshot({ fetchImpl, now: NOW, endpoint: 'https://example.test/board' });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const urls = fetchImpl.mock.calls.map((call) => String(call[0]));
    expect(urls[0]).toBe('https://example.test/board');
    // 14:03 UTC on the 8th is 10:03 ET on the 8th, so yesterday is the 7th.
    expect(urls[1]).toBe('https://example.test/board?dates=20261007');
  });

  it('resolves to null rather than throwing when the feed fails', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      fetchNbaSnapshot({ fetchImpl, now: NOW, endpoint: 'https://example.test/board' }),
    ).resolves.toBeNull();
  });

  it('resolves to null when the feed answers with nothing usable', async () => {
    const fetchImpl = stubFetch([{ date: '2026-10-08T02:00:00Z' }]);
    await expect(
      fetchNbaSnapshot({ fetchImpl, now: NOW, endpoint: 'https://example.test/board' }),
    ).resolves.toBeNull();
  });

  it('drops incomplete entries instead of printing blank scorelines', async () => {
    const fetchImpl = stubFetch([
      // No scores on a finished game — ESPN does this mid-correction.
      event({ away: 'Miami Heat', home: 'Orlando Magic', state: 'post', date: '2026-10-08T00:00:00Z' }),
      // A finished game with both scores survives.
      event({ away: 'Phoenix Suns', home: 'Dallas Mavericks', awayScore: '104', homeScore: '110', state: 'post', date: '2026-10-08T01:00:00Z' }),
    ]);

    const snapshot = await fetchNbaSnapshot({ fetchImpl, now: NOW, endpoint: 'https://example.test/board' });
    expect(snapshot!.results.map((game) => game.scoreline)).toEqual([
      'Phoenix Suns 104, Dallas Mavericks 110',
    ]);
  });

  it('caps the result list so the block stays a summary', async () => {
    const finals = Array.from({ length: 9 }, (_, index) =>
      event({
        away: `Away ${index}`,
        home: `Home ${index}`,
        awayScore: '100',
        homeScore: '101',
        state: 'post',
        date: `2026-10-08T0${index % 5}:00:00Z`,
      }),
    );
    const snapshot = await fetchNbaSnapshot({
      fetchImpl: stubFetch(finals),
      now: NOW,
      endpoint: 'https://example.test/board',
    });
    expect(snapshot!.results).toHaveLength(5);
  });
});

describe('snapshot renderers', () => {
  const snapshot: NbaSnapshot = {
    builtAt: NOW.toISOString(),
    results: [{ scoreline: 'Boston Celtics 112, New York Knicks 104', status: 'Final' }],
    schedule: { count: 6, firstTip: '7:30 PM ET' },
  };

  it('stamps the snapshot as a build-time list, never as live scores', () => {
    const html = renderNbaSnapshotSection(snapshot);
    expect(html).toContain('NBA snapshot');
    expect(html).toContain('when this page was last built');
    expect(html).toContain('always fresher than this list');
    expect(html).toContain(snapshotStamp(snapshot));
    expect(html).toContain('Most recent results');
    expect(html).toContain('Boston Celtics 112, New York Knicks 104');
    expect(html).toContain('6 games scheduled today, first tip-off 7:30 PM ET');
  });

  it('summarises the board in one paragraph', () => {
    expect(renderNbaTonightLine(snapshot)).toBe(
      '<p class="seo-prerender__tonight">Tonight: 6 NBA games on the board, first tip-off 7:30 PM ET.</p>',
    );
  });

  it('says so when there is nothing scheduled, singular and plural alike', () => {
    expect(renderNbaTonightLine({ ...snapshot, schedule: { count: 0, firstTip: null } })).toContain(
      'No NBA games are scheduled today.',
    );
    expect(renderNbaTonightLine({ ...snapshot, schedule: { count: 1, firstTip: null } })).toContain(
      'Tonight: 1 NBA game on the board.',
    );
  });

  it('escapes anything the feed sends', () => {
    const hostile: NbaSnapshot = {
      builtAt: NOW.toISOString(),
      results: [{ scoreline: '<script>alert(1)</script>', status: '"quoted" & <b>' }],
      schedule: { count: 1, firstTip: '<img src=x onerror=1>' },
    };
    const html = renderNbaSnapshotSection(hostile);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&quot;quoted&quot; &amp; &lt;b&gt;');
    expect(html).not.toContain('<img src=x');
    // Section structure survives; only the data is escaped.
    expect(html).toContain('<h2 id="seo-snapshot-heading">NBA snapshot</h2>');
  });
});
