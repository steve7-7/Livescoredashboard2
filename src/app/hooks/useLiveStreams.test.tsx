import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import {
  matchBackupToFixtures,
  mergeFallbackMatches,
  normalizeStreamMatches,
  STREAMS_REFRESH_INTERVAL_MS,
  useLiveStreams,
} from './useLiveStreams';
import { clearStreamCoverageCache } from '@/app/services/streamCoverage';
import {
  clearCachedStreamListing,
  readCachedStreamListing,
  writeCachedStreamListing,
} from '@/app/services/streamListingCache';
import type { Match } from '@/app/data/mockData';
import {
  clearUpcomingFallbackCache,
  type FallbackMatch,
} from '@/app/services/fallbackStreams';

/** The listing moved to its own function (`/functions/v1/streams-live`). */
const isListingUrl = (url: unknown) => String(url).includes('streams-live');

const liveFootballEvent = {
  id: 10,
  homeTeam: { name: 'Arsenal' },
  awayTeam: { name: 'Chelsea' },
  homeScore: { current: 2 },
  awayScore: { current: 1 },
  status: { type: 'inprogress' },
  tournament: { name: 'Premier League' },
  time: { minute: 72 },
};

function HookProbe() {
  const {
    matches,
    upcoming,
    loading,
    error,
    usingDemoData,
    coverage,
    coverageNote,
    streamLinksAvailable,
    fallbackActive,
    fallbackMode,
    updatedAt,
  } = useLiveStreams();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="count">{matches.length}</span>
      <span data-testid="upcoming-count">{upcoming.length}</span>
      <span data-testid="upcoming-teams">
        {upcoming.map((match) => `${match.homeTeam}@${match.startsAt ?? 'na'}`).join(',')}
      </span>
      <span data-testid="upcoming-playable">
        {upcoming.filter((match) => match.streamId || match.streamUrl).length}
      </span>
      <span data-testid="teams">{matches.map((match) => match.homeTeam).join(',')}</span>
      <span data-testid="error">{error ?? ''}</span>
      <span data-testid="demo">{String(usingDemoData)}</span>
      <span data-testid="coverage">{coverage}</span>
      <span data-testid="coverage-note">{coverageNote ?? ''}</span>
      <span data-testid="links">{String(streamLinksAvailable)}</span>
      <span data-testid="fallback">{String(fallbackActive)}</span>
      <span data-testid="fallback-mode">{fallbackMode}</span>
      <span data-testid="first-url">{matches[0]?.streamUrl ?? ''}</span>
      <span data-testid="updated">{updatedAt ?? ''}</span>
      <span data-testid="unavailable">
        {matches.filter((match) => match.streamUnavailable).length}
      </span>
    </div>
  );
}

