import { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadBroadcastDetail,
  loadBroadcastListing,
  loadSportSrcCategories,
  SPORTSRC_FALLBACK_CATEGORIES,
  SportSrcError,
  type BroadcastDetail,
  type SportSrcCategory,
  type SportSrcMatch,
} from '@/app/services/sportSrcStreams';

/**
 * How often the listing is re-read while the page is open.
 *
 * Deliberately slow. The provider's free tier allows 1,000 requests/day and the
 * proxy caches for five minutes, so polling faster would spend the allowance to
 * learn nothing — this listing has no live clock or score that needs a 60-second
 * refresh, and the client cache is the same length.
 */
export const BROADCASTS_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export type BroadcastListingStatus = 'inprogress' | 'upcoming';

export interface BroadcastListingState {
  categories: SportSrcCategory[];
  sport: string;
  setSport: (next: string) => void;
  status: BroadcastListingStatus;
  setStatus: (next: BroadcastListingStatus) => void;
  /** Selected matchday (`YYYY-MM-DD`), or null for the provider's whole window. */
  date: string | null;
  setDate: (next: string | null) => void;
  /** The days worth offering — the provider publishes four, today included. */
  matchdays: string[];
  matches: SportSrcMatch[];
  loading: boolean;
  error: string | null;
  /** True when V2 was unavailable and the keyless fallback supplied the list. */
  degraded: boolean;
  /** Why the page fell back, when it did. */
  degradedReason: string | null;
  updatedAt: number | null;
  refetch: () => void;
}

/** The broadcast listing for one sport and status. */
export function useBroadcastListing(initialSport = 'football'): BroadcastListingState {
  const [sport, setSportState] = useState(initialSport);
  const [status, setStatusState] = useState<BroadcastListingStatus>('inprogress');
  const [date, setDateState] = useState<string | null>(null);
  const [categories, setCategories] = useState<SportSrcCategory[]>([
    ...SPORTSRC_FALLBACK_CATEGORIES,
  ]);
  const [matches, setMatches] = useState<SportSrcMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [degraded, setDegraded] = useState(false);
  const [degradedReason, setDegradedReason] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [matchdays, setMatchdays] = useState<string[]>([]);

  /** Latest request wins: switching sport quickly must not show the old one. */
  const token = useRef(0);
  const inFlight = useRef(false);

  const fetchListing = useCallback(
    async (
      targetSport: string,
      targetStatus: BroadcastListingStatus,
      targetDate: string | null,
      silent = false,
    ) => {
      if (silent && inFlight.current) return;
      inFlight.current = true;
      const current = ++token.current;

      if (!silent) {
        setLoading(true);
        setError(null);
      }

      try {
        const listing = await loadBroadcastListing(targetSport, targetStatus, {
          ...(targetDate ? { date: targetDate } : {}),
        });
        if (current !== token.current) return;
        setMatches(listing.matches);
        // Which days are worth offering is a property of the source, not a
        // guess made here: V2 publishes a window, V1 only has what it has.
        setMatchdays(listing.days);
        setDegraded(listing.degraded);
        setDegradedReason(listing.reason ?? null);
        setError(null);
        setUpdatedAt(Date.now());
      } catch (err) {
        if (current !== token.current) return;
        setMatches([]);
        setDegraded(false);
        setDegradedReason(null);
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
    void fetchListing(sport, status, date);
  }, [sport, status, date, fetchListing]);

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
      if (document.visibilityState === 'visible') void fetchListing(sport, status, date, true);
    }, BROADCASTS_REFRESH_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [sport, status, date, fetchListing]);

  const setSport = useCallback((next: string) => {
    setSportState((prev) => (prev === next ? prev : next));
  }, []);

  const setStatus = useCallback((next: BroadcastListingStatus) => {
    setStatusState((prev) => (prev === next ? prev : next));
  }, []);

  const setDate = useCallback((next: string | null) => {
    setDateState((prev) => (prev === next ? prev : next));
  }, []);

  const refetch = useCallback(() => {
    void fetchListing(sport, status, date);
  }, [sport, status, date, fetchListing]);

  return {
    categories,
    sport,
    setSport,
    status,
    setStatus,
    date,
    setDate,
    matchdays,
    matches,
    loading,
    error,
    degraded,
    degradedReason,
    updatedAt,
    refetch,
  };
}

export interface BroadcastDetailState {
  detail: BroadcastDetail | null;
  loading: boolean;
  error: string | null;
  /**
   * HTTP status when the provider answered at all.
   *
   * The match page needs it to tell "this broadcast has ended and the provider
   * has dropped it" (404, a real page state) apart from "the request failed"
   * (a retryable error). Without it every dead link would read as a bad
   * connection.
   */
  status?: number;
  /** `'network'` — no answer at all; `'provider'` — an answer we could not use. */
  kind?: 'network' | 'provider';
  refetch: () => void;
}

/**
 * Feeds and venue for the selected fixture, loaded on demand.
 *
 * Deliberately lazy: the listing can hold 50+ fixtures, the provider meters
 * requests, and a dozen detail calls to decorate cards nobody opened is exactly
 * how a free allowance disappears.
 */
export function useBroadcastDetail(
  match: Pick<SportSrcMatch, 'id' | 'source' | 'sport'> | null,
): BroadcastDetailState {
  const [detail, setDetail] = useState<BroadcastDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | undefined>(undefined);
  const [kind, setKind] = useState<'network' | 'provider' | undefined>(undefined);
  const token = useRef(0);

  const load = useCallback(async (target: Pick<SportSrcMatch, 'id' | 'source' | 'sport'>) => {
    const current = ++token.current;
    setLoading(true);
    setError(null);
    setStatus(undefined);
    setKind(undefined);
    try {
      // Refresh a stale signed ticket at the moment it is needed.
      //
      // V3.5's `embedUrl` is signed and must be OPENED within ~5 minutes (the
      // player then runs for hours). `loadBroadcastDetail` already refuses to
      // serve a cached detail whose ticket is dead, so the first read here is
      // fresh whenever the cache could not supply one — and one request when
      // the page opens, not two.
      const next = await loadBroadcastDetail(target);
      if (current !== token.current) return;
      setDetail(next);
      // A locked league has no playable links by plan, not because the provider
      // announced none — saying "without any feeds" there would be wrong.
      if (next.feeds.length === 0 && !next.locked) {
        setError('This match is listed without any feeds right now.');
      }
    } catch (err) {
      if (current !== token.current) return;
      setDetail(null);
      setError(
        err instanceof Error ? err.message : 'The feeds for this match could not be loaded.',
      );
      if (err instanceof SportSrcError) {
        setStatus(err.status);
        setKind(err.kind);
      } else {
        setKind('provider');
      }
    } finally {
      if (current === token.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Invalidate any in-flight lookup so a slow one cannot land on the next match.
    token.current += 1;
    if (!match) {
      setDetail(null);
      setError(null);
      setStatus(undefined);
      setKind(undefined);
      setLoading(false);
      return;
    }
    void load(match);
  }, [match, load]);

  const refetch = useCallback(() => {
    if (match) void load(match);
  }, [load, match]);

  return { detail, loading, error, status, kind, refetch };
}
