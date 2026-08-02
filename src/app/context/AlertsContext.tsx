import React, { createContext, useCallback, useContext, useState } from 'react';
import { LiveMatch } from '@/app/data/sportsData';
import { MatchAlert } from '@/app/services/matchAlerts';
import { useMatchAlerts } from '@/app/hooks/useMatchAlerts';
import { useFavoriteTeams } from '@/app/hooks/useFavoriteTeams';

interface AlertsContextValue {
  alerts: MatchAlert[];
  unread: number;
  markAllRead: () => void;
  clearAlerts: () => void;
  /** Push the latest live-match snapshot; alerts are derived from changes. */
  setFeed: (matches: LiveMatch[]) => void;
}

const AlertsContext = createContext<AlertsContextValue | null>(null);

/**
 * App-wide in-app notification center. The dashboard pushes its live match
 * feed via setFeed; the header bell consumes alerts/unread. Favorite teams
 * come from useFavoriteTeams (shared with the rest of the app).
 */
export function AlertsProvider({ children }: { children: React.ReactNode }) {
  const [feed, setFeedState] = useState<LiveMatch[]>([]);
  const { favorites } = useFavoriteTeams();
  const { alerts, unread, markAllRead, clearAlerts } = useMatchAlerts(feed, favorites);

  const setFeed = useCallback((matches: LiveMatch[]) => {
    setFeedState(matches);
  }, []);

  return (
    <AlertsContext.Provider value={{ alerts, unread, markAllRead, clearAlerts, setFeed }}>
      {children}
    </AlertsContext.Provider>
  );
}

export function useAlerts(): AlertsContextValue {
  const ctx = useContext(AlertsContext);
  if (!ctx) throw new Error('useAlerts must be used within AlertsProvider');
  return ctx;
}
