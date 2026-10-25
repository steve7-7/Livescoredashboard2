// Tests for the streams-live edge function's pure helpers and handler.
//
// The function file guards its `Deno.serve` entry point, so importing it here
// under Node exercises exactly the code that runs in production.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_UPCOMING,
  clearStreamsLiveCache,
  extractEvents,
  handleRequest,
  isLiveEvent,
  isUpcomingEvent,
  projectEvent,
} from './index';

/** One event in the provider's own shape, with the bloat it really sends. */
function providerEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: 16285053,
    slug: 'lazio-parma',
    customId: 'PdbsZdb',
    detailId: 1,
    startTimestamp: 1792867500,
    status: { code: 6, type: 'inprogress', description: '1st half' },
    time: { max: 2700, extra: 540, initial: 0, currentPeriodStartTimestamp: 1792867557 },
    homeTeam: {
      id: 2699,
      name: 'Lazio',
      slug: 'lazio',
      shortName: 'Lazio',
      nameCode: 'LAZ',
      userCount: 315606,
      teamColors: { primary: '#64b6e1', secondary: '#ffffff', text: '#ffffff' },
      fieldTranslations: { nameTranslation: { ar: 'لاتسيو', ru: 'Лацио' } },
      country: { name: 'Italy', alpha2: 'IT', alpha3: 'ITA' },
      sport: { id: 1, name: 'Football', slug: 'football' },
      subTeams: [],
      disabled: false,
      national: false,
    },
    awayTeam: {
      id: 2690,
      name: 'Parma',
      slug: 'parma',
      shortName: 'Parma',
      teamColors: { primary: '#ffffff' },
      fieldTranslations: { nameTranslation: { ar: 'بارما' } },
      country: { name: 'Italy', alpha2: 'IT' },
      subTeams: [],
    },
    homeScore: { current: 1, display: 1, period1: 1, normaltime: 1 },
    awayScore: { current: 0, display: 0, period1: 0, normaltime: 0 },
    tournament: {
      id: 33,
      name: 'Serie A',
      slug: 'serie-a',
      isLive: false,
      category: {
        id: 31,
        flag: 'italy',
        name: 'Italy',
        slug: 'italy',
        priority: 7,
        fieldTranslations: { nameTranslation: { ar: 'إيطاليا' } },
      },
      uniqueTournament: { id: 23, name: 'Serie A', slug: 'serie-a', userCount: 631235 },
      fieldTranslations: { nameTranslation: { ar: 'الدوري الإيطالي' } },
    },
    season: { id: 95836, name: 'Serie A 26/27', year: '26/27', editor: false },
    roundInfo: { round: 8 },
    changes: { changes: ['homeScore.period1'], changeTimestamp: 1792867708 },
    eventFilters: { level: ['top-competitions', 'pro'], gender: ['M'], category: ['club'] },
    varInProgress: { homeTeam: false, awayTeam: false },
    eventState: {},
    feedLocked: true,
    lastPeriod: 'period1',
    hasXg: true,
    hasGlobalHighlights: false,
    crowdsourcingDataDisplayEnabled: false,
    ...overrides,
  };
}

/** A fixture due to start within the coming-up window. */
function upcomingEvent(overrides: Record<string, unknown> = {}) {
  return providerEvent({
    id: 16285099,
    customId: 'soon',
    slug: 'roma-lazio',
    startTimestamp: Math.floor(Date.now() / 1000) + 60 * 60,
    status: { code: 1, type: 'notstarted' },
    homeTeam: { id: 1, name: 'Roma', shortName: 'Roma' },
    awayTeam: { id: 2, name: 'Lazio', shortName: 'Lazio' },
    homeScore: { current: 0 },
    awayScore: { current: 0 },
    ...overrides,
  });
}

