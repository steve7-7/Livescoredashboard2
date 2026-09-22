import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellRing, Radio, Goal, Flag, CheckCheck, Trash2, Star } from 'lucide-react';
import { useAlerts } from '@/app/context/AlertsContext';
import { formatAlertTime, MatchAlert } from '@/app/services/matchAlerts';

const TYPE_ICON: Record<MatchAlert['type'], React.ReactNode> = {
  live: <Radio className="h-4 w-4 text-accent-success" />,
  goal: <Goal className="h-4 w-4 text-accent" />,
  final: <Flag className="h-4 w-4 text-premium" />,
};

/**
 * Bell + dropdown notification center (in-app alerts for followed teams).
 * Renders inside the header; consumes the app-wide AlertsContext.
 */
const NotificationsPanel: React.FC = () => {
  const { alerts, unread, markAllRead, clearAlerts, push } = useAlerts();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // Close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative min-h-11 min-w-11 rounded-xl bg-white/5 p-2.5 text-white transition-all hover:bg-white/10 hover:text-white"
        aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ''}`}
        aria-expanded={open}
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-4 top-16 z-30 mt-2 max-h-[calc(100dvh-5rem)] overflow-y-auto sm:absolute sm:inset-x-auto sm:right-0 sm:top-full rounded-xl border border-white/10 bg-surface shadow-2xl sm:w-96">
          <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
            <p className="text-sm font-semibold text-white">Notifications</p>
            <div className="flex items-center gap-1">
              {alerts.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-white transition-colors hover:bg-white/10 hover:text-white"
                    aria-label="Mark all as read"
                  >
                    <CheckCheck className="h-3.5 w-3.5" /> Read all
                  </button>
                  <button
                    type="button"
                    onClick={clearAlerts}
                    className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-white transition-colors hover:bg-white/10 hover:text-red-400"
                    aria-label="Clear all notifications"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {push.supported && (
            <div className="flex items-center justify-between gap-3 border-b border-white/5 px-4 py-2.5">
              <span className="flex items-center gap-2 text-xs text-white">
                <BellRing className="h-3.5 w-3.5" />
                Background alerts
              </span>
              {push.permission === 'denied' ? (
                <span className="text-[11px] text-white">Blocked in browser settings</span>
              ) : (
                <button
                  type="button"
                  role="switch"
                  aria-checked={push.enabled}
                  aria-label="Background browser notifications"
                  onClick={() => push.setEnabled(!push.enabled)}
                  className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                    push.enabled ? 'bg-accent' : 'bg-white/10'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      push.enabled ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              )}
            </div>
          )}

          {alerts.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <Bell className="mx-auto mb-3 h-6 w-6 text-white" />
              <p className="text-sm font-medium text-white">No alerts yet</p>
              <p className="mx-auto mt-1 max-w-[240px] text-xs leading-relaxed text-white">
                Tap the <Star className="inline h-3 w-3 text-yellow-400" /> on any match to follow the
                teams — you&apos;ll be notified when they go live, score, or finish.
              </p>
            </div>
          ) : (
            <ul className="max-h-80 overflow-y-auto">
              {alerts.map((alert) => (
                <li
                  key={alert.id}
                  className={`flex gap-3 border-b border-white/5 px-4 py-3 ${alert.read ? 'opacity-60' : ''}`}
                >
                  <span className="mt-0.5 shrink-0">{TYPE_ICON[alert.type]}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium leading-snug text-white">{alert.title}</p>
                    <p className="mt-0.5 text-xs text-white">
                      {alert.detail} · {formatAlertTime(alert.timestamp)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export default NotificationsPanel;
