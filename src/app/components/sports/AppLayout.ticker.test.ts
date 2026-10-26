import { describe, expect, it } from 'vitest';
import { getBroadcastTickerSport, getPageTickerMode, shouldShowPageTicker } from './AppLayout';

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
      expect(getBroadcastTickerSport(path)).toBe('basketball');
      expect(shouldShowPageTicker(path)).toBe(true);
      // The football modes must not apply: the predictions and history feeds
      // behind them carry no basketball and nothing watchable.
      expect(getPageTickerMode(path)).toBeNull();
    }
  });

  it('gives the NFL page its own broadcasts instead of the football feeds', () => {
    // The NFL page used to sit under the football predictions strip: wrong
    // sport, and no tile on it could be watched. American football is a
    // separate V1 category with an NFL and a college slate of its own.
    expect(getBroadcastTickerSport('/nfl-scores')).toBe('american-football');
    expect(shouldShowPageTicker('/nfl-scores')).toBe(true);
    expect(getPageTickerMode('/nfl-scores')).toBeNull();
  });

  it('treats a trailing slash as the same route', () => {
    expect(getBroadcastTickerSport('/nfl-scores/')).toBe('american-football');
    expect(getBroadcastTickerSport('/nba-scores//')).toBe('basketball');
  });

  it('keeps the football ticker off broadcast routes and broadcasts off football', () => {
    expect(getBroadcastTickerSport('/matches')).toBeNull();
    expect(getBroadcastTickerSport('/football-live-scores')).toBeNull();
    expect(getBroadcastTickerSport('/sport/football')).toBeNull();
    expect(getPageTickerMode('/matches')).toBe('all');
  });

  it('does not add the compact ticker to the dashboard or non-score pages', () => {
    expect(shouldShowPageTicker('/')).toBe(false);
    expect(shouldShowPageTicker('/sports-news')).toBe(false);
    expect(shouldShowPageTicker('/about')).toBe(false);
    expect(shouldShowPageTicker('/settings')).toBe(false);
  });
});
