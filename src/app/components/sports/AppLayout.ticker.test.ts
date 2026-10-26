import { describe, expect, it } from 'vitest';
import { getPageTickerMode, isBasketballTickerPath, shouldShowPageTicker } from './AppLayout';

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

  it('gives every basketball route the broadcast ticker, not the football feeds', () => {
    for (const path of [
      '/nba-scores',
      '/wnba-scores',
      '/college-basketball-scores',
      '/sport/basketball',
    ]) {
      expect(isBasketballTickerPath(path)).toBe(true);
      expect(shouldShowPageTicker(path)).toBe(true);
      // The football modes must not apply: the predictions and history feeds
      // behind them carry no basketball and nothing watchable.
      expect(getPageTickerMode(path)).toBeNull();
    }
  });

  it('keeps the football ticker off basketball routes and basketball off football', () => {
    expect(isBasketballTickerPath('/matches')).toBe(false);
    expect(isBasketballTickerPath('/football-live-scores')).toBe(false);
    expect(isBasketballTickerPath('/sport/football')).toBe(false);
    expect(getPageTickerMode('/matches')).toBe('all');
  });

  it('does not add the compact ticker to the dashboard or non-score pages', () => {
    expect(shouldShowPageTicker('/')).toBe(false);
    expect(shouldShowPageTicker('/sports-news')).toBe(false);
    expect(shouldShowPageTicker('/about')).toBe(false);
    expect(shouldShowPageTicker('/settings')).toBe(false);
  });
});
