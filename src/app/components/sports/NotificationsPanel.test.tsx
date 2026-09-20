import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach } from 'vitest';
import { useAlerts } from '@/app/context/AlertsContext';
import { MatchAlert } from '@/app/services/matchAlerts';
import NotificationsPanel from './NotificationsPanel';

vi.mock('@/app/context/AlertsContext', () => ({
  useAlerts: vi.fn(),
}));

const useAlertsMock = vi.mocked(useAlerts);

function mockAlerts(overrides: {
  alerts?: MatchAlert[];
  unread?: number;
  push?: { supported: boolean; permission: 'granted' | 'denied' | 'default'; enabled: boolean };
}) {
  const setEnabled = vi.fn(async (_next: boolean) => {});
  useAlertsMock.mockReturnValue({
    alerts: overrides.alerts ?? [],
    unread: overrides.unread ?? 0,
    markAllRead: vi.fn(),
    clearAlerts: vi.fn(),
    setFeed: vi.fn(),
    push: {
      supported: overrides.push?.supported ?? true,
      permission: overrides.push?.permission ?? 'default',
      enabled: overrides.push?.enabled ?? false,
      setEnabled,
    },
  } as never);
  return { setEnabled };
}

function openPanel() {
  fireEvent.click(screen.getByRole('button', { name: /notifications/i }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe('NotificationsPanel background alerts', () => {
  it('shows the toggle and enables background alerts on click', () => {
    const { setEnabled } = mockAlerts({});
    render(<NotificationsPanel />);
    openPanel();

    const toggle = screen.getByRole('switch', { name: 'Background browser notifications' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(setEnabled).toHaveBeenCalledWith(true);
  });

  it('reflects the enabled state', () => {
    mockAlerts({ push: { supported: true, permission: 'granted', enabled: true } });
    render(<NotificationsPanel />);
    openPanel();

    expect(
      screen
        .getByRole('switch', { name: 'Background browser notifications' })
        .getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('shows a hint instead of the toggle when blocked in browser settings', () => {
    mockAlerts({ push: { supported: true, permission: 'denied', enabled: false } });
    render(<NotificationsPanel />);
    openPanel();

    expect(screen.getByText('Blocked in browser settings')).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('hides the row entirely when the API is unsupported', () => {
    mockAlerts({ push: { supported: false, permission: 'default', enabled: false } });
    render(<NotificationsPanel />);
    openPanel();

    expect(screen.queryByText('Background alerts')).toBeNull();
  });

  it('still lists in-app alerts below the toggle row', () => {
    mockAlerts({
      alerts: [
        {
          id: 'goal-1',
          matchId: 7,
          type: 'goal',
          title: 'Arsenal scores! Arsenal 1-0 Chelsea',
          detail: 'Premier League',
          timestamp: Date.now(),
          read: false,
        },
      ],
      unread: 1,
    });
    render(<NotificationsPanel />);
    openPanel();

    expect(screen.getByText('Background alerts')).toBeTruthy();
    expect(screen.getByText('Arsenal scores! Arsenal 1-0 Chelsea')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Notifications (1 unread)' })).toBeTruthy();
  });
});
