import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';

interface SavedPredictionsContextValue {
  /** Bookmarked prediction ids for the signed-in user. */
  savedPredictions: string[];
  isSaved: (predictionId: string) => boolean;
  savePrediction: (predictionId: string) => Promise<boolean>;
  removeSavedPrediction: (predictionId: string) => Promise<boolean>;
  toggleSaved: (predictionId: string) => Promise<boolean>;
  loading: boolean;
}

const SavedPredictionsContext = createContext<SavedPredictionsContextValue | null>(null);

/**
 * App-wide bookmark store for prediction cards.
 *
 * This used to live inside the `useSavedPredictions` hook itself, which meant
 * every caller got its own `useState`. `PredictionCard` and `PredictionsList`
 * each mounted an instance, so bookmarking a card updated only that card's
 * copy: localStorage was written correctly, but the "Saved only" filter on the
 * predictions page stayed stale until a reload. Sharing one provider fixes it.
 *
 * Storage is localStorage only, keyed per user id — bookmarks do not follow a
 * user across devices. Real sync needs a Supabase table (there is no
 * `saved_predictions` table in supabase_setup.sql yet).
 */
export function SavedPredictionsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);

  // Synchronous mirror of `saved`. Mutations read and write this rather than
  // the render-time state, so two toggles inside one tick (a fast double-click,
  // or a burst of programmatic calls) cannot both see the same stale snapshot.
  const savedRef = useRef<Set<string>>(new Set());

  const storageKey = `saved_predictions_${user?.id || 'anon'}`;

  // Reload on every user change. The key is per-user, so signing in, signing
  // out or switching accounts must not leak the previous user's bookmarks.
  useEffect(() => {
    let loaded = new Set<string>();
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) loaded = new Set(JSON.parse(stored) as string[]);
    } catch (err) {
      console.error('Error loading saved predictions:', err);
    }
    savedRef.current = loaded;
    setSaved(loaded);
  }, [storageKey]);

  const write = useCallback(
    (next: Set<string>) => {
      savedRef.current = next;
      setSaved(next);
      try {
        localStorage.setItem(storageKey, JSON.stringify(Array.from(next)));
      } catch (err) {
        console.error('Error persisting saved predictions:', err);
      }
    },
    [storageKey],
  );

  const savePrediction = useCallback(
    async (predictionId: string) => {
      if (!user) return false;
      try {
        setLoading(true);
        write(new Set(savedRef.current).add(predictionId));
        return true;
      } catch (err) {
        console.error('Error saving prediction:', err);
        return false;
      } finally {
        setLoading(false);
      }
    },
    [user, write],
  );

  const removeSavedPrediction = useCallback(
    async (predictionId: string) => {
      if (!user) return false;
      try {
        setLoading(true);
        const next = new Set(savedRef.current);
        next.delete(predictionId);
        write(next);
        return true;
      } catch (err) {
        console.error('Error removing saved prediction:', err);
        return false;
      } finally {
        setLoading(false);
      }
    },
    [user, write],
  );

  const isSaved = useCallback((predictionId: string) => saved.has(predictionId), [saved]);

  const toggleSaved = useCallback(
    async (predictionId: string) =>
      savedRef.current.has(predictionId)
        ? removeSavedPrediction(predictionId)
        : savePrediction(predictionId),
    [savePrediction, removeSavedPrediction],
  );

  return (
    <SavedPredictionsContext.Provider
      value={{
        savedPredictions: Array.from(saved),
        isSaved,
        savePrediction,
        removeSavedPrediction,
        toggleSaved,
        loading,
      }}
    >
      {children}
    </SavedPredictionsContext.Provider>
  );
}

export function useSavedPredictions(): SavedPredictionsContextValue {
  const ctx = useContext(SavedPredictionsContext);
  if (!ctx) throw new Error('useSavedPredictions must be used within SavedPredictionsProvider');
  return ctx;
}