beforeEach(() => {
  clearStreamCoverageCache();
  // The upcoming list is cached for five minutes inside the service; without
  // this a test would inherit the previous test's fixtures.
  clearUpcomingFallbackCache();
  // The hook now paints the last good listing from localStorage. Without this
  // a test would inherit the previous test's cache and never reach the
  // empty-state branches it is asserting on.
  clearCachedStreamListing();
  vi.stubGlobal(
    'fetch',
    () =>
      Promise.resolve(
        new Response(JSON.stringify({ success: true, matches: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearUpcomingFallbackCache();
  clearCachedStreamListing();
  // The refresh tests flip this to simulate a background tab.
  setVisibility('visible');
});

/** jsdom has no way to set visibilityState, so define it for the tests. */
function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

/**
 * The stream provider's real `/all-match` payload (captured from production):
 * a Sofascore-style event with objects for teams/scores/status, a leading
 * space in some league labels, and both a numeric scoreboard `id` and the
 * opaque `customId` that `/link/{id}` actually resolves.
 */
const realProviderEvent = {
  id: 16363890,
  customId: 'lsI',
  slug: 'tottenham-hotspur-coventry-city',
  startTimestamp: 1792436400,
  homeTeam: { name: 'Tottenham Hotspur', shortName: 'Tottenham' },
  awayTeam: { name: 'Coventry City', shortName: 'Coventry' },
  homeScore: { current: 2, display: 2 },
  awayScore: { current: 1, display: 1 },
  status: { code: 7, type: 'inprogress', description: '2nd half' },
  tournament: {
    name: 'Premier League',
    uniqueTournament: { name: 'Premier League' },
    category: { name: 'England' },
  },
  time: { currentPeriodStartTimestamp: Math.floor(Date.now() / 1000) - 10 * 60 },
};

describe('stream match normalization', () => {
  it('maps the real provider listing to watchable cards', () => {
    const matches = normalizeStreamMatches({ matches: { events: [realProviderEvent] } });

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      id: '16363890',
      // customId is the only value the provider's /link/{id} resolves.
      streamId: 'lsI',
      streamUnavailable: false,
      homeTeam: 'Tottenham Hotspur',
      awayTeam: 'Coventry City',
      homeScore: 2,
      awayScore: 1,
      status: 'live',
      league: 'Premier League',
    });
    expect(matches[0].time).toMatch(/'$/);
    expect(matches[0].kickoffAt).toBe('2026-10-19T19:00:00.000Z');
  });

  it('trims provider league labels that arrive with a leading space', () => {
    const matches = normalizeStreamMatches({
      matches: {
        events: [
          {
            ...realProviderEvent,
            customId: 'unbsvnb',
            tournament: { uniqueTournament: { name: ' Premier Division' } },
          },
        ],
      },
    });

    expect(matches[0].league).toBe('Premier Division');
  });

  it('keeps scores-only fallback rows in preview mode', () => {
    const matches = normalizeStreamMatches({
      matches: [{ ...realProviderEvent, _streamUnavailable: true }],
    });

    expect(matches[0].streamUnavailable).toBe(true);
    expect(matches[0].streamId).toBeUndefined();
  });

  it('unwraps nested provider events and keeps football only', () => {
    const matches = normalizeStreamMatches({
      matches: {
        events: [
          liveFootballEvent,
          {
            ...liveFootballEvent,
            id: 11,
            tournament: { name: 'NBA' },
          },
          {
            ...liveFootballEvent,
            id: 12,
            status: { type: 'finished' },
          },
        ],
      },
    });

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      id: '10',
      sport: 'football',
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      homeScore: 2,
      awayScore: 1,
      status: 'live',
    });
  });
});

describe('useLiveStreams', () => {
  it('loads cards from the listing and does not fall back on a quiet day', async () => {
    vi.stubGlobal(
      'fetch',
      () =>
        Promise.resolve(
          new Response(JSON.stringify({ success: true, matches: [liveFootballEvent] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
    );

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('count').textContent).toBe('1');
    expect(screen.getByTestId('teams').textContent).toBe('Arsenal');
    expect(screen.getByTestId('demo').textContent).toBe('false');
    expect(screen.getByTestId('error').textContent).toBe('');
  });

  it('uses clearly reported demo matches when the listing endpoint fails', async () => {
    vi.stubGlobal(
      'fetch',
      () =>
        Promise.resolve(
          new Response(JSON.stringify({ error: 'Streams listing is not configured' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
    );

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('count').textContent).toBe('3');
    expect(screen.getByTestId('demo').textContent).toBe('true');
    expect(screen.getByTestId('error').textContent).toMatch(/Showing demo cards/);
  });

  it('stops advertising Watch when the provider returns no playable stream', async () => {
    // Listing is healthy; every per-match link comes back empty — exactly the
    // production state when the RapidAPI plan/quota is exhausted.
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      const body = isListingUrl(url)
        ? {
            success: true,
            streamLinksAvailable: true,
            matches: {
              events: [
                realProviderEvent,
                {
                  ...realProviderEvent,
                  id: 16421072,
                  customId: 'tgbsjhb',
                  tournament: { uniqueTournament: { name: 'LaLiga' } },
                },
              ],
            },
          }
        : { error: 'Stream API request failed with status 500', details: '{"url":""}' };
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('coverage').textContent).toBe('unavailable'));
    expect(screen.getByTestId('links').textContent).toBe('false');
    expect(screen.getByTestId('unavailable').textContent).toBe('2');
    expect(screen.getByTestId('coverage-note').textContent).toMatch(/temporarily unavailable/);
    // Still live scores — only the video promise is withdrawn.
    expect(screen.getByTestId('demo').textContent).toBe('false');
    expect(screen.getByTestId('count').textContent).toBe('2');
  });

  it('keeps Watch on cards when the provider serves playable links', async () => {
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      const body = isListingUrl(url)
        ? { success: true, streamLinksAvailable: true, matches: { events: [realProviderEvent] } }
        : { success: true, streamUrl: 'https://hls.example.test/master.m3u8' };
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('coverage').textContent).toBe('available'));
    expect(screen.getByTestId('links').textContent).toBe('true');
    expect(screen.getByTestId('unavailable').textContent).toBe('0');
    expect(screen.getByTestId('coverage-note').textContent).toBe('');
  });

  it('serves video from the backup provider when the primary returns no links', async () => {
    const backupMatch = {
      match_time: '1792790400',
      match_status: 'live',
      home_team_name: 'Tottenham Hotspur',
      away_team_name: 'Coventry City',
      homeTeamScore: '1',
      awayTeamScore: '0',
      league_name: 'Premier League',
      servers: [
        {
          name: 'Server 1',
          type: 'direct',
          url: 'https://cdn.example.test/live/spurs.m3u8?auth=1',
        },
      ],
    };

    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes('/stream-fallback')
        ? { success: true, provider: '1xapi', matches: [backupMatch] }
        : isListingUrl(url)
          ? {
              success: true,
              streamLinksAvailable: true,
              matches: {
                events: [
                  realProviderEvent,
                  {
                    ...realProviderEvent,
                    id: 2,
                    customId: 'abc',
                    homeTeam: { name: 'Arsenal' },
                    awayTeam: { name: 'Chelsea' },
                  },
                ],
              },
            }
          : { error: 'Stream API request failed with status 500' };
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('fallback').textContent).toBe('true'));
    expect(screen.getByTestId('coverage').textContent).toBe('available');
    expect(screen.getByTestId('links').textContent).toBe('true');
    // Backup card for the fixture that could play (Spurs/Coventry) + the
    // score-only card the backup source did not cover (Arsenal/Chelsea).
    expect(screen.getByTestId('count').textContent).toBe('2');
    expect(screen.getByTestId('unavailable').textContent).toBe('1');
    expect(screen.getByTestId('first-url').textContent).toContain('.m3u8');
    expect(screen.getByTestId('coverage-note').textContent).toMatch(/backup source/i);
  });

  it('uses the backup provider when the primary listing endpoint fails outright', async () => {
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/stream-fallback')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              matches: [
                {
                  match_status: 'live',
                  home_team_name: 'Boca Juniors',
                  away_team_name: 'River Plate',
                  league_name: 'Liga Profesional',
                  servers: [
                    { name: 'S1', type: 'direct', url: 'https://cdn.example.test/boca.m3u8' },
                  ],
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ error: 'Streams listing is not configured' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('demo').textContent).toBe('false');
    expect(screen.getByTestId('error').textContent).toBe('');
    expect(screen.getByTestId('count').textContent).toBe('1');
    expect(screen.getByTestId('teams').textContent).toBe('Boca Juniors');
    expect(screen.getByTestId('fallback').textContent).toBe('true');
  });
});

describe('mergeFallbackMatches', () => {
  const card = (id: string, homeTeam: string, awayTeam: string): Match => ({
    id,
    sport: 'football',
    homeTeam,
    awayTeam,
    homeScore: 0,
    awayScore: 0,
    status: 'live',
    time: 'LIVE',
    league: 'League',
  });

  const backup = (homeTeam: string, awayTeam: string): FallbackMatch => ({
    ...card(`alt-${homeTeam}`, homeTeam, awayTeam),
    streamUrl: 'https://cdn.example.test/s.m3u8',
    streamServers: [{ name: 'S1', type: 'direct', url: 'https://cdn.example.test/s.m3u8' }],
    streamSource: 'fallback',
    streamUnavailable: false,
  });

  it('replaces the primary card for a fixture the backup source can play', () => {
    const merged = mergeFallbackMatches(
      [card('1', 'Arsenal', 'Chelsea'), card('2', 'Spurs', 'Coventry')],
      [backup('Arsenal', 'Chelsea')],
    );

    expect(merged).toHaveLength(2);
    // The playable card leads and the dead duplicate is gone.
    expect(merged[0].streamUrl).toContain('.m3u8');
    expect(merged.filter((match) => match.homeTeam === 'Arsenal')).toHaveLength(1);
    expect(merged[1].homeTeam).toBe('Spurs');
  });

  it('matches names case- and punctuation-insensitively', () => {
    const merged = mergeFallbackMatches(
      [card('1', "Nott'm Forest", 'Wolves')],
      [backup('Nottm Forest', 'Wolves')],
    );

    expect(merged).toHaveLength(1);
    expect(merged[0].streamSource).toBe('fallback');
  });

  it('leaves the primary list untouched when the backup has nothing', () => {
    const primary = [card('1', 'Arsenal', 'Chelsea')];
    expect(mergeFallbackMatches(primary, [])).toBe(primary);
  });
});

describe('useLiveStreams — automatic refresh', () => {
  /** A listing response whose cards change per call, so refreshes are visible. */
  function listingFetch() {
    let call = 0;
    const mock = vi.fn(async () => {
      call += 1;
      const event = { ...liveFootballEvent, homeTeam: { name: call === 1 ? 'Arsenal' : 'Liverpool' } };
      return new Response(JSON.stringify({ success: true, matches: [event] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', mock);
    return mock;
  }

  const listingCalls = (mock: ReturnType<typeof vi.fn>) =>
    mock.mock.calls.filter(([url]) => isListingUrl(url)).length;

  it('polls the listing once a minute while the tab is visible', async () => {
    vi.useFakeTimers();
    try {
      const mock = listingFetch();

      render(<HookProbe />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });

      expect(screen.getByTestId('teams').textContent).toBe('Arsenal');
      expect(listingCalls(mock)).toBe(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(STREAMS_REFRESH_INTERVAL_MS);
      });

      expect(listingCalls(mock)).toBe(2);
      expect(screen.getByTestId('teams').textContent).toBe('Liverpool');
      // A background refresh must not blank the page behind a spinner.
      expect(screen.getByTestId('loading').textContent).toBe('false');
    } finally {
      vi.useRealTimers();
    }
  });

  it('stamps the page with the time it was refreshed', async () => {
    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('updated').textContent).toMatch(/^\d{13}$/);
  });

  it('stops polling while the tab is hidden and catches up when it returns', async () => {
    vi.useFakeTimers();
    try {
      const mock = listingFetch();

      render(<HookProbe />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(listingCalls(mock)).toBe(1);

      await act(async () => {
        setVisibility('hidden');
        await vi.advanceTimersByTimeAsync(STREAMS_REFRESH_INTERVAL_MS * 3);
      });
      expect(listingCalls(mock)).toBe(1);

      await act(async () => {
        setVisibility('visible');
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(listingCalls(mock)).toBe(2);

      // …and the timer is running again.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(STREAMS_REFRESH_INTERVAL_MS);
      });
      expect(listingCalls(mock)).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the cards already on screen when a background refresh fails', async () => {
    vi.useFakeTimers();
    try {
      let call = 0;
      const mock = vi.fn(async () => {
        call += 1;
        if (call === 1) {
          return new Response(JSON.stringify({ success: true, matches: [liveFootballEvent] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        throw new TypeError('Failed to fetch');
      });
      vi.stubGlobal('fetch', mock);

      render(<HookProbe />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByTestId('count').textContent).toBe('1');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(STREAMS_REFRESH_INTERVAL_MS);
      });

      // The listing is stale but still displayed — not replaced with demo cards.
      expect(screen.getByTestId('count').textContent).toBe('1');
      expect(screen.getByTestId('demo').textContent).toBe('false');
      expect(screen.getByTestId('error').textContent).not.toBe('');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('useLiveStreams — per-match backup rescue', () => {
  /** A listing with two fixtures; only one of them has a working link. */
  function stubPartialOutage(backupMatches: unknown[] = []) {
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/stream-fallback')) {
        return Promise.resolve(
          new Response(JSON.stringify({ success: true, matches: backupMatches }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (isListingUrl(url)) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              streamLinksAvailable: true,
              matches: {
                events: [
                  { ...realProviderEvent, customId: 'ok', homeTeam: { name: 'Arsenal' }, awayTeam: { name: 'Chelsea' } },
                  { ...realProviderEvent, id: 2, customId: 'dead', homeTeam: { name: 'Roma' }, awayTeam: { name: 'Lazio' } },
                ],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      // The provider is healthy (one link works) but Roma/Lazio has none.
      const body = url.includes('/stream/ok')
        ? { success: true, streamUrl: 'https://hls.example.test/arsenal.m3u8' }
        : { error: 'Stream API request failed with status 500', details: '{"url":""}' };
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });
  }

  const romaBackup = {
    match_status: 'live',
    home_team_name: 'Roma',
    away_team_name: 'Lazio',
    league_name: 'Serie A',
    servers: [{ name: 'S1', type: 'direct', url: 'https://cdn.example.test/roma.m3u8' }],
  };

  it('rescues a fixture the provider cannot play even when coverage is healthy', async () => {
    stubPartialOutage([romaBackup]);

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('fallback-mode').textContent).toBe('partial'));
    // The provider itself is fine — this is not a full outage.
    expect(screen.getByTestId('coverage').textContent).toBe('available');
    expect(screen.getByTestId('links').textContent).toBe('true');
    // Both cards stay; the dead one is now backed by the backup source.
    expect(screen.getByTestId('count').textContent).toBe('2');
    expect(screen.getByTestId('unavailable').textContent).toBe('0');
    // Rescue replaces cards in place: the provider's order is preserved.
    expect(screen.getByTestId('teams').textContent).toBe('Arsenal,Roma');
    expect(screen.getByTestId('coverage-note').textContent).toMatch(/backup source/i);
    expect(screen.getByTestId('coverage-note').textContent).not.toMatch(/main stream provider is down/i);
  });

  it('never adds a card the page was not already showing', async () => {
    stubPartialOutage([
      romaBackup,
      {
        match_status: 'live',
        home_team_name: 'Boca Juniors',
        away_team_name: 'River Plate',
        league_name: 'Liga Profesional',
        servers: [{ name: 'S1', type: 'direct', url: 'https://cdn.example.test/boca.m3u8' }],
      },
    ]);

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('fallback-mode').textContent).toBe('partial'));
    expect(screen.getByTestId('count').textContent).toBe('2');
    expect(screen.getByTestId('teams').textContent).not.toContain('Boca');
  });

  it('leaves the cards honestly dead when the backup cannot cover them', async () => {
    stubPartialOutage([]);

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('coverage').textContent).toBe('available'));
    expect(screen.getByTestId('fallback-mode').textContent).toBe('none');
    expect(screen.getByTestId('unavailable').textContent).toBe('1');
    expect(screen.getByTestId('coverage-note').textContent).toBe('');
  });
});

describe('matchBackupToFixtures', () => {
  const dead = {
    id: 'dead-1',
    homeTeam: 'Roma',
    awayTeam: 'Lazio',
  } as Match;
  const backup = (home: string, away: string): FallbackMatch =>
    ({
      id: `alt-${home}`,
      homeTeam: home,
      awayTeam: away,
      streamUrl: 'https://cdn.example.test/x.m3u8',
      streamServers: [{ name: 'S1', type: 'direct', url: 'https://cdn.example.test/x.m3u8' }],
      streamSource: 'fallback',
    }) as FallbackMatch;

  it('pairs a dead card with the backup card for the same fixture', () => {
    const paired = matchBackupToFixtures([dead], [backup('Roma', 'Lazio')]);

    expect(paired.get('dead-1')?.homeTeam).toBe('Roma');
  });

  it('matches through case, punctuation and spacing differences', () => {
    const paired = matchBackupToFixtures([dead], [backup('  ROMA ', 'Làzio')]);

    expect(paired.size).toBe(1);
  });

  it('ignores backup cards for fixtures that are not dead', () => {
    const paired = matchBackupToFixtures([dead], [backup('Boca Juniors', 'River Plate')]);

    expect(paired.size).toBe(0);
  });
});

describe('useLiveStreams — last good listing', () => {
  function cachedMatch(overrides: Partial<Match> = {}): Match {
    return {
      id: 'cached-1',
      streamId: 'cached-id',
      sport: 'football',
      homeTeam: 'Inter',
      awayTeam: 'Milan',
      homeScore: 1,
      awayScore: 1,
      status: 'live',
      time: "40'",
      league: 'Serie A',
      ...overrides,
    } as Match;
  }

  it('paints the previous listing before the first request resolves', () => {
    writeCachedStreamListing([cachedMatch()], true, Date.now() - 60_000);
    // A fetch that never settles: only the cache can put cards on screen.
    vi.stubGlobal('fetch', () => new Promise<Response>(() => {}));

    render(<HookProbe />);

    expect(screen.getByTestId('count').textContent).toBe('1');
    expect(screen.getByTestId('teams').textContent).toBe('Inter');
    expect(screen.getByTestId('updated').textContent).not.toBe('');
  });

  it('keeps the cached listing when the refresh fails, instead of showing demo cards', async () => {
    writeCachedStreamListing([cachedMatch()], true, Date.now() - 60_000);
    vi.stubGlobal(
      'fetch',
      () => Promise.reject(new TypeError('Failed to fetch')),
    );

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('demo').textContent).toBe('false');
    expect(screen.getByTestId('count').textContent).toBe('1');
    expect(screen.getByTestId('teams').textContent).toBe('Inter');
    expect(screen.getByTestId('error').textContent).toMatch(/last known listing/i);
  });

  it('stores a good listing for the next visit', async () => {
    vi.stubGlobal(
      'fetch',
      () =>
        Promise.resolve(
          new Response(JSON.stringify({ success: true, matches: [liveFootballEvent] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
    );

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    const cached = readCachedStreamListing();
    expect(cached?.matches.map((m) => m.homeTeam)).toEqual(['Arsenal']);
    expect(cached?.streamLinksAvailable).toBe(true);
  });
});

describe('useLiveStreams — steady state during a long outage', () => {
  /**
   * The provider is down and the backup is carrying the video. A background
   * refresh then succeeds against the primary listing — which still has no
   * playable links. The backup cards must survive it, or the page would strip
   * the only working streams off the screen a minute after loading.
   */
  it('keeps the backup cards through a background refresh while the provider is down', async () => {
    vi.useFakeTimers();
    try {
      const backupRow = {
        match_status: 'live',
        home_team_name: 'Tottenham Hotspur',
        away_team_name: 'Coventry City',
        league_name: 'Premier League',
        servers: [{ name: 'S1', type: 'direct', url: 'https://cdn.example.test/spurs.m3u8' }],
      };

      vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/stream-fallback')) {
          return Promise.resolve(
            new Response(JSON.stringify({ success: true, matches: [backupRow] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }
        if (isListingUrl(url)) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                success: true,
                streamLinksAvailable: true,
                matches: { events: [realProviderEvent] },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        // Every per-match link is dead.
        return Promise.resolve(
          new Response(JSON.stringify({ error: 'Stream API request failed with status 500' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      });

      render(<HookProbe />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });

      expect(screen.getByTestId('fallback-mode').textContent).toBe('primary-down');
      expect(screen.getByTestId('first-url').textContent).toContain('.m3u8');

      // One background poll later.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(STREAMS_REFRESH_INTERVAL_MS);
      });

      expect(screen.getByTestId('first-url').textContent).toContain('.m3u8');
      expect(screen.getByTestId('count').textContent).toBe('1');
      expect(screen.getByTestId('fallback-mode').textContent).toBe('primary-down');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('useLiveStreams — upcoming fixtures', () => {
  afterEach(() => {
    clearUpcomingFallbackCache();
    vi.unstubAllGlobals();
  });

  /** A provider row that has not kicked off yet (Sofascore-style shape). */
  const upcomingEvent = {
    id: 501,
    customId: 'sched-501',
    homeTeam: { name: 'Boca Juniors' },
    awayTeam: { name: 'River Plate' },
    status: { type: 'notstarted' },
    startTimestamp: Math.floor(Date.now() / 1000) + 3600,
    tournament: { name: 'Liga Profesional' },
  };

  it('carries the listing’s own upcoming fixtures into their own collection', async () => {
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      const body = isListingUrl(url)
        ? { success: true, streamLinksAvailable: true, matches: [liveFootballEvent], upcoming: [upcomingEvent] }
        : { success: true, matches: [] };
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('upcoming-count').textContent).toBe('1'));
    // The scheduled fixture must not appear among the live cards.
    expect(screen.getByTestId('count').textContent).toBe('1');
    expect(screen.getByTestId('teams').textContent).toBe('Arsenal');
    // …and it must not carry anything that could be played.
    expect(screen.getByTestId('upcoming-playable').textContent).toBe('0');
    expect(screen.getByTestId('upcoming-teams').textContent).toMatch(/^Boca Juniors@\d+$/);
  });

  it('asks the backup provider when the primary sends no upcoming fixtures', async () => {
    const requested: string[] = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);

      if (url.includes('status=upcoming')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              status: 'upcoming',
              matches: [
                {
                  match_time: String(Math.floor(Date.now() / 1000) + 2700),
                  match_status: 'vs',
                  home_team_name: 'Sevilla',
                  away_team_name: 'Betis',
                  league_name: 'LaLiga',
                  servers: [],
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }

      return Promise.resolve(
        new Response(
          JSON.stringify({ success: true, streamLinksAvailable: true, matches: [liveFootballEvent] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('upcoming-count').textContent).toBe('1'));
    expect(requested.some((url) => url.includes('status=upcoming'))).toBe(true);
    expect(screen.getByTestId('upcoming-teams').textContent).toContain('Sevilla');
    expect(screen.getByTestId('upcoming-playable').textContent).toBe('0');
  });

  it('keeps the upcoming section empty — not broken — when both sources fail', async () => {
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('status=upcoming')) {
        return Promise.resolve(
          new Response(JSON.stringify({ success: false, error: 'quota exhausted' }), {
            status: 502,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ success: true, streamLinksAvailable: true, matches: [liveFootballEvent] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('1'));
    expect(screen.getByTestId('upcoming-count').textContent).toBe('0');
    // A failed fixture lookup must never surface as a page-level error.
    expect(screen.getByTestId('error').textContent).toBe('');
  });
});
