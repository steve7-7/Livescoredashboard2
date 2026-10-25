// The hero CTA must agree with the rule the page uses to choose the featured
// match.
//
// Regression: `StreamsPage` picked the hero with `hasPlayableStream` (which
// understands the backup provider's HLS links) but `HeroFeaturedMatch` still
// decided the label from `streamId` alone. A backup-sourced fixture — the exact
// case the fallback exists for — therefore showed "Open Demo Player" over a
// stream that plays.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HeroFeaturedMatch } from './StreamsPage';
import type { Match } from '../data/mockData';

function fixture(overrides: Partial<Match> = {}): Match {
  return {
    id: 'alt-lazio-parma',
    sport: 'football',
    homeTeam: 'Lazio',
    awayTeam: 'Parma',
    homeScore: 1,
    awayScore: 0,
    status: 'live',
    time: "23'",
    league: 'Serie A',
    ...overrides,
  } as Match;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('HeroFeaturedMatch', () => {
  it('offers Watch when the match has a primary-provider stream id', () => {
    render(<HeroFeaturedMatch match={fixture({ streamId: 'PdbsZdb' })} onWatch={() => {}} />);

    expect(screen.getByRole('button', { name: /watch live now/i })).toBeTruthy();
  });

  it('offers Watch for a backup-source HLS link even without a stream id', () => {
    render(
      <HeroFeaturedMatch
        match={fixture({
          streamUrl: 'https://pull.fmp.live/sla/1-6ada.m3u8?auth_key=1',
          streamServers: [
            { name: 'Server 1', type: 'direct', url: 'https://pull.fmp.live/sla/1-6ada.m3u8?auth_key=1' },
          ],
          streamSource: 'fallback',
        })}
        onWatch={() => {}}
      />,
    );

    expect(screen.getByRole('button', { name: /watch live now/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /open demo player/i })).toBeNull();
  });

  it('falls back to the demo player only when there is nothing playable', () => {
    render(
      <HeroFeaturedMatch
        match={fixture({ streamUrl: 'https://pull.fmp.live/sla/dead.m3u8', streamUnavailable: true })}
        onWatch={() => {}}
      />,
    );

    expect(screen.getByRole('button', { name: /open demo player/i })).toBeTruthy();
  });

  it('still launches the viewer when the button is pressed', () => {
    const onWatch = vi.fn();
    render(<HeroFeaturedMatch match={fixture({ streamId: 'PdbsZdb' })} onWatch={onWatch} />);

    fireEvent.click(screen.getByRole('button', { name: /watch live now/i }));

    expect(onWatch).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// The competition-chip strip is a summary, not an index: a big live day
// reports 200+ competitions, and rendering them all on first paint was part of
// the "everything at once" problem. The page-level test below mounts the real
// page with a stubbed feed.
// ---------------------------------------------------------------------------

import { waitFor, within } from '@testing-library/react';
import { StreamsPage, VISIBLE_LEAGUE_CHIPS } from './StreamsPage';
import { clearStreamCoverageCache } from '../services/streamCoverage';
import { clearCachedStreamListing } from '../services/streamListingCache';

/** A listing whose fixtures each belong to a different competition. */
function listingWithLeagues(count: number) {
  return {
    success: true,
    streamLinksAvailable: true,
    matches: {
      events: Array.from({ length: count }, (_unused, index) => ({
        id: 1000 + index,
        customId: `id-${index}`,
        homeTeam: { name: `Home ${index}` },
        awayTeam: { name: `Away ${index}` },
        homeScore: { current: 0 },
        awayScore: { current: 0 },
        status: { type: 'inprogress', description: '1st half' },
        // Zero-padded so alphabetical order (the page's tie-break) matches
        // numeric order, making "the 13th chip is hidden" a stable assertion.
        tournament: { name: `Competition ${String(index).padStart(2, '0')}` },
        time: { currentPeriodStartTimestamp: Math.floor(Date.now() / 1000) - 600 },
      })),
    },
  };
}

describe('StreamsPage competition chips', () => {
  beforeEach(() => {
    clearStreamCoverageCache();
    clearCachedStreamListing();
    sessionStorage.clear();
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(JSON.stringify(listingWithLeagues(VISIBLE_LEAGUE_CHIPS + 6)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
  });

  afterEach(() => {
    clearCachedStreamListing();
  });

  it('shows a summary of competitions and offers the rest', async () => {
    render(<StreamsPage />);

    const expand = await screen.findByRole('button', {
      name: new RegExp(`show all ${VISIBLE_LEAGUE_CHIPS + 6} competitions`, 'i'),
    });
    const strip = within(screen.getByLabelText(/leagues and tournaments live now/i));

    // Chip #13 is past the cap, so it is not in the strip yet.
    expect(strip.queryByText('Competition 12')).toBeNull();

    fireEvent.click(expand);

    await waitFor(() => expect(strip.getByText('Competition 12')).toBeTruthy());
    expect(
      strip.queryByRole('button', { name: /show all .* competitions/i }),
    ).toBeNull();
  });
});
