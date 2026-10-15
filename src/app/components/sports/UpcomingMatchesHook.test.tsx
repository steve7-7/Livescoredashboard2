import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { upcomingMatches } from '@/app/data/sportsData';
import { useUpcomingMatches } from './UpcomingMatchesHook';
import { clearEspnMatchesCache } from '@/app/services/espnMatches';

/**
 * The upcoming-fixtures chain: ESPN → edge → demo.
 *
 * ESPN's scoreboards (queried per day for today + the next two days) are the
 * primary source; the `matches/upcoming` edge function is the backup; seeded
 * demo fixtures are the last resort. Every configured board rides the ESPN
 * path — the ATP/WTA tours included — so the hook takes no sport filter.
 */

const ESPN = '/api/matches/scoreboard';
const EDGE = '/matches/upcoming';

/** Real-shaped ESPN scoreboard payload: one scheduled event. */
const espnPayload = JSON.stringify({
  leagues: [{ name: 'English Premier League' }],
  events: [
    {
      id: '401879300',
      date: '2026-09-21T19:00Z',
      competitions: [
        {
          status: { type: { state: 'pre', detail: 'Scheduled', shortDetail: 'Scheduled' } },
          venue: { fullName: 'Emirates Stadium' },
          competitors: [
            { homeAway: 'home', team: { displayName: 'Arsenal', abbreviation: 'ARS', color: 'EF0107' } },
            { homeAway: 'away', team: { displayName: 'Chelsea', abbreviation: 'CHE', color: '034694' } },
          ],
        },
      ],
    },
  ],
});

const emptyScoreboard = '{"leagues":[],"events":[]}';

/** Real-shaped edge payload: one upcoming match. */
const edgePayload = (league: string, home: string, away: string) =>
  JSON.stringify({
    data: [
      {
        id: 9001,
        league: { name: league },
        homeTeam: { name: home },
        awayTeam: { name: away },
        date: '2026-09-25T19:00Z',
        state: { description: 'Not Started' },
      },
    ],
  });

const calls: string[] = [];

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
  const { matches, source, loading, error } = useUpcomingMatches();
  return (
    <div>
      <span data-testid="source">{source}</span>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="error">{error ?? ''}</span>
      <span data-testid="count">{matches.length}</span>
      <span data-testid="teams">{matches.map((m) => m.homeTeam).join(',')}</span>
      <span data-testid="venues">{matches.map((m) => m.venue ?? '-').join(',')}</span>
    </div>
  );
}

const callsTo = (fragment: string) => calls.filter((url) => url.includes(fragment)).length;

beforeEach(() => {
  calls.length = 0;
  clearEspnMatchesCache();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearEspnMatchesCache();
});

describe('useUpcomingMatches chain', () => {
  it('prefers ESPN fixtures without touching the edge feed', async () => {
    stubRoutes({
      // First-fragment-wins: only eng.1 serves the event, the rest are empty.
      ['league=soccer/eng.1']: { body: espnPayload },
      [ESPN]: { body: emptyScoreboard },
      [EDGE]: { body: edgePayload('NBA', 'Edge Home', 'Edge Away') },
    });
    render(<Probe />);

    expect(screen.getByTestId('source').textContent).toBe('loading');
    expect(screen.getByTestId('count').textContent).toBe('0');
    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('espn-live'));
    // One row even though the event is served on every queried day.
    expect(screen.getByTestId('count').textContent).toBe('1');
    expect(screen.getByTestId('teams').textContent).toBe('Arsenal');
    expect(screen.getByTestId('venues').textContent).toBe('Emirates Stadium');
    expect(callsTo(EDGE)).toBe(0);
    expect(screen.getByTestId('error').textContent).toBe('');
  });

  it('falls back to the edge feed when ESPN has no fixtures', async () => {
    stubRoutes({
      [ESPN]: { body: emptyScoreboard },
      [EDGE]: { body: edgePayload('NBA', 'Edge Home', 'Edge Away') },
    });
    render(<Probe />);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('api-upcoming'));
    expect(screen.getByTestId('teams').textContent).toBe('Edge Home');
    expect(screen.getByTestId('error').textContent).toBe('');
  });

  it('falls back to demo fixtures when no live source answers', async () => {
    stubRoutes({
      [ESPN]: { body: emptyScoreboard },
      [EDGE]: { body: '{"error":"not stubbed"}', status: 404 },
    });
    render(<Probe />);

    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('fallback-demo'));
    // The seeded demo schedule, in full.
    expect(screen.getByTestId('count').textContent).toBe(String(upcomingMatches.length));
    expect(screen.getByTestId('teams').textContent).toContain('Green Bay Packers');
  });

  it('no longer skips ESPN for tennis — the tours ride the same path', async () => {
    stubRoutes({
      [ESPN]: { body: espnPayload },
      [EDGE]: { body: edgePayload('ATP Tour', 'Edge Home', 'Edge Away') },
    });
    render(<Probe />);

    // The old behavior skipped ESPN on tennis views (no tennis scoreboard
    // existed to skip); every board is queried now, so ESPN wins the chain.
    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('espn-live'));
    expect(callsTo(ESPN)).toBeGreaterThan(0);
    expect(callsTo(EDGE)).toBe(0);
  });
});
