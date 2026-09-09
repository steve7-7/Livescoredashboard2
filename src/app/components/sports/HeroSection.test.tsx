import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

const getPredictions = vi.fn();
const getBetigoloHistory = vi.fn();

vi.mock('@/app/services/footballApi', () => ({
  getPredictions: (...args: unknown[]) => getPredictions(...args),
}));

vi.mock('@/app/services/betigoloApi', () => ({
  getBetigoloHistory: () => getBetigoloHistory(),
}));

import HeroSection from './HeroSection';
import { LiveTickerStrip } from '../LiveTickerStrip';

/**
 * The hero sat on top of the live match ticker.
 *
 * HeroSection is `position: relative` and paints an `absolute inset-0`
 * background image. It also carried `-mt-20`, pulling its box up 80px over
 * whatever rendered above it — on the Dashboard that is LiveTickerStrip, whose
 * container was unpositioned. A positioned element paints above an unpositioned
 * sibling, so the hero's image covered the bottom of the ticker.
 *
 * jsdom performs no layout, so these assert on the declared styles rather than
 * on measured overlap.
 */

afterEach(cleanup);

describe('hero does not overlap the ticker', () => {
  it('has no negative top margin pulling it over the preceding element', () => {
    const { container } = render(
      <HeroSection featuredMatches={[]} onMatchClick={() => {}} />
    );

    const section = container.querySelector('section');
    expect(section).not.toBeNull();
    // `-mt-20` was the direct cause of the overlap.
    expect(section!.className).not.toMatch(/-mt-\d/);
  });

  it('keeps its background clipped to its own box', () => {
    const { container } = render(
      <HeroSection featuredMatches={[]} onMatchClick={() => {}} />
    );

    expect(container.querySelector('section')!.className).toContain('overflow-hidden');
  });
});

describe('ticker strip paints above the hero', () => {
  it('declares positioning and a z-index on its container', async () => {
    // The strip renders null until it has rows, so give the betigolo feed one.
    getBetigoloHistory.mockResolvedValue({
      data: [
        {
          id: 'demo-1',
          home_team: 'Manchester City',
          away_team: 'Liverpool',
          home_score: 2,
          away_score: 1,
          league: 'Premier League',
        },
      ],
      error: null,
      rawResponse: null,
    });
    getPredictions.mockResolvedValue({ data: [] });

    const { container } = render(<LiveTickerStrip />);

    await vi.waitFor(() => {
      expect(container.querySelector('.ticker-strip-container')).not.toBeNull();
    });

    const css = container.querySelector('style')?.textContent ?? '';
    const start = css.indexOf('.ticker-strip-container');
    const end = css.indexOf('.ticker-strip-wrapper');
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);

    const containerRule = css.slice(start, end);
    expect(containerRule).toMatch(/position:\s*relative/);
    expect(containerRule).toMatch(/z-index:\s*\d+/);
  });
});
