import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LiveStreams } from './LiveStreams';
import type { Match } from '../data/mockData';

const MATCH: Match = {
  id: '42',
  streamId: 'prov-42',
  sport: 'football',
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  homeScore: 2,
  awayScore: 1,
  status: 'live',
  time: "72'",
  league: 'Premier League',
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    () =>
      Promise.resolve(
        new Response(
          JSON.stringify({ success: true, streamData: 'https://video.example.test/embed/42' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('LiveStreams cards', () => {
  it('opens the selected match viewer and loads that match stream', async () => {
    render(<LiveStreams matches={[MATCH]} />);

    // The CTA label compresses to "Watch" on mobile (jsdom viewport) and
    // "Watch Live" at sm+ breakpoints — accept either.
    fireEvent.click(screen.getByRole('button', { name: /^\s*watch(\s+live)?\s*$/i }));

    await waitFor(() => expect(screen.getByTitle(/Arsenal vs Chelsea live stream/i)).toBeTruthy());
    expect(screen.getByTitle(/Arsenal vs Chelsea live stream/i).getAttribute('src')).toBe(
      'https://video.example.test/embed/42',
    );
  });

  it('does not render non-football or non-live matches as stream cards', () => {
    render(
      <LiveStreams
        matches={[
          MATCH,
          { ...MATCH, id: '43', sport: 'basketball', homeTeam: 'Lakers', awayTeam: 'Heat' },
          { ...MATCH, id: '44', status: 'finished', homeTeam: 'City', awayTeam: 'United' },
        ]}
      />,
    );

    expect(screen.getAllByRole('button', { name: /^\s*watch(\s+live)?\s*$/i })).toHaveLength(1);
    expect(screen.queryByText('Lakers')).toBeNull();
    expect(screen.queryByText('City')).toBeNull();
  });
});
