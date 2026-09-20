import { useCallback, useEffect, useRef, useState } from 'react';
import { LiveMatch } from '@/app/data/sportsData';
import { MatchAlert, deriveMatchAlerts } from '../services/matchAlerts';

const STORAGE_KEY = 'scorehub_alerts';
const MAX_ALERTS = 30;

function loadAlerts(): MatchAlert[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? (JSON.parse(stored) as MatchAlert[]) : [];
  } catch {
    return [];
  }
}

function persist(alerts: MatchAlert[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(alerts));
  } catch {
    // storage unavailable — in-memory only
  }
}

/**
 * In-app notification center: watches the live match feed for followed teams
 * and pushes alerts (match live / goal / full time). Alerts persist across
 * sessions in localStorage.
 */
export interface UseMatchAlertsOptions {
  /** Called with each newly derived batch (e.g. to raise push notifications). */
  onAlerts?: (alerts: MatchAlert[]) => void;
}

export function useMatchAlerts(matches: LiveMatch[], favorites: string[], opts?: UseMatchAlertsOptions) {
  const prevRef = useRef<LiveMatch[]>([]);
  // Ref, not dep: the callback must stay fresh without re-running detection.
  const onAlertsRef = useRef<UseMatchAlertsOptions['onAlerts']>(undefined);
  onAlertsRef.current = opts?.onAlerts;
  const [alerts, setAlerts] = useState<MatchAlert[]>(loadAlerts);
  const [unread, setUnread] = useState<number>(() => loadAlerts().filter((a) => !a.read).length);

  useEffect(() => {
    const next = deriveMatchAlerts(prevRef.current, matches, favorites);
    prevRef.current = matches;
    if (next.length === 0) return;
    onAlertsRef.current?.(next);

    setAlerts((existing) => {
      const merged = [...next, ...existing].slice(0, MAX_ALERTS);
      persist(merged);
      return merged;
    });
    setUnread((u) => u + next.length);
  }, [matches, favorites]);

  const markAllRead = useCallback(() => {
    setAlerts((existing) => {
      const updated = existing.map((a) => ({ ...a, read: true }));
      persist(updated);
      return updated;
    });
    setUnread(0);
  }, []);

  const clearAlerts = useCallback(() => {
    setAlerts([]);
    setUnread(0);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  return { alerts, unread, markAllRead, clearAlerts };
}
