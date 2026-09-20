import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { liveMatches } from '@/app/data/sportsData';
import LiveScores from './LiveScores';

/**
 * Provenance of the scores feed.
 *
 * The Match Center can be served by several different sources. Silently rendering
 * seeded demo data as if it were live scores was the original problem; a
 * fallback that works is fine, but it has to say so. `api-live` is the normal
 * state and gets no badge.
 */

vi.mock('@/app/hooks/useFavoriteTeams', () => ({
  useFavoriteTeams: () => ({ favorites: [], replaceFavorites: vi.fn() }),
}));

function renderScores(source?: string) {
  return render(
    <MemoryRouter>
      <LiveScores
        matches={liveMatches}
        activeSport="all"
        searchQuery=""
        onMatchClick={vi.fn()}
        source={source}
      />
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe('LiveScores source badge', () => {
  it('stays quiet when the primary feed is serving live data', () => {
    renderScores('api-live');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('stays quiet when no source has been reported yet', () => {
    renderScores(undefined);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('names the live stream listing when it is standing in for the primary feed', () => {
    renderScores('live-streams');
    const badge = screen.getByRole('status');
    expect(badge.textContent).toMatch(/live stream/i);
    // A user must be able to tell these are real matches from another source,
    // not demo data.
    expect(badge.textContent).not.toMatch(/demo/i);
  });

  it('labels cached data as cached', () => {
    renderScores('cache');
    expect(screen.getByRole('status').textContent).toMatch(/cached/i);
  });

  it('labels demo data unmistakably', () => {
    renderScores('fallback-demo');
    expect(screen.getByRole('status').textContent).toMatch(/demo data/i);
  });

  it('labels the backup provider', () => {
    renderScores('allsports-api');
    expect(screen.getByRole('status').textContent).toMatch(/backup provider/i);
  });

  it('still renders the matches alongside the badge', () => {
    renderScores('live-streams');
    expect(screen.getByRole('heading', { level: 2, name: /live scores/i })).toBeTruthy();
    expect(screen.getByText(/matches found/)).toBeTruthy();
  });
});
