import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HighlightViewer } from './HighlightViewer';
import type { Match } from '../data/mockData';

/**
 * HighlightViewer must request the *per-match* highlights route.
 *
 * It previously called the general `/highlights` list, which ignores the match
 * entirely — so every card rendered the same unrelated feed under its own
 * header, and because both routes return `{ success, highlights }` the client's
 * shape check passed and the failure was silent.
 */

const MATCH: Match = {
  id: 'match-40838',
  sport: 'football',
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  homeScore: 2,
  awayScore: 1,
  status: 'finished',
  time: "FT",
  league: 'Premier League',
};

const requested: string[] = [];

function stubFetch(payload: unknown) {
  requested.length = 0;
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    requested.push(String(input));
    return Promise.resolve(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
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

describe('HighlightViewer request', () => {
  it('requests highlights for the specific match being viewed', async () => {
    stubFetch({ success: true, highlights: [], matchId: MATCH.id });

    render(<HighlightViewer match={MATCH} />);
    fireEvent.click(screen.getByRole('button', { name: /load highlights/i }));

    await waitFor(() => expect(requested).toHaveLength(1));

    const url = requested[0];
    // Per-match route, with the id in the path.
    expect(url).toContain(`/highlights/${MATCH.id}`);
    // Not the general list endpoint.
    expect(url).not.toMatch(/\/highlights\/?$/);
  });

  it('URL-encodes the match id', async () => {
    stubFetch({ success: true, highlights: [], matchId: 'a/b' });

    render(<HighlightViewer match={{ ...MATCH, id: 'a/b c' }} />);
    fireEvent.click(screen.getByRole('button', { name: /load highlights/i }));

    await waitFor(() => expect(requested).toHaveLength(1));

    expect(requested[0]).toContain('/highlights/a%2Fb%20c');
  });

  it('does not log the raw upstream response body', async () => {
    stubFetch({ success: true, highlights: [], matchId: MATCH.id });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});

    render(<HighlightViewer match={MATCH} />);
    fireEvent.click(screen.getByRole('button', { name: /load highlights/i }));
    await waitFor(() => expect(requested).toHaveLength(1));

    const logged = log.mock.calls.flat().map(String).join(' ');
    expect(logged).not.toMatch(/Raw highlights response/);
    expect(logged).not.toMatch(/Parsed highlights response/);
    log.mockRestore();
  });
});
