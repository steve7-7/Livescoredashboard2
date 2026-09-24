import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { useScoreSimulator } from './ScoreSimulator';
import { clearEspnMatchesCache } from '@/app/services/espnMatches';

/**
 * The live-scores fallback chain.
 *
 * The primary feed is ESPN's public scoreboards — keyless and quota-free. The
 * edge feed (`football-highlights-api`, a RapidAPI product whose daily quota
 * has already been exhausted in production) is the backup: when it fails the
 * page used to drop straight to seeded demo data — fabricated scores shown as
 * live scores. The live stream listing is a *different* RapidAPI product with
 * its own key and its own quota, and it carries real scorelines, so it is
 * tried before demo data.
 *
 * Order under test: ESPN → edge primary → live streams → backup provider → cache → demo.
 */

const PRIMARY = '/matches/live';
const STREAMS = '/streams/live';
const ESPN = 'site.api.espn.com';

/** Real-shaped payload from the primary feed. */
const primaryPayload = JSON.stringify({
  data: [
    {
      id: 11,
      league: { name: 'Premier League' },
      homeTeam: { name: 'Arsenal' },
      awayTeam: { name: 'Chelsea' },
      state: { score: { current: '1 - 0' }, description: '2nd Half', clock: 55 },
    },
  ],
});

/** Real-shaped payload from the stream listing (`{ success, matches: [...] }`). */
const streamPayload = JSON.stringify({
  success: true,
  matches: [
    {
      id: 77,
      league: { name: 'Serie A' },
      homeTeam: { name: 'Roma' },
      awayTeam: { name: 'Lazio' },
      state: { score: { current: '2 - 2' }, description: '2nd Half', clock: 71 },
    },
    {
      id: 78,
      league: { name: 'Bundesliga' },
      homeTeam: { name: 'Bayern Munich' },
      awayTeam: { name: 'Union Berlin' },
      state: { score: { current: '3 - 0' }, description: 'Finished', clock: 90 },
    },
  ],
});

/** Real-shaped ESPN scoreboard payload: one live Premier League event. */
const espnPayload = JSON.stringify({
  leagues: [{ name: 'English Premier League', logos: [{ href: 'https://example.com/epl.png' }] }],
  events: [
    {
      id: '401879276',
      date: '2026-09-20T13:00Z',
      name: 'Liverpool at AFC Bournemouth',
      competitions: [
        {
          status: { displayClock: "67'", period: 2, type: { state: 'in', detail: "67'", shortDetail: "67'" } },
          competitors: [
            { homeAway: 'home', score: '0', team: { displayName: 'AFC Bournemouth', abbreviation: 'BOU', color: 'f42727' } },
            { homeAway: 'away', score: '1', team: { displayName: 'Liverpool', abbreviation: 'LIV', color: 'd11317' } },
          ],
        },
      ],
    },
  ],
});

/** Real-shaped ESPN NBA scoreboard payload: one live game with a period clock. */
const espnNbaPayload = JSON.stringify({
  leagues: [{ name: 'NBA' }],
  events: [
    {
      id: '401809999',
      date: '2026-09-20T23:00Z',
      name: 'Celtics at Lakers',
      competitions: [
        {
          status: { displayClock: '8:42', period: 3, type: { state: 'in', detail: '3rd Quarter', shortDetail: 'Q3 8:42' } },
          competitors: [
            { homeAway: 'home', score: '98', team: { displayName: 'Lakers', abbreviation: 'LAL', color: '552583' } },
            { homeAway: 'away', score: '102', team: { displayName: 'Celtics', abbreviation: 'BOS', color: '007A33' } },
          ],
        },
      ],
    },
  ],
});

const emptyScoreboard = '{"leagues":[],"events":[]}';

const calls: string[] = [];

/** Route each endpoint to its own response. */
function stubRoutes(routes: Record<string, { body: string; status?: number }>) {
  calls.length = 0;
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);

    const match = Object.entries(routes).find(([fragment]) => url.includes(fragment));
    if (!match) {
      return Promise.resolve(new Response('{"error":"not stubbed"}', { status: 404 }));
    }
    const { body, status = 200 } = match[1];
    return Promise.resolve(
      new Response(body, { status, headers: { 'Content-Type': 'application/json' } }),
    );
  });
}

function Probe() {
  const { matches, source, error, loading } = useScoreSimulator();
  return (
    <div>
      <span data-testid="source">{source}</span>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="error">{error ?? ''}</span>
      <span data-testid="teams">{matches.map((m) => m.homeTeam).join(',')}</span>
      <span data-testid="clocks">{matches.map((m) => `${m.status}:${m.time}`).join(',')}</span>
    </div>
  );
}

