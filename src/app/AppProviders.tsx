import React from 'react';
import { AuthProvider } from './context/AuthContext';
import { SavedPredictionsProvider } from './context/SavedPredictionsContext';
import { FavoriteTeamsProvider } from './context/FavoriteTeamsContext';
import { AlertsProvider } from './context/AlertsContext';

/**
 * The app's provider stack, in nesting order.
 *
 * Kept in one place because `routes.test.tsx` used to duplicate it by hand and
 * silently drifted when SavedPredictionsProvider was added — the test claimed
 * to render "the same provider tree the app uses" while missing a provider, so
 * any route touching that state would have thrown only in production.
 *
 * Order matters:
 * - SavedPredictionsProvider and FavoriteTeamsProvider both call `useAuth()`,
 *   so they must sit inside AuthProvider.
 * - AlertsProvider calls `useFavoriteTeams()`, so it must sit inside
 *   FavoriteTeamsProvider.
 */
export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      {/* Bookmarks and followed teams are shared across pages, so their stores
          live above the router rather than in each consumer. */}
      <SavedPredictionsProvider>
        <FavoriteTeamsProvider>
          <AlertsProvider>{children}</AlertsProvider>
        </FavoriteTeamsProvider>
      </SavedPredictionsProvider>
    </AuthProvider>
  );
}

export default AppProviders;
