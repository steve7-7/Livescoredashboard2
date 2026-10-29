import { describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PredictionStatsStrip } from './PredictionStatsStrip';
import { PredictionCardSkeleton } from './PredictionCardSkeleton';

const BASE = {
  showing: 27,
  finished: 9,
  pending: 18,
  averageOdds: '1.84',
  averageConfidence: 68,
  leagues: 4,
};

describe('PredictionStatsStrip', () => {
  it('keeps the test id the route test pins, and all four slots', () => {
    const { container } = render(<PredictionStatsStrip {...BASE} />);
    const strip = container.querySelector('[data-testid="prediction-summary-stats"]');
    expect(strip).not.toBeNull();
    expect(strip!.children).toHaveLength(4);
    cleanup();
  });

  it('shows the four figures the board is showing', () => {
    render(<PredictionStatsStrip {...BASE} />);
    expect(screen.getByText('Showing')).toBeTruthy();
    expect(screen.getByText('27')).toBeTruthy();
    expect(screen.getByText('Finished')).toBeTruthy();
    expect(screen.getByText('9')).toBeTruthy();
    expect(screen.getByText('1.84')).toBeTruthy();
    expect(screen.getByText('68%')).toBeTruthy();
    cleanup();
  });

  it('captions each figure with what it is counted over, not a trend it cannot know', () => {
    render(<PredictionStatsStrip {...BASE} />);
    // The uploaded ticker printed "+12%", "+2.1%", "+18%" — deltas with no
    // baseline in this app. These are descriptions of the count instead.
    expect(screen.getByText('4 leagues')).toBeTruthy();
    expect(screen.getByText('18 still pending')).toBeTruthy();
    expect(screen.getByText('decimal price')).toBeTruthy();
    expect(screen.getByText('Fair')).toBeTruthy();
    expect(screen.queryByText(/\+12%|\+2\.1%|\+18%/)).toBeNull();
    cleanup();
  });

  it('never prints a user or revenue metric it has no source for', () => {
    render(<PredictionStatsStrip {...BASE} />);
    const text = document.body.textContent ?? '';
    for (const invented of ['1,247', '53.2%', '2,841', '1.72']) {
      expect(text).not.toContain(invented);
    }
    cleanup();
  });

  it('agrees with itself when there is nothing to show', () => {
    render(
      <PredictionStatsStrip
        showing={0}
        finished={0}
        pending={0}
        averageOdds="—"
        averageConfidence={0}
        leagues={0}
      />,
    );
    expect(screen.getByText('0 leagues')).toBeTruthy();
    expect(screen.getByText('none pending')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
    cleanup();
  });
});

describe('PredictionCardSkeleton', () => {
  it('is hidden from assistive tech and announces nothing', () => {
    const { container } = render(<PredictionCardSkeleton />);
    expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
    expect(container.textContent).toBe('');
    cleanup();
  });
});
