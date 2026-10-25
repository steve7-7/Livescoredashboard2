import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { INITIAL_VISIBLE_MATCHES, LiveStreams } from './LiveStreams';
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

  it('offers Watch on a backup-provider card that carries its own HLS link', async () => {
    const BACKUP: Match = {
      ...MATCH,
      id: 'alt-boca-river',
      streamId: undefined,
      streamUrl: 'https://cdn.example.test/live/boca.m3u8?auth=1',
      streamServers: [
        { name: 'Server 1', type: 'direct', url: 'https://cdn.example.test/live/boca.m3u8?auth=1' },
      ],
      streamSource: 'fallback',
    };

    render(<LiveStreams matches={[BACKUP]} />);

    // "Watch", not "Preview": the card can play without the primary provider.
    fireEvent.click(screen.getByRole('button', { name: /^\s*watch(\s+live)?\s*$/i }));

    // The player renders the video element rather than an embed iframe.
    await waitFor(() =>
      expect(screen.getByLabelText(/Arsenal vs Chelsea live stream/i)).toBeTruthy(),
    );
  });
});

describe('LiveStreams grid cap', () => {
  /** `count` live football cards, each with its own teams. */
  function cards(count: number): Match[] {
    return Array.from({ length: count }, (_unused, index) => ({
      ...MATCH,
      id: `cap-${index}`,
      homeTeam: `Home ${index}`,
      awayTeam: `Away ${index}`,
    }));
  }

  it('renders the first screenful and offers the rest', () => {
    render(<LiveStreams matches={cards(INITIAL_VISIBLE_MATCHES + 9)} />);

    expect(screen.getAllByRole('button', { name: /^\s*watch(\s+live)?\s*$/i })).toHaveLength(
      INITIAL_VISIBLE_MATCHES,
    );
    expect(screen.queryByText('Home 16')).toBeNull();
    expect(
      screen.getByRole('button', { name: /show all 25 live matches/i }),
    ).toBeTruthy();
  });

  it('reveals every card when the control is used', () => {
    render(<LiveStreams matches={cards(INITIAL_VISIBLE_MATCHES + 9)} />);

    fireEvent.click(screen.getByRole('button', { name: /show all 25 live matches/i }));

    expect(screen.getAllByRole('button', { name: /^\s*watch(\s+live)?\s*$/i })).toHaveLength(25);
    expect(screen.queryByRole('button', { name: /show all/i })).toBeNull();
  });

  it('shows no control when everything already fits', () => {
    render(<LiveStreams matches={cards(INITIAL_VISIBLE_MATCHES)} />);

    expect(screen.getAllByRole('button', { name: /^\s*watch(\s+live)?\s*$/i })).toHaveLength(
      INITIAL_VISIBLE_MATCHES,
    );
    expect(screen.queryByRole('button', { name: /show all/i })).toBeNull();
  });

  it('still opens a card beyond the cap once revealed', async () => {
    render(<LiveStreams matches={cards(INITIAL_VISIBLE_MATCHES + 1)} />);
    fireEvent.click(screen.getByRole('button', { name: /show all 17 live matches/i }));

    const buttons = screen.getAllByRole('button', { name: /^\s*watch(\s+live)?\s*$/i });
    fireEvent.click(buttons[buttons.length - 1]);

    await waitFor(() =>
      expect(screen.getByTitle(/Home 16 vs Away 16 live stream/i)).toBeTruthy(),
    );
  });
});
