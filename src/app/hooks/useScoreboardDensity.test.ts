import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCOREBOARD_DENSITY_KEY, useScoreboardDensity } from './useScoreboardDensity';

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

describe('scoreboard density preference', () => {
  it('defaults to compact and saves a valid selection for remounts', () => {
    const first = renderHook(useScoreboardDensity);
    expect(first.result.current[0]).toBe('compact');
    act(() => first.result.current[1]('comfortable'));
    expect(localStorage.getItem(SCOREBOARD_DENSITY_KEY)).toBe('comfortable');
    first.unmount();
    expect(renderHook(useScoreboardDensity).result.current[0]).toBe('comfortable');
  });
  it('ignores invalid saved preferences', () => {
    localStorage.setItem(SCOREBOARD_DENSITY_KEY, 'unexpected');
    expect(renderHook(useScoreboardDensity).result.current[0]).toBe('compact');
  });
  it('works when reading or writing storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('blocked'); });
    const { result } = renderHook(useScoreboardDensity);
    expect(result.current[0]).toBe('compact');
    act(() => result.current[1]('comfortable'));
    expect(result.current[0]).toBe('comfortable');
  });
  it('syncs changes from another tab, including cleared preferences', () => {
    const { result } = renderHook(useScoreboardDensity);
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: SCOREBOARD_DENSITY_KEY, newValue: 'comfortable' })));
    expect(result.current[0]).toBe('comfortable');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: 'compact' })));
    expect(result.current[0]).toBe('comfortable');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: null })));
    expect(result.current[0]).toBe('compact');
  });
});
