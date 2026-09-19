import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { useScoreSimulator } from './ScoreSimulator';

/**
 * The live-scores fallback chain.
 *
 * The primary feed is `football-highlights-api`, a RapidAPI product whose daily
 * quota has already been exhausted in production. When that happens the page
 * used to drop straight to seeded demo data — fabricated scores shown as live
 * scores. The live stream listing is a *different* RapidAPI product with its
 * own key and its own quota, and it carries real scorelines, so it is tried
 * first.
 *
 * Order under test: primary → live streams → backup provider → cache → demo.
 */

const PRIMARY = '/matches/live';
const STREAMS = '/streams/live';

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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('useScoreSimulator fallback chain', () => {
  it('uses the primary feed when it works, without touching the stream listing', async () => {
    stubRoutes({ [PRIMARY]: { body: primaryPayload }, [STREAMS]: { body: streamPayload } });
    render(<Probe />);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('api-live'));
    expect(screen.getByTestId('teams').textContent).toBe('Arsenal');
    expect(callsTo(STREAMS)).toBe(0);
  });

  it('falls back to the live stream listing when the primary is rate-limited', async () => {
    stubRoutes({
      [PRIMARY]: { body: '{"error":"429 Too Many Requests: RapidAPI daily quota exceeded"}', status: 429 },
      [STREAMS]: { body: streamPayload },
    });
    render(<Probe />);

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
    render(<Probe />);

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
    render(<Probe />);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('live-streams'));
    expect(screen.getByTestId('teams').textContent).toBe('Roma,Bayern Munich');
  });

  it('does not report an error when the stream fallback succeeds', async () => {
    stubRoutes({
      [PRIMARY]: { body: '{"error":"429"}', status: 429 },
      [STREAMS]: { body: streamPayload },
    });
    render(<Probe />);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('live-streams'));
    // A successful alternate source is not a failure the user needs to see.
    expect(screen.getByTestId('error').textContent).toBe('');
  });

  it('falls back to demo data only when the stream listing is also unusable', async () => {
    stubRoutes({
      [PRIMARY]: { body: '{"error":"429"}', status: 429 },
      [STREAMS]: { body: '{"error":"not configured","missing":"RAPIDAPI_ALLSPORTS_KEY"}', status: 503 },
    });
    render(<Probe />);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('fallback-demo'));
    expect(screen.getByTestId('teams').textContent).toContain('Kansas City Chiefs');
  });

  it('treats an empty stream listing as no fallback rather than a blank feed', async () => {
    stubRoutes({
      [PRIMARY]: { body: '{"error":"429"}', status: 429 },
      [STREAMS]: { body: '{"success":true,"matches":[],"count":0}' },
    });
    render(<Probe />);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('fallback-demo'));
    expect(screen.getByTestId('teams').textContent).not.toBe('');
  });

  it('caches the stream-backed list so the next render is not empty', async () => {
    stubRoutes({
      [PRIMARY]: { body: '{"error":"429"}', status: 429 },
      [STREAMS]: { body: streamPayload },
    });
    render(<Probe />);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('live-streams'));

    const cached = JSON.parse(localStorage.getItem('scorehub_matches_cache') ?? 'null');
    expect(cached).not.toBeNull();
    expect(cached.data.map((m: { homeTeam: string }) => m.homeTeam)).toEqual([
      'Roma',
      'Bayern Munich',
    ]);
  });
});
