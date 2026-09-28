import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { feedAge, ScoreFeedStatus } from './ScoreFeedStatus';

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-09-28T12:00:00Z')); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('score feed freshness', () => {
  it('ages a successful check and reports a stalled feed without another request', () => {
    render(<ScoreFeedStatus source="espn-live" lastChecked={Date.now()} />);
    expect(screen.getByText('Auto-refresh · every 30s')).toBeTruthy();
    expect(screen.getByText('just now')).toBeTruthy();
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getByText('30s ago')).toBeTruthy();
    act(() => vi.advanceTimersByTime(75_000));
    expect(screen.getByRole('status').textContent).toContain('refresh delayed');
    expect(screen.getByText('1m ago')).toBeTruthy();
  });

  it.each([
    ['fallback-demo', 'Demo results · not live'],
    ['cache', 'Cached results · waiting for a live feed'],
    ['espn-day', 'Selected date · auto-refresh off'],
    ['loading', 'Checking score feed…'],
  ])('never shows a live-check age for %s', (source, label) => {
    render(<ScoreFeedStatus source={source} lastChecked={Date.now()} />);
    expect(screen.getByRole('status').textContent).toBe(label);
    expect(screen.queryByText('just now')).toBeNull();
    expect(screen.queryByText(/Auto-refresh · every/)).toBeNull();
  });

  it('reports refresh failure immediately and recovers on a successful load', () => {
    const { rerender } = render(<ScoreFeedStatus source="espn-live" lastChecked={Date.now()} error="network error" />);
    expect(screen.getByRole('status').textContent).toContain('refresh delayed');
    rerender(<ScoreFeedStatus source="espn-live" lastChecked={Date.now()} />);
    expect(screen.getByRole('status').textContent).toContain('Auto-refresh');
  });

  it('tracks browser connectivity and cleans up its timer on unmount', () => {
    const network = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const { unmount } = render(<ScoreFeedStatus source="api-live" lastChecked={Date.now()} />);
    network.mockReturnValue(false);
    act(() => window.dispatchEvent(new Event('offline')));
    expect(screen.getByRole('status').textContent).toContain('Browser offline');
    network.mockReturnValue(true);
    act(() => window.dispatchEvent(new Event('online')));
    expect(screen.getByRole('status').textContent).toContain('Auto-refresh');
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not invent timestamps for unknown or invalid checks', () => {
    render(<ScoreFeedStatus source="api-live" lastChecked={NaN} />);
    expect(screen.getByText('Last successful check unknown')).toBeTruthy();
    expect(feedAge(Date.now() + 60_000, Date.now())).toBeNull();
    expect(feedAge(null, Date.now())).toBeNull();
    expect(feedAge(Date.now() - 3_600_000, Date.now())).toBe('1h ago');
  });

  it('labels selected-date loading without suggesting auto-refresh', () => {
    render(<ScoreFeedStatus source="espn-day" loading />);
    expect(screen.getByRole('status').textContent).toBe('Loading selected date · auto-refresh off');
  });
});