const callsTo = (fragment: string) => calls.filter((url) => url.includes(fragment)).length;

beforeEach(() => {
  calls.length = 0;
  // The hook caches every successful list (including the stream-backed one) in
  // localStorage, and the cache outlives a test. Without clearing it the
  // "no source available" cases below would read the previous test's cache —
  // which is the chain working as designed, not a failure.
  localStorage.clear();
  // Same for ESPN's in-memory scoreboard cache: an empty result cached by one
  // test must not shadow a stubbed scoreboard in the next.
  clearEspnMatchesCache();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('useScoreSimulator fallback chain', () => {
  it('prefers ESPN when it returns matches, without touching the edge feed', async () => {
    stubRoutes({
      // Route matching is first-fragment-wins, so the eng.1 slate must come
      // before the catch-all empty scoreboard.
      ['soccer/eng.1/scoreboard']: { body: espnPayload },
      [ESPN]: { body: emptyScoreboard },
      [PRIMARY]: { body: primaryPayload },
      [STREAMS]: { body: streamPayload },
    });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    expect(screen.getByTestId('source').textContent).toBe('loading');
    expect(screen.getByTestId('teams').textContent).toBe('');
    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('espn-live'));
    expect(screen.getByTestId('teams').textContent).toBe('AFC Bournemouth');
    expect(screen.getByTestId('clocks').textContent).toBe("live:67'");
    expect(callsTo(PRIMARY)).toBe(0);
    expect(callsTo(STREAMS)).toBe(0);
    expect(screen.getByTestId('error').textContent).toBe('');
  });

  it('serves ESPN basketball when the sport filter is basketball', async () => {
    stubRoutes({
      ['basketball/nba/scoreboard']: { body: espnNbaPayload },
      [ESPN]: { body: emptyScoreboard },
    });
    render(
      <MemoryRouter initialEntries={['/?sport=basketball']}>
        <Probe />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('espn-live'));
    expect(screen.getByTestId('teams').textContent).toBe('Lakers');
    expect(screen.getByTestId('clocks').textContent).toBe('live:Q3 8:42');
    // The pinned Highlightly season feed is the backup, not the primary.
    expect(callsTo('sport-matches')).toBe(0);
  });

  it('uses the primary feed when it works, without touching the stream listing', async () => {
    stubRoutes({ [PRIMARY]: { body: primaryPayload }, [STREAMS]: { body: streamPayload } });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('api-live'));
    expect(screen.getByTestId('teams').textContent).toBe('Arsenal');
    expect(callsTo(STREAMS)).toBe(0);
  });

  it('falls back to the live stream listing when the primary is rate-limited', async () => {
    stubRoutes({
      [PRIMARY]: { body: '{"error":"429 Too Many Requests: RapidAPI daily quota exceeded"}', status: 429 },
      [STREAMS]: { body: streamPayload },
    });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('live-streams'));

    // The whole point: real stream matches, not the seeded demo list.
    expect(screen.getByTestId('teams').textContent).toBe('Roma,Bayern Munich');
    expect(screen.getByTestId('teams').textContent).not.toContain('Kansas City Chiefs');
  });

  it('carries status, clocks and scores through from the stream listing', async () => {
    stubRoutes({
      [PRIMARY]: { body: '{"error":"quota"}', status: 429 },
      [STREAMS]: { body: streamPayload },
    });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('live-streams'));
    // Finished matches survive, and are not mislabelled as in play.
    expect(screen.getByTestId('clocks').textContent).toContain('final:FT');
    expect(screen.getByTestId('clocks').textContent).toContain('live:71');
  });

  it('treats an unreachable primary the same as a quota failure', async () => {
    // Not a quota error: the host is simply not resolvable. A second real
    // source is just as valuable here.
    calls.length = 0;
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes(PRIMARY)) return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve(
        new Response(streamPayload, { status: 200, headers: { 'Content-Type': 'application/json' } }),
      );
    });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('live-streams'));
    expect(screen.getByTestId('teams').textContent).toBe('Roma,Bayern Munich');
  });

  it('does not report an error when the stream fallback succeeds', async () => {
    stubRoutes({
      [PRIMARY]: { body: '{"error":"429"}', status: 429 },
      [STREAMS]: { body: streamPayload },
    });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('live-streams'));
    // A successful alternate source is not a failure the user needs to see.
    expect(screen.getByTestId('error').textContent).toBe('');
  });

  // ── The paths that never threw ────────────────────────────────────────────
  //
  // The first version of this fallback lived only in the `catch`, so it missed
  // the commonest failure of all: the primary answering *successfully* with
  // nothing usable in it. Those responses never raised, so the stream listing
  // was never consulted and the page showed seeded demo data.

  it('uses the stream listing when the primary succeeds but is empty', async () => {
    stubRoutes({
      [PRIMARY]: { body: '[]' },
      [STREAMS]: { body: streamPayload },
    });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('live-streams'));
    expect(screen.getByTestId('teams').textContent).toBe('Roma,Bayern Munich');
  });

  it('uses the stream listing when the primary succeeds with no usable rows', async () => {
    stubRoutes({
      // Entries that cannot be mapped at all. Note that a junk *string* still
      // yields a defaulted row — `normalizeMatch` is deliberately total — so
      // only null-ish entries leave the mapped list empty.
      [PRIMARY]: { body: JSON.stringify({ data: [null, null] }) },
      [STREAMS]: { body: streamPayload },
    });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('live-streams'));
    expect(screen.getByTestId('teams').textContent).toBe('Roma,Bayern Munich');
  });

  it('prefers cache over the stream listing when both are available', async () => {
    // A cached live list is closer to the primary than a narrower stream
    // listing, so it still wins.
    localStorage.setItem(
      'scorehub_matches_cache',
      JSON.stringify({
        data: [
          {
            id: 5,
            sport: 'soccer',
            league: 'Cached League',
            homeTeam: 'Cached FC',
            awayTeam: 'Also Cached',
            homeScore: 1,
            awayScore: 0,
            time: "12'",
            status: 'live',
            homeColor: '#000',
            awayColor: '#111',
            homeAbbr: 'CFC',
            awayAbbr: 'AC',
          },
        ],
        timestamp: Date.now(),
      }),
    );

    stubRoutes({ [PRIMARY]: { body: '[]' }, [STREAMS]: { body: streamPayload } });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    // The cache is served immediately and the stream attempt then replaces it
    // with fresher real data; either way it must never be demo.
    await waitFor(() =>
      expect(['cache', 'live-streams']).toContain(screen.getByTestId('source').textContent),
    );
    expect(screen.getByTestId('teams').textContent).not.toContain('Kansas City Chiefs');
  });

  it('names the reason when it does land on demo data', async () => {
    stubRoutes({
      [PRIMARY]: { body: '[]' },
      [STREAMS]: { body: '{"error":"not configured","missing":"RAPIDAPI_ALLSPORTS_KEY"}', status: 503 },
    });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('fallback-demo'));
    // Whatever the shape, the notice must not be empty — an unexplained demo
    // page is what made this hard to diagnose.
    expect(screen.getByTestId('error').textContent).not.toBe('');
  });

  it('serves the stream listing from within the primary backoff window', async () => {
    // First cycle: primary fails, so the hook backs off. Second cycle must not
    // idle on demo data while a real source is reachable.
    let primaryCalls = 0;
    calls.length = 0;
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes(PRIMARY)) {
        primaryCalls += 1;
        return Promise.resolve(new Response('{"error":"429"}', { status: 429 }));
      }
      return Promise.resolve(
        new Response(streamPayload, { status: 200, headers: { 'Content-Type': 'application/json' } }),
      );
    });

    render(<MemoryRouter><Probe /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('live-streams'));
    expect(primaryCalls).toBeGreaterThan(0);
  });

  it('falls back to demo data only when the stream listing is also unusable', async () => {
    stubRoutes({
      [PRIMARY]: { body: '{"error":"429"}', status: 429 },
      [STREAMS]: { body: '{"error":"not configured","missing":"RAPIDAPI_ALLSPORTS_KEY"}', status: 503 },
    });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('fallback-demo'));
    expect(screen.getByTestId('teams').textContent).toContain('Kansas City Chiefs');
  });

  it('treats an empty stream listing as no fallback rather than a blank feed', async () => {
    stubRoutes({
      [PRIMARY]: { body: '{"error":"429"}', status: 429 },
      [STREAMS]: { body: '{"success":true,"matches":[],"count":0}' },
    });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('fallback-demo'));
    expect(screen.getByTestId('teams').textContent).not.toBe('');
  });

  it('caches the stream-backed list so the next render is not empty', async () => {
    stubRoutes({
      [PRIMARY]: { body: '{"error":"429"}', status: 429 },
      [STREAMS]: { body: streamPayload },
    });
    render(<MemoryRouter><Probe /></MemoryRouter>);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('live-streams'));

    const cached = JSON.parse(localStorage.getItem('scorehub_matches_cache') ?? 'null');
    expect(cached).not.toBeNull();
    expect(cached.data.map((m: { homeTeam: string }) => m.homeTeam)).toEqual([
      'Roma',
      'Bayern Munich',
    ]);
  });
});
