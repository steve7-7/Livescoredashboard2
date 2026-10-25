import { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadSportSrcCategories,
  loadSportSrcMatches,
  loadSportSrcSources,
  SPORTSRC_FALLBACK_CATEGORIES,
  type SportSrcCategory,
  type SportSrcMatch,
  type SportSrcSource,
} from '@/app/services/sportSrcStreams';

/**
 * How often the broadcast list is re-read while the page is open.
 *
 * Longer than the Watch page's minute: this listing has no live clock or score
 * to keep current, the provider caches for five minutes itself, and the free
 * tier is metered per day — polling faster would spend quota to learn nothing.
 */
export const SPORTSRC_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export interface SportSrcListing {
  categories: SportSrcCategory[];
  category: string;
  setCategory: (next: string) => void;
  matches: SportSrcMatch[];
  loading: boolean;
  error: string | null;
  updatedAt: number | null;
  refetch: () => void;
}

/**
 * The broadcast listing for one sport.
 *
 * Failures are surfaced, never smoothed over: an empty list and a failed
 * request look identical on screen unless the error is kept.
 */
export function useSportSrcStreams(initialCategory = 'football'): SportSrcListing {
  const [category, setCategoryState] = useState(initialCategory);
  const [categories, setCategories] = useState<SportSrcCategory[]>([
    ...SPORTSRC_FALLBACK_CATEGORIES,
  ]);
  const [matches, setMatches] = useState<SportSrcMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  /** Latest request wins: switching sports quickly must not show the old one. */
  const token = useRef(0);
  const inFlight = useRef(false);

  const fetchMatches = useCallback(
    async (target: string, { silent = false }: { silent?: boolean } = {}) => {
      if (silent && inFlight.current) return;
      inFlight.current = true;
      const current = ++token.current;

      if (!silent) {
        setLoading(true);
        setError(null);
      }

      try {
        const next = await loadSportSrcMatches(target);
        if (current !== token.current) return;
        setMatches(next);
        setError(null);
        setUpdatedAt(Date.now());
      } catch (err) {
        if (current !== token.current) return;
        setMatches([]);
        setError(
          err instanceof Error
            ? err.message
            : 'The broadcast listing could not be loaded right now.',
        );
      } finally {
        if (current === token.current) setLoading(false);
        inFlight.current = false;
      }
    },
    [],
  );

  useEffect(() => {
    void fetchMatches(category);
  }, [category, fetchMatches]);

  // The sport list is navigation only; it degrades to the shipped list.
  useEffect(() => {
    let active = true;
    void loadSportSrcCategories().then((list) => {
      if (active) setCategories(list);
    });
    return () => {
      active = false;
    };
  }, []);

  // Keep the list current while the tab is in the foreground.
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void fetchMatches(category, { silent: true });
    }, SPORTSRC_REFRESH_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [category, fetchMatches]);

  const setCategory = useCallback((next: string) => {
    setCategoryState((prev) => (prev === next ? prev : next));
  }, []);

  const refetch = useCallback(() => {
    void fetchMatches(category);
  }, [category, fetchMatches]);

  return {
    categories,
    category,
    setCategory,
    matches,
    loading,
    error,
    updatedAt,
    refetch,
  };
}

export interface SportSrcFeedState {
  sources: SportSrcSource[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

/**
 * The feeds for the selected match, loaded on demand.
 *
 * Deliberately lazy: the listing covers every broadcast of the day, and the
 * provider meters requests. Asking for one detail per visible card would spend
 * a dozen calls to render numbers nobody has asked for yet.
 */
export function useSportSrcSources(match: SportSrcMatch | null): SportSrcFeedState {
  const [sources, setSources] = useState<SportSrcSource[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = useRef(0);

  const load = useCallback(async (target: SportSrcMatch) => {
    const current = ++token.current;
    setLoading(true);
    setError(null);
    try {
      const next = await loadSportSrcSources(target.category, target.id);
      if (current !== token.current) return;
      setSources(next);
      if (next.length === 0) setError('This match is listed without any feeds right now.');
    } catch (err) {
      if (current !== token.current) return;
      setSources([]);
      setError(
        err instanceof Error ? err.message : 'The feeds for this match could not be loaded.',
      );
    } finally {
      if (current === token.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Invalidate any in-flight lookup so a slow one cannot land on the next match.
    token.current += 1;
    if (!match) {
      setSources([]);
      setError(null);
      setLoading(false);
      return;
    }
    void load(match);
  }, [match, load]);

  const refetch = useCallback(() => {
    if (match) void load(match);
  }, [load, match]);

  return { sources, loading, error, refetch };
}
