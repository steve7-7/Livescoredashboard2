import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import BoardDayBar, { dayLabel, parseDateKey, toDateKey } from './BoardDayBar';

afterEach(cleanup);

function keyOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

describe('day-key helpers', () => {
  it('round-trips local dates through YYYYMMDD', () => {
    const d = new Date(2026, 8, 24, 13, 30);
    expect(toDateKey(d)).toBe('20260924');
    expect(parseDateKey('20260924')?.getTime()).toBe(
      new Date(2026, 8, 24).getTime()
    );
    expect(parseDateKey('2026-09-24')).toBeNull();
    expect(parseDateKey('20261399')).toBeNull(); // month 13, day 99 → invalid
  });

  it('labels nearby days relative and the rest by weekday', () => {
    const now = new Date(2026, 8, 24, 20, 0);
    expect(dayLabel('20260924', now)).toBe('Today');
    expect(dayLabel('20260923', now)).toBe('Yesterday');
    expect(dayLabel('20260925', now)).toBe('Tomorrow');
    expect(dayLabel('20260920', now)).toBe(
      new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }).format(new Date(2026, 8, 20))
    );
  });
});

describe('BoardDayBar', () => {
  it('shows the live-mode label and hint when no day is picked', () => {
    render(<BoardDayBar dateKey={null} onSelect={() => undefined} />);
    expect(screen.getByText('Live')).toBeTruthy();
    expect(screen.getByText(/Pick a day to browse/)).toBeTruthy();
    expect(screen.queryByText('Back to live')).toBeNull();
  });

  it('steps backwards from the live board into yesterday', () => {
    const onSelect = vi.fn();
    render(<BoardDayBar dateKey={null} onSelect={onSelect} />);
    fireEvent.click(screen.getByLabelText('Previous day'));
    expect(onSelect).toHaveBeenCalledWith(keyOffset(-1));
  });

  it('shifts the selection by a day with the arrows', () => {
    const onSelect = vi.fn();
    render(<BoardDayBar dateKey="20260920" onSelect={onSelect} />);
    fireEvent.click(screen.getByLabelText('Next day'));
    expect(onSelect).toHaveBeenLastCalledWith('20260921');
    fireEvent.click(screen.getByLabelText('Previous day'));
    expect(onSelect).toHaveBeenLastCalledWith('20260919');
  });

  it('offers the day picker and a back-to-live exit while viewing a day', () => {
    const onSelect = vi.fn();
    render(<BoardDayBar dateKey="20260920" onSelect={onSelect} />);
    expect(screen.getByText('Sun, Sep 20')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Jump to a day'), {
      target: { value: '2026-10-01' },
    });
    expect(onSelect).toHaveBeenCalledWith('20261001');
    fireEvent.click(screen.getByText('Back to live'));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });
});
