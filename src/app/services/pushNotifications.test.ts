import { afterEach, describe, expect, it, vi } from 'vitest';
import { MatchAlert } from './matchAlerts';
import { PUSH_ICON, firePushNotification, isPushSupported } from './pushNotifications';

class MockNotification {
  static permission: NotificationPermission = 'granted';
  static instances: MockNotification[] = [];
  title: string;
  options: NotificationOptions;
  onclick: (() => void) | null = null;
  closed = false;

  constructor(title: string, options?: NotificationOptions) {
    this.title = title;
    this.options = options ?? {};
    MockNotification.instances.push(this);
  }

  close() {
    this.closed = true;
  }
}

function stubNotification(permission: NotificationPermission = 'granted') {
  MockNotification.permission = permission;
  MockNotification.instances = [];
  vi.stubGlobal('Notification', MockNotification);
}

function goalAlert(): MatchAlert {
  return {
    id: 'goal-1',
    matchId: 7,
    type: 'goal',
    title: 'Arsenal scores! Arsenal 1-0 Chelsea',
    detail: 'Premier League',
    timestamp: Date.now(),
    read: false,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('isPushSupported', () => {
  it('is false when the Notification API is missing (e.g. jsdom default)', () => {
    expect(isPushSupported()).toBe(false);
  });

  it('is true once Notification exists', () => {
    stubNotification();
    expect(isPushSupported()).toBe(true);
  });
});

describe('firePushNotification', () => {
  it('returns null when unsupported', () => {
    expect(firePushNotification(goalAlert())).toBeNull();
  });

  it('returns null when permission is not granted', () => {
    stubNotification('denied');
    expect(firePushNotification(goalAlert())).toBeNull();
    expect(MockNotification.instances).toHaveLength(0);
  });

  it('fires with title, league body, dedupe tag and app icon', () => {
    stubNotification('granted');
    const n = firePushNotification(goalAlert());

    expect(n).toBeInstanceOf(MockNotification);
    expect(MockNotification.instances).toHaveLength(1);
    const fired = n as unknown as MockNotification;
    expect(fired.title).toBe('Arsenal scores! Arsenal 1-0 Chelsea');
    expect(fired.options.body).toContain('Premier League');
    expect(fired.options.tag).toBe('goal-1');
    expect(fired.options.icon).toBe(PUSH_ICON);
  });

  it('focuses the tab and dismisses on click', () => {
    stubNotification('granted');
    const focus = vi.fn();
    vi.stubGlobal('focus', focus);
    // `window.focus` — stub via the global window object.
    Object.defineProperty(window, 'focus', { value: focus, configurable: true });

    const n = firePushNotification(goalAlert()) as unknown as MockNotification;
    n?.onclick?.();

    expect(focus).toHaveBeenCalled();
    expect(n.closed).toBe(true);
  });

  it('returns null when construction throws', () => {
    stubNotification('granted');
    vi.stubGlobal(
      'Notification',
      class Throwing {
        static permission: NotificationPermission = 'granted';
        constructor() {
          throw new Error('not allowed');
        }
      },
    );
    expect(firePushNotification(goalAlert())).toBeNull();
  });
});
