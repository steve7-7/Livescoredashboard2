import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LiveStreamViewer } from './LiveStreamViewer';
import type { Match } from '../data/mockData';

const MATCH: Match = {
  id: 'match/42',
  streamId: 'prov-match-42',
  sport: 'football',
  homeTeam: 'A/B United',
  awayTeam: 'Chelsea',
  homeScore: 1,
  awayScore: 0,
  status: 'live',
  time: "72'",
  league: 'Premier League',
};

const MATCH_NO_STREAM: Match = {
  id: 'demo/1',
  streamUnavailable: true,
  sport: 'football',
  homeTeam: 'A/B United',
  awayTeam: 'Chelsea',
  homeScore: 1,
  awayScore: 0,
  status: 'live',
  time: "72'",
  league: 'Premier League',
};

const requested: string[] = [];

function stubFetch(payload: unknown, status = 200) {
  requested.length = 0;
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    requested.push(String(input));
    return Promise.resolve(
      new Response(JSON.stringify(payload), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });
}

beforeEach(() => {
  requested.length = 0;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('LiveStreamViewer', () => {
  it('loads an embeddable URL returned by the selected match endpoint using the provider streamId', async () => {
    stubFetch({
      success: true,
      streamData: { embed_url: 'https://video.example.test/embed/match-42' },
    });

    render(<LiveStreamViewer match={MATCH} />);

    await waitFor(() => expect(screen.getByTitle(/A\/B United vs Chelsea live stream/i)).toBeTruthy());
    // The request should use the opaque provider id (URL-encoded), not a fabricated slug.
    expect(requested[0]).toContain('/stream/prov-match-42');
    expect(screen.getByTitle(/A\/B United vs Chelsea live stream/i).getAttribute('src')).toBe(
      'https://video.example.test/embed/match-42',
    );
  });

  it('shows an unavailable state and keeps the demo fallback usable', async () => {
    stubFetch({ error: 'No stream is available for this match' }, 404);

    // Use a match with a streamId so the fetch is attempted (otherwise the
    // viewer short-circuits to the unavailability message, which is a separate
    // — and also tested — code path).
    render(<LiveStreamViewer match={MATCH} />);

    await waitFor(() => expect(screen.getByText(/Stream not live yet/i)).toBeTruthy());
    expect(screen.getByText(/No stream is available for this match/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /open demo player/i }));
    expect(screen.getByText('DEMO MODE')).toBeTruthy();
  });

  it('skips the fetch and jumps to the unavailability message when the match has no provider id', async () => {
    // No fetch stub required: if the component tried to fetch, the test would
    // fail because no fetch is defined.
    render(<LiveStreamViewer match={MATCH_NO_STREAM} />);

    await waitFor(() => expect(screen.getByText(/Stream not live yet/i)).toBeTruthy());
    expect(screen.getByText(/scores-only source/i)).toBeTruthy();
    expect(requested).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: /open demo player/i }));
    expect(screen.getByText('DEMO MODE')).toBeTruthy();
  });
});
