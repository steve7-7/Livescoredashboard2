import { MatchAlert, formatAlertTime } from './matchAlerts';

/**
 * App badge for native notifications, reused from the favicon motif. A data
 * URI keeps it working offline with no extra asset to ship; vector art scales
 * cleanly to notification-icon size.
 */
export const PUSH_ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%2300d4ff'/%3E%3Cpath d='M8 22l6-8 4 4 6-9' stroke='%230d1117' stroke-width='3' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E";

export function isPushSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/**
 * Fire one native browser notification for an in-app alert. Resolves to the
 * Notification, or null when unsupported, not permitted, or construction
 * throws (some browsers throw outside a user gesture / secure context).
 * Clicking the notification focuses the tab and dismisses it.
 */
export function firePushNotification(alert: MatchAlert): Notification | null {
  if (!isPushSupported()) return null;
  if (Notification.permission !== 'granted') return null;
  try {
    const notification = new Notification(alert.title, {
      body: `${alert.detail} · ${formatAlertTime(alert.timestamp)}`,
      tag: alert.id,
      icon: PUSH_ICON,
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    return notification;
  } catch {
    return null;
  }
}
