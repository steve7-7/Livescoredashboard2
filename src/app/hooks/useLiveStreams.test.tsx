import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { normalizeStreamMatches, useLiveStreams } from './useLiveStreams';
import { clearStreamCoverageCache } from '@/app/services/streamCoverage';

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
  const { matches, loading, error, usingDemoData, coverage, coverageNote, streamLinksAvailable } =
    useLiveStreams();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="count">{matches.length}</span>
      <span data-testid="teams">{matches.map((match) => match.homeTeam).join(',')}</span>
      <span data-testid="error">{error ?? ''}</span>
      <span data-testid="demo">{String(usingDemoData)}</span>
      <span data-testid="coverage">{coverage}</span>
      <span data-testid="coverage-note">{coverageNote ?? ''}</span>
      <span data-testid="links">{String(streamLinksAvailable)}</span>
      <span data-testid="unavailable">
        {matches.filter((match) => match.streamUnavailable).length}
      </span>
    </div>
  );
}

beforeEach(() => {
  clearStreamCoverageCache();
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
});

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
  it('loads cards from /streams/live and does not fall back on a quiet day', async () => {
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
      const body = url.includes('/streams/live')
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
      const body = url.includes('/streams/live')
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
});
