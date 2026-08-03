import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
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

/**
 * Followed teams. Persisted to localStorage (anonymous users) and synced to
 * the Supabase `user_preferences` table when signed in (via updateProfile).
 */
export function useFavoriteTeams() {
  const { user, updateProfile } = useAuth();
  const [favorites, setFavorites] = useState<string[]>(() =>
    user?.preferences?.favorite_teams?.length ? user.preferences.favorite_teams : loadLocal()
  );

  // When the signed-in user's stored preferences arrive, prefer them
  useEffect(() => {
    if (user?.preferences?.favorite_teams) {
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
    [user, updateProfile]
  );

  const isFavorite = useCallback(
    (team: string) => favoriteSet.has(normalizeTeamName(team)),
    [favoriteSet]
  );

  const toggleFavorite = useCallback(
    (team: string) => {
      setFavorites((prev) => {
        const next = favoriteSet.has(normalizeTeamName(team))
          ? prev.filter((t) => normalizeTeamName(t) !== normalizeTeamName(team))
          : [...prev, team.trim()];
        persist(next);
        return next;
      });
    },
    [favoriteSet, persist]
  );

  /** Replace the full list in one call (avoids stale-state races). */
  const replaceFavorites = useCallback(
    (next: string[]) => {
      const deduped = Array.from(new Set(next.map((t) => t.trim()).filter(Boolean)));
      setFavorites(deduped);
      persist(deduped);
    },
    [persist]
  );

  const clearFavorites = useCallback(() => {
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

  return { favorites, isFavorite, toggleFavorite, replaceFavorites, clearFavorites };
}
