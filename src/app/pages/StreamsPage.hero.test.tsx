// The hero CTA must agree with the rule the page uses to choose the featured
// match.
//
// Regression: `StreamsPage` picked the hero with `hasPlayableStream` (which
// understands the backup provider's HLS links) but `HeroFeaturedMatch` still
// decided the label from `streamId` alone. A backup-sourced fixture — the exact
// case the fallback exists for — therefore showed "Open Demo Player" over a
// stream that plays.

import { afterEach, describe, expect, it, vi } from 'vitest';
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