describe('projectEvent', () => {
  it('keeps every field the stream cards read', () => {
    const projected = projectEvent(providerEvent())!;

    expect(projected.id).toBe(16285053);
    // The opaque id is what /stream/:id resolves — never drop it.
    expect(projected.customId).toBe('PdbsZdb');
    expect(projected.slug).toBe('lazio-parma');
    expect(projected.startTimestamp).toBe(1792867500);
    expect(projected.status).toEqual({ code: 6, type: 'inprogress', description: '1st half' });
    expect(projected.time).toEqual({ currentPeriodStartTimestamp: 1792867557 });
    expect(projected.homeTeam).toMatchObject({ name: 'Lazio', shortName: 'Lazio', nameCode: 'LAZ' });
    expect(projected.awayTeam).toMatchObject({ name: 'Parma' });
    expect(projected.homeScore).toEqual({ current: 1, display: 1 });
    expect(projected.awayScore).toEqual({ current: 0, display: 0 });
    expect(projected.tournament).toMatchObject({ name: 'Serie A', category: { name: 'Italy', flag: 'italy' } });
    expect(projected.season).toEqual({ year: '26/27' });
    expect(projected.roundInfo).toEqual({ round: 8 });
  });

  it('drops the payload the UI never reads', () => {
    const serialised = JSON.stringify(projectEvent(providerEvent()));

    for (const junk of [
      'fieldTranslations',
      'teamColors',
      'subTeams',
      'eventFilters',
      'varInProgress',
      'changes',
      'userCount',
      'crowdsourcingDataDisplayEnabled',
      'hasGlobalHighlights',
    ]) {
      expect(serialised).not.toContain(junk);
    }
  });

  it('keeps a full listing inside one reasonable payload', () => {
    const raw = JSON.stringify(providerEvent());
    const trimmed = JSON.stringify(projectEvent(providerEvent()));

    // Every field kept must earn its place in a 438-event response.
    expect(trimmed.length).toBeLessThan(700);
    expect(trimmed.length * 438).toBeLessThan(320_000);
    // Sanity: the real feed is several times larger than this fixture.
    expect(trimmed.length).toBeLessThan(raw.length);
  });

  it('keeps the flat AllSports fallback shape readable', () => {
    const flat = projectEvent({
      event_key: 123,
      event_home_team: 'Arsenal',
      event_away_team: 'Chelsea',
      event_final_result: '2 - 1',
      event_status: 'Live',
      league_name: 'Premier League',
      league_logo: 'https://example.test/pl.png',
      statistics: [{ type: 'Shots', value: 12 }],
    })!;

    expect(flat.event_home_team).toBe('Arsenal');
    expect(flat.event_status).toBe('Live');
    expect(flat.league_logo).toBe('https://example.test/pl.png');
    // Arrays of stats are dropped — a card never renders them.
    expect(flat.statistics).toBeUndefined();
  });

  it('returns null for values that are not objects', () => {
    expect(projectEvent(null)).toBeNull();
    expect(projectEvent('nope')).toBeNull();
    expect(projectEvent([1, 2, 3])).toBeNull();
  });
});

describe('isLiveEvent', () => {
  it('recognises the provider status shapes', () => {
    expect(isLiveEvent(providerEvent())).toBe(true);
    expect(isLiveEvent(providerEvent({ status: { type: 'inprogress', description: '2nd half' } }))).toBe(true);
    expect(isLiveEvent(providerEvent({ status: { type: 'live' } }))).toBe(true);
    expect(isLiveEvent(providerEvent({ status: { type: 'notstarted' } }))).toBe(false);
    expect(isLiveEvent(providerEvent({ status: { type: 'finished', finished: true } }))).toBe(false);
  });

  it('recognises flat provider status strings', () => {
    expect(isLiveEvent({ event_status: 'Live' })).toBe(true);
    expect(isLiveEvent({ status: 'inplay' })).toBe(true);
    expect(isLiveEvent({ event_status: 'Finished' })).toBe(false);
    expect(isLiveEvent({ event_status: 'Not Started' })).toBe(false);
  });
});

