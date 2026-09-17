import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { normalizeStreamMatches, useLiveStreams } from './useLiveStreams';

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
  const { matches, loading, error, usingDemoData } = useLiveStreams();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="count">{matches.length}</span>
      <span data-testid="teams">{matches.map((match) => match.homeTeam).join(',')}</span>
      <span data-testid="error">{error ?? ''}</span>
      <span data-testid="demo">{String(usingDemoData)}</span>
    </div>
  );
}

beforeEach(() => {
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

describe('stream match normalization', () => {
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
});
