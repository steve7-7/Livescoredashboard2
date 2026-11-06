import {act,cleanup,renderHook} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {useCentreMatchdays} from './useCentreMatchdays';
afterEach(()=>{cleanup();vi.useRealTimers();});
describe('local-calendar centre matchdays',()=>{
 it('advances the rail and the default selection across midnight and notifies the feed',()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date(2026,10,5,23,59,59));const notify=vi.fn();
  const {result}=renderHook(()=>useCentreMatchdays(notify));
  expect(notify).not.toHaveBeenCalled();
  act(()=>vi.advanceTimersByTime(1100));
  expect(result.current.todayKey).toBe('2026-11-6');expect(result.current.day).toBe('2026-11-6');
  expect(result.current.days[4].key).toBe('2026-11-6');expect(notify).toHaveBeenCalledWith('2026-11-6');
 });
 it('preserves an explicitly selected date while moving the surrounding rail',()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date(2026,10,5,23,59,59));const notify=vi.fn();
  const {result}=renderHook(()=>useCentreMatchdays(notify));
  act(()=>result.current.setDay('2026-11-7'));act(()=>vi.advanceTimersByTime(1100));
  expect(result.current.day).toBe('2026-11-7');expect(result.current.days[4].key).toBe('2026-11-6');
  expect(notify).toHaveBeenCalledTimes(1);
 });
 it('catches up after a sleeping/background tab resumes and removes timers on unmount',()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date(2026,10,5,12));
  const {result,unmount}=renderHook(()=>useCentreMatchdays());
  act(()=>{vi.setSystemTime(new Date(2026,10,8,12));window.dispatchEvent(new Event('focus'));});
  expect(result.current.todayKey).toBe('2026-11-8');expect(result.current.day).toBe('2026-11-8');
  unmount();expect(vi.getTimerCount()).toBe(0);
 });
 it('uses local calendar dates correctly at month and year boundaries',()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date(2026,11,31,23,59,59));const {result}=renderHook(()=>useCentreMatchdays());
  act(()=>vi.advanceTimersByTime(1100));expect(result.current.days[4].key).toBe('2027-1-1');
 });
});
