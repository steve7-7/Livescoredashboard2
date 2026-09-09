/**
 * Followed teams.
 *
 * The implementation moved to `FavoriteTeamsContext` so that every consumer
 * shares one state. It used to live in this hook, which gave each caller its
 * own `useState`: Settings, LiveScores, MyMatches and AlertsContext each
 * mounted an instance, so following a team in Settings updated only Settings —
 * the alerts feed kept matching against a stale list until a remount.
 *
 * This module is kept as the public import path. Consumers must render inside
 * `<FavoriteTeamsProvider>`, mounted by `AppProviders`.
 */
export { useFavoriteTeams } from '../context/FavoriteTeamsContext';
