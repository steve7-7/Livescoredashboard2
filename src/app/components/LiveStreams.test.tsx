import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describeKickoff, INITIAL_UPCOMING_MATCHES, INITIAL_VISIBLE_MATCHES, LiveStreams } from './LiveStreams';
import type { Match } from '../data/mockData';
import type { UpcomingMatch } from '../services/fallbackStreams';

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

// ---------------------------------------------------------------------------
// Coming up
// ---------------------------------------------------------------------------
//
// The providers publish stream links 5–15 minutes before kick-off, so a
// scheduled fixture can be listed but not watched. The section has to be
// unmistakably listing-only: no Watch/Preview button, no "LIVE" badge.

/** A fixture kicking off `minutes` from now. */
function upcomingFixture(minutes: number, overrides: Partial<UpcomingMatch> = {}): UpcomingMatch {
  const startsAt = Date.now() + minutes * 60_000;
  return {
    id: `up-${minutes}`,
    sport: 'football',
    homeTeam: `Up Home ${minutes}`,
    awayTeam: `Up Away ${minutes}`,
    homeScore: 0,
    awayScore: 0,
    status: 'upcoming',
    time: new Date(startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    league: 'LaLiga',
    kickoffAt: new Date(startsAt).toISOString(),
    startsAt,
    ...overrides,
  };
}

describe('LiveStreams — coming up', () => {
  it('lists scheduled fixtures with their kick-off time', () => {
    render(<LiveStreams matches={[]} upcoming={[upcomingFixture(45)]} />);

    expect(screen.getByRole('region', { name: /upcoming fixtures/i })).toBeTruthy();
    expect(screen.getByText('Up Home 45')).toBeTruthy();
    expect(screen.getByText('Up Away 45')).toBeTruthy();
    // The heading explains why there is nothing to click.
    expect(screen.getByText(/stream links appear 5–15 minutes before kick-off/i)).toBeTruthy();
    expect(screen.getByText(/in 45 min/)).toBeTruthy();
  });

  it('never offers a Watch button for a fixture that has not kicked off', () => {
    render(
      <LiveStreams
        matches={[MATCH]}
        upcoming={[upcomingFixture(30), upcomingFixture(90)]}
      />,
    );

    // Exactly one Watch button — the live card's. The scheduled fixtures add none.
    expect(screen.getAllByRole('button', { name: /^\s*watch(\s+live)?\s*$/i })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /preview/i })).toBeNull();
  });

  it('drops fixtures whose kick-off has passed instead of listing them as upcoming', () => {
    render(<LiveStreams matches={[]} upcoming={[upcomingFixture(-10)]} />);

    expect(screen.queryByRole('region', { name: /upcoming fixtures/i })).toBeNull();
  });

  it('prints the soonest fixture first', () => {
    render(<LiveStreams matches={[]} upcoming={[upcomingFixture(120), upcomingFixture(20)]} />);

    const region = screen.getByRole('region', { name: /upcoming fixtures/i });
    const text = region.textContent ?? '';
    expect(text.indexOf('Up Home 20')).toBeLessThan(text.indexOf('Up Home 120'));
  });

  it('caps the section and reveals the rest on demand', () => {
    const fixtures = Array.from({ length: INITIAL_UPCOMING_MATCHES + 4 }, (_unused, index) =>
      upcomingFixture(index + 10, {
        id: `cap-up-${index}`,
        homeTeam: `Fixture Home ${index}`,
        awayTeam: `Fixture Away ${index}`,
      }),
    );

    render(<LiveStreams matches={[]} upcoming={fixtures} />);

    expect(screen.queryByText('Fixture Home 9')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(`show all ${fixtures.length} upcoming fixtures`, 'i') }),
    );
    expect(screen.getByText('Fixture Home 9')).toBeTruthy();
  });
});

describe('describeKickoff', () => {
  const now = 1_800_000_000_000;

  it('describes the wait in minutes and hours', () => {
    expect(describeKickoff(now + 40 * 60_000, now)).toBe('in 40 min');
    expect(describeKickoff(now + 2 * 60 * 60_000, now)).toBe('in 2 h');
    expect(describeKickoff(now + 135 * 60_000, now)).toBe('in 2 h 15 min');
  });

  it('says "kicking off" once the start time has arrived', () => {
    expect(describeKickoff(now - 60_000, now)).toBe('kicking off');
  });

  it('has nothing to say when the provider gave no kick-off time', () => {
    expect(describeKickoff(undefined, now)).toBeNull();
  });
});
