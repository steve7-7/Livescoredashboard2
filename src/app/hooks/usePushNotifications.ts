import { useCallback, useEffect, useState } from 'react';
import { MatchAlert } from '@/app/services/matchAlerts';
import { firePushNotification, isPushSupported } from '@/app/services/pushNotifications';

const STORAGE_KEY = 'scorehub_push_enabled';

export type PushPermission = NotificationPermission | 'unsupported';

/** Permissions API says 'prompt' where the Notification API says 'default'. */
function fromPermissionState(state: PermissionState): NotificationPermission {
  if (state === 'granted') return 'granted';
  if (state === 'denied') return 'denied';
  return 'default';
}

/**
 * Background browser notifications for match alerts. Explicit opt-in: the
 * toggle requests OS/browser permission on enable and persists the choice.
 * `notify` only fires while the tab is hidden — a visible tab already shows
 * the in-app bell, so doubling up would just be noise.
 */
export function usePushNotifications() {
  const [supported] = useState(isPushSupported);
  const [permission, setPermission] = useState<PushPermission>(() =>
    isPushSupported() ? Notification.permission : 'unsupported',
  );
  const [enabled, setEnabledState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  // Track permission changes made outside the app (browser site settings).
  useEffect(() => {
    if (!supported) return;
    const queryFn = navigator.permissions?.query?.bind(navigator.permissions);
    if (!queryFn) return;
    let status: PermissionStatus | null = null;
    let cancelled = false;
    queryFn({ name: 'notifications' })
      .then((s) => {
        if (cancelled) return;
        status = s;
        setPermission(fromPermissionState(s.state));
        s.onchange = () => setPermission(fromPermissionState(s.state));
      })
      .catch(() => {
        // Permissions API unavailable for notifications — manual refresh only.
      });
    return () => {
      cancelled = true;
      if (status) status.onchange = null;
    };
  }, [supported]);

  const persist = useCallback((next: boolean) => {
    setEnabledState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      // storage unavailable — in-memory only
    }
  }, []);

  const setEnabled = useCallback(
    async (next: boolean): Promise<void> => {
      if (!next) {
        persist(false);
        return;
      }
      if (!isPushSupported()) return;
      if (Notification.permission === 'granted') {
        persist(true);
        return;
      }
      if (Notification.permission === 'denied') {
        // Re-prompting a denial is a no-op; the user must re-allow in site
        // settings. Just sync the state so the UI shows the hint.
        setPermission('denied');
        return;
      }
      try {
        const result = await Notification.requestPermission();
        setPermission(result);
        if (result === 'granted') persist(true);
      } catch {
        // keep disabled
      }
    },
    [persist],
  );

  const notify = useCallback(
    (alerts: MatchAlert[]): void => {
      if (!enabled) return;
      if (!isPushSupported() || Notification.permission !== 'granted') return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'hidden') return;
      for (const alert of alerts) firePushNotification(alert);
    },
    [enabled],
  );

  return { supported, permission, enabled, setEnabled, notify };
}
