import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCOREBOARD_GROUPING_KEY, useScoreboardGrouping } from './useScoreboardGrouping';

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

describe('scoreboard grouping preference', () => {
  it('defaults to country and saves a valid selection for remounts', () => {
    const first = renderHook(useScoreboardGrouping);
    expect(first.result.current[0]).toBe('country');
    act(() => first.result.current[1]('league'));
    expect(localStorage.getItem(SCOREBOARD_GROUPING_KEY)).toBe('league');
    first.unmount();
    expect(renderHook(useScoreboardGrouping).result.current[0]).toBe('league');
  });
  it('ignores invalid saved preferences', () => {
    localStorage.setItem(SCOREBOARD_GROUPING_KEY, 'unexpected');
    expect(renderHook(useScoreboardGrouping).result.current[0]).toBe('country');
  });
  it('works when reading or writing storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('blocked'); });
    const { result } = renderHook(useScoreboardGrouping);
    expect(result.current[0]).toBe('country');
    act(() => result.current[1]('league'));
    expect(result.current[0]).toBe('league');
  });
  it('syncs changes from another tab, including cleared preferences', () => {
    const { result } = renderHook(useScoreboardGrouping);
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: SCOREBOARD_GROUPING_KEY, newValue: 'league' })));
    expect(result.current[0]).toBe('league');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: 'country' })));
    expect(result.current[0]).toBe('league');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: null })));
    expect(result.current[0]).toBe('country');
  });
});
