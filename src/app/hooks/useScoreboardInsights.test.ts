import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCOREBOARD_INSIGHTS_KEY, useScoreboardInsights } from './useScoreboardInsights';

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

describe('scoreboard insight preference', () => {
  it('defaults to both modules and restores a saved selection after remounting', () => {
    const first = renderHook(useScoreboardInsights);
    expect(first.result.current[0]).toBe('both');
    act(() => first.result.current[1]('headlines'));
    expect(localStorage.getItem(SCOREBOARD_INSIGHTS_KEY)).toBe('headlines');
    first.unmount();
    expect(renderHook(useScoreboardInsights).result.current[0]).toBe('headlines');
  });
  it.each(['headlines', 'predictions', 'none', 'both'])('accepts the saved %s option', (option) => {
    localStorage.setItem(SCOREBOARD_INSIGHTS_KEY, option);
    expect(renderHook(useScoreboardInsights).result.current[0]).toBe(option);
  });
  it('safely ignores an invalid preference', () => {
    localStorage.setItem(SCOREBOARD_INSIGHTS_KEY, 'broken');
    expect(renderHook(useScoreboardInsights).result.current[0]).toBe('both');
  });
  it('remains usable when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('blocked'); });
    const { result } = renderHook(useScoreboardInsights);
    act(() => result.current[1]('none'));
    expect(result.current[0]).toBe('none');
  });
  it('synchronizes other-tab changes and resets when storage is cleared', () => {
    const { result } = renderHook(useScoreboardInsights);
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: SCOREBOARD_INSIGHTS_KEY, newValue: 'predictions' })));
    expect(result.current[0]).toBe('predictions');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated', newValue: 'none' })));
    expect(result.current[0]).toBe('predictions');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: null })));
    expect(result.current[0]).toBe('both');
  });
});
