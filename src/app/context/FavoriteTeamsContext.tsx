import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import { normalizeTeamName } from '../services/matchAlerts';

const STORAGE_KEY = 'scorehub_favorite_teams';

function loadLocal(): string[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? (JSON.parse(stored) as string[]) : [];
  } catch {
    return [];
  }
}

interface FavoriteTeamsContextValue {
  /** Followed team names, as entered (display form). */
  favorites: string[];
  isFavorite: (team: string) => boolean;
  toggleFavorite: (team: string) => void;
  /** Replace the full list in one call. */
  replaceFavorites: (next: string[]) => void;
  clearFavorites: () => void;
}

const FavoriteTeamsContext = createContext<FavoriteTeamsContextValue | null>(null);

/**
 * App-wide followed-teams store.
 *
 * This used to live inside the `useFavoriteTeams` hook, so each caller got its
 * own `useState`. Four components call it — Settings, LiveScores, MyMatches and
 * AlertsContext — and only the one that performed the toggle saw the change:
 * following a team in Settings wrote localStorage and the profile correctly,
 * but the alerts feed kept comparing against a stale empty list until remount.
 * Sharing one provider fixes it.
 *
 * Persisted to localStorage (anonymous users) and synced to the Supabase
 * `user_preferences` table when signed in, via updateProfile.
 */
export function FavoriteTeamsProvider({ children }: { children: React.ReactNode }) {
  const { user, updateProfile } = useAuth();
  const [favorites, setFavorites] = useState<string[]>(() =>
    user?.preferences?.favorite_teams?.length ? user.preferences.favorite_teams : loadLocal(),
  );

  // Synchronous mirror of `favorites`, so rapid successive toggles cannot all
  // read the same stale snapshot. Also keeps persistence out of the setState
  // updater — the previous implementation called updateProfile from inside it,
  // which StrictMode double-invokes, firing a duplicate profile write.
  const favoritesRef = useRef<string[]>(favorites);

  // When the signed-in user's stored preferences arrive, prefer them.
  useEffect(() => {
    if (user?.preferences?.favorite_teams) {
      favoritesRef.current = user.preferences.favorite_teams;
      setFavorites(user.preferences.favorite_teams);
    }
  }, [user?.preferences?.favorite_teams]);

  const favoriteSet = useMemo(() => new Set(favorites.map(normalizeTeamName)), [favorites]);

  const persist = useCallback(
    (next: string[]) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // storage unavailable — continue in-memory
      }
      if (user) {
        updateProfile({ preferences: { favorite_teams: next } }).catch(() => {
          // profile sync failure shouldn't break the local toggle
        });
      }
    },
    [user, updateProfile],
  );

  const apply = useCallback(
    (next: string[]) => {
      favoritesRef.current = next;
      setFavorites(next);
      persist(next);
    },
    [persist],
  );

  const isFavorite = useCallback((team: string) => favoriteSet.has(normalizeTeamName(team)), [
    favoriteSet,
  ]);

  const toggleFavorite = useCallback(
    (team: string) => {
      const normalized = normalizeTeamName(team);
      const current = favoritesRef.current;
      const next = current.some((t) => normalizeTeamName(t) === normalized)
        ? current.filter((t) => normalizeTeamName(t) !== normalized)
        : [...current, team.trim()];
      apply(next);
    },
    [apply],
  );

  const replaceFavorites = useCallback(
    (next: string[]) => {
      const deduped = Array.from(new Set(next.map((t) => t.trim()).filter(Boolean)));
      apply(deduped);
    },
    [apply],
  );

  const clearFavorites = useCallback(() => {
    favoritesRef.current = [];
    setFavorites([]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    if (user) {
      updateProfile({ preferences: { favorite_teams: [] } }).catch(() => {});
    }
  }, [user, updateProfile]);

  return (
    <FavoriteTeamsContext.Provider
      value={{ favorites, isFavorite, toggleFavorite, replaceFavorites, clearFavorites }}
    >
      {children}
    </FavoriteTeamsContext.Provider>
  );
}

export function useFavoriteTeams(): FavoriteTeamsContextValue {
  const ctx = useContext(FavoriteTeamsContext);
  if (!ctx) throw new Error('useFavoriteTeams must be used within FavoriteTeamsProvider');
  return ctx;
}
