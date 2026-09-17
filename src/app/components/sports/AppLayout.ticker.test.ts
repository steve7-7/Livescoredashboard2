import { describe, expect, it } from 'vitest';
import { getPageTickerMode, shouldShowPageTicker } from './AppLayout';

describe('page ticker placement', () => {
  it('keeps the ticker on score-focused routes', () => {
    expect(shouldShowPageTicker('/matches')).toBe(true);
    expect(shouldShowPageTicker('/predictions')).toBe(true);
    expect(shouldShowPageTicker('/results')).toBe(true);
    expect(shouldShowPageTicker('/football-live-scores')).toBe(true);
    expect(shouldShowPageTicker('/premier-league-table')).toBe(true);
  });

  it('uses the relevant feed for prediction and results pages', () => {
    expect(getPageTickerMode('/predictions')).toBe('upcoming');
    expect(getPageTickerMode('/results')).toBe('results');
    expect(getPageTickerMode('/matches')).toBe('all');
  });

  it('does not add the compact ticker to the dashboard or non-score pages', () => {
    expect(shouldShowPageTicker('/')).toBe(false);
    expect(shouldShowPageTicker('/sports-news')).toBe(false);
    expect(shouldShowPageTicker('/about')).toBe(false);
    expect(shouldShowPageTicker('/settings')).toBe(false);
  });
});
