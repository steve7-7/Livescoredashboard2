import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { LiveMatch } from '@/app/data/sportsData';
import { describeScoreChanges, useScoreActivity } from './useScoreActivity';

const match: LiveMatch = { id: 1, sport: 'soccer', league: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
  homeScore: 0, awayScore: 0, status: 'live', time: "20'", homeColor: '#fff', awayColor: '#000', homeAbbr: 'ARS', awayAbbr: 'CHE' };
afterEach(cleanup);

describe('score activity tracking', () => {
  it('uses the first load as baseline, ignores clock-only updates and records corrections neutrally', () => {
    const { result, rerender } = renderHook(({ matches }) => useScoreActivity(matches, 'espn-live'), { initialProps: { matches: [match] } });
    expect(result.current.entries).toHaveLength(0);
    rerender({ matches: [{ ...match, time: "21'" }] });
    expect(result.current.entries).toHaveLength(0);
    rerender({ matches: [{ ...match, homeScore: 2 }] });
    expect(result.current.entries[0].message).toBe('Score changed: 0–0 → 2–0');
    rerender({ matches: [{ ...match, homeScore: 1 }] });
    expect(result.current.entries[0].message).toBe('Score changed: 2–0 → 1–0');
    expect(result.current.entries).toHaveLength(2);
  });

  it('records lifecycle transitions without inventing events from scheduled placeholder scores', () => {
    expect(describeScoreChanges({ ...match, status: 'scheduled' }, { ...match, homeScore: 1 })).toEqual(['Match started']);
    expect(describeScoreChanges(match, { ...match, status: 'halftime' })).toEqual(['Half-time reported']);
    expect(describeScoreChanges({ ...match, status: 'halftime' }, match)).toEqual(['Play resumed']);
    expect(describeScoreChanges(match, { ...match, status: 'final', homeScore: 1 })).toEqual(['Score changed: 0–0 → 1–0', 'Match marked finished']);
    expect(describeScoreChanges(match, { ...match, homeScore: NaN })).toEqual([]);
  });

  it.each(['fallback-demo', 'cache', 'espn-day', 'loading', 'live-streams', undefined])('does not record %s data', (source) => {
    const { result, rerender } = renderHook(({ matches }) => useScoreActivity(matches, source), { initialProps: { matches: [match] } });
    rerender({ matches: [{ ...match, homeScore: 1 }] });
    expect(result.current.recording).toBe(false);
    expect(result.current.entries).toHaveLength(0);
  });

  it('resets on provider or sport switches and re-baselines after a pause', () => {
    const { result, rerender } = renderHook(({ source, scope, paused, score }) => useScoreActivity([{ ...match, homeScore: score }], source, scope, paused),
      { initialProps: { source: 'espn-live', scope: 'all', paused: false, score: 0 } });
    rerender({ source: 'espn-live', scope: 'all', paused: false, score: 1 });
    expect(result.current.entries).toHaveLength(1);
    rerender({ source: 'api-live', scope: 'all', paused: false, score: 2 });
    expect(result.current.entries).toHaveLength(0);
    rerender({ source: 'api-live', scope: 'soccer', paused: false, score: 3 });
    expect(result.current.entries).toHaveLength(0);
    rerender({ source: 'api-live', scope: 'soccer', paused: true, score: 4 });
    rerender({ source: 'api-live', scope: 'soccer', paused: false, score: 5 });
    expect(result.current.entries).toHaveLength(0);
    rerender({ source: 'api-live', scope: 'soccer', paused: false, score: 6 });
    expect(result.current.entries[0].message).toBe('Score changed: 5–0 → 6–0');
  });

  it('ignores added, removed and returning matches or reused provider ids', () => {
    const { result, rerender } = renderHook(({ matches }) => useScoreActivity(matches, 'api-live'), { initialProps: { matches: [match] } });
    rerender({ matches: [] });
    rerender({ matches: [{ ...match, homeScore: 2 }] });
    rerender({ matches: [{ ...match, homeTeam: 'Other team', homeScore: 4 }] });
    expect(result.current.entries).toHaveLength(0);
  });

  it('bounds the log to 50 entries and clearing does not replay already observed changes', () => {
    const { result, rerender } = renderHook(({ score }) => useScoreActivity([{ ...match, homeScore: score }], 'api-live'), { initialProps: { score: 0 } });
    for (let score = 1; score <= 60; score++) rerender({ score });
    expect(result.current.entries).toHaveLength(50);
    expect(result.current.entries[0].message).toBe('Score changed: 59–0 → 60–0');
    act(() => result.current.clear());
    rerender({ score: 60 });
    expect(result.current.entries).toHaveLength(0);
    rerender({ score: 61 });
    expect(result.current.entries).toHaveLength(1);
  });
});
