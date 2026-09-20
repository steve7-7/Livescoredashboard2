import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { LiveMatch } from '@/app/data/sportsData';
import { useMatchAlerts } from './useMatchAlerts';

function match(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 1,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 0,
    awayScore: 0,
    time: "12'",
    minute: "12'",
    status: 'live',
    kickoffAt: '2026-09-20T16:30:00.000Z',
    homeColor: '#EF0107',
    awayColor: '#034694',
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('useMatchAlerts', () => {
  it('emits nothing on the initial snapshot (baseline, not news)', () => {
    const onAlerts = vi.fn();
    const { result } = renderHook(({ m, f }) => useMatchAlerts(m, f, { onAlerts }), {
      initialProps: { m: [match()], f: ['Arsenal'] },
    });

    expect(result.current.alerts).toHaveLength(0);
    expect(result.current.unread).toBe(0);
    expect(onAlerts).not.toHaveBeenCalled();
  });

  it('alerts when a followed match goes live mid-session', () => {
    const onAlerts = vi.fn();
    const { result, rerender } = renderHook(({ m, f }) => useMatchAlerts(m, f, { onAlerts }), {
      initialProps: { m: [match({ status: 'scheduled' })], f: ['Arsenal'] },
    });
    expect(result.current.alerts).toHaveLength(0);

    rerender({ m: [match({ status: 'scheduled' }), match({ id: 2, status: 'live' })], f: ['Arsenal'] });

    expect(result.current.alerts).toHaveLength(1);
    expect(result.current.alerts[0]).toMatchObject({ type: 'live', matchId: 2 });
    expect(result.current.unread).toBe(1);
    expect(onAlerts).toHaveBeenCalledTimes(1);
    expect(onAlerts.mock.calls[0][0]).toHaveLength(1);
  });

  it('alerts on goals for favorites and ignores other matches', () => {
    const onAlerts = vi.fn();
    const { result, rerender } = renderHook(({ m, f }) => useMatchAlerts(m, f, { onAlerts }), {
      initialProps: {
        m: [match(), match({ id: 9, homeTeam: 'Spurs', awayTeam: 'West Ham' })],
        f: ['arsenal'],
      },
    });

    rerender({
      m: [
        match({ homeScore: 1 }),
        match({ id: 9, homeTeam: 'Spurs', awayTeam: 'West Ham', homeScore: 1 }),
      ],
      f: ['arsenal'],
    });

    expect(result.current.alerts).toHaveLength(1);
    expect(result.current.alerts[0]).toMatchObject({
      type: 'goal',
      title: 'Arsenal scores! Arsenal 1-0 Chelsea',
    });
    expect(onAlerts).toHaveBeenCalledTimes(1);
  });

  it('alerts once on full time without a duplicate goal alert', () => {
    const onAlerts = vi.fn();
    const { result, rerender } = renderHook(({ m, f }) => useMatchAlerts(m, f, { onAlerts }), {
      initialProps: { m: [match({ homeScore: 1 })], f: ['Chelsea'] },
    });

    rerender({ m: [match({ homeScore: 1, status: 'final' })], f: ['Chelsea'] });

    expect(result.current.alerts).toHaveLength(1);
    expect(result.current.alerts[0].type).toBe('final');
    expect(onAlerts).toHaveBeenCalledTimes(1);
  });

  it('marks all read and clears the persisted center', () => {
    const { result, rerender } = renderHook(({ m, f }) => useMatchAlerts(m, f), {
      initialProps: { m: [match()], f: ['Arsenal'] },
    });
    rerender({ m: [match({ homeScore: 1 })], f: ['Arsenal'] });
    expect(result.current.unread).toBe(1);

    act(() => result.current.markAllRead());
    expect(result.current.unread).toBe(0);
    expect(result.current.alerts.every((a) => a.read)).toBe(true);

    act(() => result.current.clearAlerts());
    expect(result.current.alerts).toHaveLength(0);
    expect(localStorage.getItem('scorehub_alerts')).toBeNull();
  });
});
