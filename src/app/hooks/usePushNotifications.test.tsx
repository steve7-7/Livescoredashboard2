import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MatchAlert } from '@/app/services/matchAlerts';
import { usePushNotifications } from './usePushNotifications';

const STORAGE_KEY = 'scorehub_push_enabled';

class MockNotification {
  static permission: NotificationPermission = 'default';
  static requestPermission = vi.fn(async (): Promise<NotificationPermission> => 'granted');
  static instances: Array<{ title: string; options?: NotificationOptions }> = [];

  constructor(title: string, options?: NotificationOptions) {
    MockNotification.instances.push({ title, options });
  }

  close() {}
}

function stubNotification(permission: NotificationPermission = 'default') {
  MockNotification.permission = permission;
  MockNotification.instances = [];
  MockNotification.requestPermission.mockClear();
  vi.stubGlobal('Notification', MockNotification);
}

function setVisibility(state: Document['visibilityState']) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
}

function alert(id = 'goal-1'): MatchAlert {
  return {
    id,
    matchId: 7,
    type: 'goal',
    title: 'Arsenal scores!',
    detail: 'Premier League',
    timestamp: Date.now(),
    read: false,
  };
}

beforeEach(() => {
  localStorage.clear();
  // Keep the Permissions-API tracking out of these tests.
  Object.defineProperty(navigator, 'permissions', { value: undefined, configurable: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('usePushNotifications', () => {
  it('reports unsupported with no Notification API and never fires', () => {
    const { result } = renderHook(() => usePushNotifications());

    expect(result.current.supported).toBe(false);
    expect(result.current.permission).toBe('unsupported');
    expect(result.current.enabled).toBe(false);
    act(() => result.current.notify([alert()]));
  });

  it('enabling requests permission and persists the opt-in when granted', async () => {
    stubNotification('default');
    const { result } = renderHook(() => usePushNotifications());

    await act(async () => {
      await result.current.setEnabled(true);
    });

    expect(MockNotification.requestPermission).toHaveBeenCalled();
    expect(result.current.permission).toBe('granted');
    expect(result.current.enabled).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBe('1');
  });

  it('stays disabled when the user denies permission', async () => {
    stubNotification('default');
    MockNotification.requestPermission.mockResolvedValueOnce('denied');
    const { result } = renderHook(() => usePushNotifications());

    await act(async () => {
      await result.current.setEnabled(true);
    });

    expect(result.current.permission).toBe('denied');
    expect(result.current.enabled).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).not.toBe('1');
  });

  it('does not re-prompt when permission was already denied', async () => {
    stubNotification('denied');
    const { result } = renderHook(() => usePushNotifications());

    await act(async () => {
      await result.current.setEnabled(true);
    });

    expect(MockNotification.requestPermission).not.toHaveBeenCalled();
    expect(result.current.enabled).toBe(false);
  });

  it('restores the opt-in across mounts', () => {
    stubNotification('granted');
    localStorage.setItem(STORAGE_KEY, '1');
    const { result } = renderHook(() => usePushNotifications());

    expect(result.current.enabled).toBe(true);
  });

  it('fires while the tab is hidden, not while visible', () => {
    stubNotification('granted');
    localStorage.setItem(STORAGE_KEY, '1');
    const { result } = renderHook(() => usePushNotifications());
    expect(result.current.enabled).toBe(true);

    setVisibility('visible');
    act(() => result.current.notify([alert()]));
    expect(MockNotification.instances).toHaveLength(0);

    setVisibility('hidden');
    act(() => result.current.notify([alert()]));
    expect(MockNotification.instances).toHaveLength(1);
    expect(MockNotification.instances[0].title).toBe('Arsenal scores!');
  });

  it('does not fire when disabled or permission lapses', () => {
    stubNotification('granted');
    setVisibility('hidden');
    const { result } = renderHook(() => usePushNotifications());

    act(() => result.current.notify([alert()]));
    expect(MockNotification.instances).toHaveLength(0);

    MockNotification.permission = 'denied';
    localStorage.setItem(STORAGE_KEY, '1');
    const { result: enabled } = renderHook(() => usePushNotifications());
    act(() => enabled.current.notify([alert()]));
    expect(MockNotification.instances).toHaveLength(0);
  });
});