describe('extractEvents', () => {
  it('finds the event array inside every envelope the feed uses', () => {
    expect(extractEvents({ matches: { events: [{ id: 1 }] } })).toHaveLength(1);
    expect(extractEvents({ result: [{ id: 1 }, { id: 2 }] })).toHaveLength(2);
    expect(extractEvents([{ id: 1 }])).toHaveLength(1);
    expect(extractEvents({ matches: {} })).toEqual([]);
    expect(extractEvents(null)).toEqual([]);
  });
});

describe('handleRequest', () => {
  beforeEach(() => {
    clearStreamsLiveCache();
  });

  function upstreamResponse(events: unknown[], status = 200) {
    return new Response(JSON.stringify({ events }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  function request(method = 'GET') {
    return new Request('https://example.test/functions/v1/streams-live', { method });
  }

  it('serves the trimmed listing', async () => {
    const fetchImpl = vi.fn(async () => upstreamResponse([providerEvent()]));

    const response = await handleRequest(request(), { apiKey: 'test-key', fetchImpl });
    const body = (await response.json()) as { success: boolean; matches: unknown[]; liveCount: number };

    expect(response.status).toBe(200);
    expect(response.headers.get('X-Cache')).toBe('MISS');
    expect(body.success).toBe(true);
    expect(body.matches).toHaveLength(1);
    expect(body.liveCount).toBe(1);
    expect(JSON.stringify(body)).not.toContain('fieldTranslations');
  });

  it('sends only live fixtures while any are live', async () => {
    const fetchImpl = vi.fn(async () =>
      upstreamResponse([
        providerEvent(),
        providerEvent({ id: 2, customId: 'other', status: { type: 'finished', finished: true } }),
      ]),
    );

    const body = (await (await handleRequest(request(), { apiKey: 'k', fetchImpl })).json()) as {
      matches: Array<{ customId: string }>;
    };

    expect(body.matches).toHaveLength(1);
    expect(body.matches[0].customId).toBe('PdbsZdb');
  });

  it('keeps coming-up fixtures out of the playable grid and in their own list', async () => {
    const fetchImpl = vi.fn(async () => upstreamResponse([upcomingEvent()]));

    const body = (await (await handleRequest(request(), { apiKey: 'k', fetchImpl })).json()) as {
      matches: unknown[];
      liveCount: number;
      upcoming: Array<{ customId: string }>;
      upcomingCount: number;
    };

    // Nothing can play, so the grid is empty…
    expect(body.matches).toHaveLength(0);
    expect(body.liveCount).toBe(0);
    // …and the fixture still reaches the page, under "Coming up".
    expect(body.upcomingCount).toBe(1);
    expect(body.upcoming[0].customId).toBe('soon');
  });

  it('sorts coming-up fixtures by kick-off and caps the list', async () => {
    const soon = Array.from({ length: MAX_UPCOMING + 5 }, (_unused, index) =>
      upcomingEvent({
        id: 20_000 + index,
        customId: `soon-${index}`,
        // Each row kicks off a minute after the previous one.
        startTimestamp: Math.floor(Date.now() / 1000) + 60 * 60 + index * 60,
      }),
    );
    const fetchImpl = vi.fn(async () => upstreamResponse(soon));

    const body = (await (await handleRequest(request(), { apiKey: 'k', fetchImpl })).json()) as {
      upcoming: Array<{ customId: string }>;
      upcomingCount: number;
    };

    expect(body.upcomingCount).toBe(MAX_UPCOMING);
    // Nearest kick-off first, and the furthest five are dropped by the cap.
    expect(body.upcoming[0].customId).toBe('soon-0');
    expect(body.upcoming.map((row) => row.customId)).not.toContain(`soon-${MAX_UPCOMING}`);
  });

  it('ignores fixtures further out than the coming-up window', async () => {
    const fetchImpl = vi.fn(async () =>
      upstreamResponse([
        upcomingEvent({ customId: 'tonight' }),
        upcomingEvent({
          id: 30_001,
          customId: 'next-week',
          startTimestamp: Math.floor(Date.now() / 1000) + 8 * 24 * 60 * 60,
        }),
      ]),
    );

    const body = (await (await handleRequest(request(), { apiKey: 'k', fetchImpl })).json()) as {
      upcoming: Array<{ customId: string }>;
    };

    expect(body.upcoming.map((row) => row.customId)).toEqual(['tonight']);
  });

  it('never lists a finished fixture as coming up', async () => {
    const fetchImpl = vi.fn(async () =>
      upstreamResponse([
        upcomingEvent({ status: { type: 'finished', finished: true } }),
      ]),
    );

    const body = (await (await handleRequest(request(), { apiKey: 'k', fetchImpl })).json()) as {
      upcoming: unknown[];
      matches: unknown[];
    };

    expect(body.upcoming).toHaveLength(0);
    expect(body.matches).toHaveLength(0);
  });

  it('serves a warm page from cache instead of calling the provider again', async () => {
    const fetchImpl = vi.fn(async () => upstreamResponse([providerEvent()]));
    let clock = 1_000_000;
    const now = () => clock;

    const first = await handleRequest(request(), { apiKey: 'k', fetchImpl, now });
    clock += 30_000; // inside the 45 s window
    const second = await handleRequest(request(), { apiKey: 'k', fetchImpl, now });

    expect(first.headers.get('X-Cache')).toBe('MISS');
    expect(second.headers.get('X-Cache')).toBe('HIT');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(await second.json()).toEqual(await first.clone().json());
  });

  it('refetches once the cache expires', async () => {
    const fetchImpl = vi.fn(async () => upstreamResponse([providerEvent()]));
    let clock = 1_000_000;
    const now = () => clock;

    await handleRequest(request(), { apiKey: 'k', fetchImpl, now });
    clock += 46_000;
    const second = await handleRequest(request(), { apiKey: 'k', fetchImpl, now });

    expect(second.headers.get('X-Cache')).toBe('MISS');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('reports a missing key without calling the provider', async () => {
    const fetchImpl = vi.fn();

    const response = await handleRequest(request(), { fetchImpl });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ missing: 'RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('surfaces an upstream error instead of pretending the list is empty', async () => {
    const fetchImpl = vi.fn(async () => new Response('quota', { status: 429 }));

    const response = await handleRequest(request(), { apiKey: 'k', fetchImpl });

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ upstreamStatus: 429 });
  });

  it('rejects a non-JSON upstream body', async () => {
    const fetchImpl = vi.fn(async () => new Response('<html>gateway</html>', { status: 200 }));

    const response = await handleRequest(request(), { apiKey: 'k', fetchImpl });

    expect(response.status).toBe(502);
  });

  it('answers preflight and rejects other methods', async () => {
    const fetchImpl = vi.fn();

    const preflight = await handleRequest(request('OPTIONS'), { apiKey: 'k', fetchImpl });
    const post = await handleRequest(request('POST'), { apiKey: 'k', fetchImpl });

    expect(preflight.status).toBe(200);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(post.status).toBe(405);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('isUpcomingEvent', () => {
  const now = Date.UTC(2026, 9, 25, 18, 0, 0);

  it('accepts a fixture inside the window and rejects a finish time or no clock', () => {
    const inAnHour = { status: { type: 'notstarted' }, startTimestamp: Math.floor(now / 1000) + 3600 };

    expect(isUpcomingEvent(inAnHour, now)).toBe(true);
    expect(isUpcomingEvent({ ...inAnHour, startTimestamp: Math.floor(now / 1000) - 3600 }, now)).toBe(false);
    expect(isUpcomingEvent({ status: { type: 'notstarted' } }, now)).toBe(false);
    expect(isUpcomingEvent({ status: { type: 'notstarted' }, startTimestamp: 0 }, now)).toBe(false);
  });

  it('reads a millisecond timestamp too', () => {
    expect(isUpcomingEvent({ status: { type: 'notstarted' }, startTimestamp: now + 3600_000 }, now)).toBe(true);
  });

  it('tolerates a kick-off a minute ago (provider clock drift)', () => {
    const justKickedOff = { status: { type: 'notstarted' }, startTimestamp: Math.floor(now / 1000) - 60 };

    expect(isUpcomingEvent(justKickedOff, now)).toBe(true);
  });
});
