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

  it.each([
    ['/basketball-center', 'basketball'],
    ['/nfl-center', 'american-football'],
  ])('wires %s to the same watchable broadcast strip as its score page', (path, sport) => {
    for (const route of [path, `${path}/`, `${path}//`]) {
      expect(getBroadcastTickerSport(route)).toBe(sport);
      expect(shouldShowPageTicker(route)).toBe(true);
      expect(getPageTickerMode(route)).toBeNull();
    }
    // Exact route matching: do not leak the ticker into unrelated subpages.
    expect(getBroadcastTickerSport(`${path}/unrelated`)).toBeNull();
  });

  it('gives the MLB and tennis pages their own catalogues', () => {
    // Both sat under the football feeds too. The categories are V1's own:
    // `baseball` and `tennis`. Their catalogues are thin — one scheduled game
    // and one 24/7 channel — but a thin real strip beats a wrong-sport one.
    expect(getBroadcastTickerSport('/mlb-scores')).toBe('baseball');
    expect(getBroadcastTickerSport('/tennis-scores')).toBe('tennis');
    for (const path of ['/mlb-scores', '/tennis-scores']) {
      expect(shouldShowPageTicker(path)).toBe(true);
      expect(getPageTickerMode(path)).toBeNull();
    }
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
