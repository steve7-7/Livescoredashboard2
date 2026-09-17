import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LiveStreamViewer } from './LiveStreamViewer';
import type { Match } from '../data/mockData';

const MATCH: Match = {
  id: 'match/42',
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
  it('loads an embeddable URL returned by the selected match endpoint', async () => {
    stubFetch({
      success: true,
      streamData: { embed_url: 'https://video.example.test/embed/match-42' },
    });

    render(<LiveStreamViewer match={MATCH} />);

    await waitFor(() => expect(screen.getByTitle(/A\/B United vs Chelsea live stream/i)).toBeTruthy());
    expect(requested[0]).toContain('/stream/a%2Fbunited-vs-chelsea-premierleague-match%2F42');
    expect(screen.getByTitle(/A\/B United vs Chelsea live stream/i).getAttribute('src')).toBe(
      'https://video.example.test/embed/match-42',
    );
  });

  it('shows an unavailable state and keeps the demo fallback usable', async () => {
    stubFetch({ error: 'No stream is available for this match' }, 404);

    render(<LiveStreamViewer match={MATCH} />);

    await waitFor(() => expect(screen.getByText('Stream Not Available')).toBeTruthy());
    expect(screen.getByText(/No stream is available for this match/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /use demo stream/i }));
    expect(screen.getByText('DEMO MODE')).toBeTruthy();
  });
});
