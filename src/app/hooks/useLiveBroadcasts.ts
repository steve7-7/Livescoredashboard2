// Live broadcasts for the home page strip.
//
// The strip needs the same thing /broadcasts and the NBA ticker need — what is
// in play, from the provider's catalogue — but nothing else about them, so it
// reads the listing directly rather than going through `useBroadcastListing`
// (which also carries a matchday window, a category list and a status toggle
// the home page has no room for).
//
// Two rules, both learned from the tickers already in the app:
//
//   • One failing category must not blank the strip. Six requests go out; the
//     ones that answer are drawn, the ones that do not are dropped.
//   • A refresh that fails outright keeps what is already on screen, but a
//     refresh that succeeds with nothing live must clear it — otherwise the
//     last game of the night wears a live badge until the tab is closed.

import { useEffect, useRef, useState } from 'react';
import { loadBroadcastListing, type SportSrcMatch } from '@/app/services/sportSrcStreams';
import { LIVE_TICKER_SPORTS, mergeLiveBroadcasts } from '@/app/services/liveTicker';

/**
 * How often the strip re-reads the catalogue.
 *
 * Five minutes, for two reasons that agree with each other:
 *
 *   • The provider's own response is cached for 300 s and the proxy in front of
 *     football caches for the same window, so asking sooner spends the daily
 *     allowance to receive the same bytes. Football alone at one minute would
 *     be 1,440 proxy calls a day against a free tier of 1,000.
 *   • The listing carries *status*, not a running clock, so an extra minute of
 *     polling would change nothing on screen.
 *
 * It is also the interval /broadcasts itself refreshes at, so the strip and the
 * page it links to can never disagree about what is on.
 */
export const LIVE_TICKER_REFRESH_MS = 5 * 60_000;

export interface LiveBroadcastState {
  matches: SportSrcMatch[];
  /** True until the first read settles — not on every refresh. */
  loading: boolean;
  /** Why the last read failed, when it did. */
  error: string | null;
  updatedAt: number | null;
}

/**
 * The live broadcast strip's data.
 *
 * `sports` and `intervalMs` are injectable so tests do not need six stubbed
 * categories and a one-minute clock.
 */
export function useLiveBroadcasts(
  sports: readonly string[] = LIVE_TICKER_SPORTS,
  intervalMs: number = LIVE_TICKER_REFRESH_MS,
): LiveBroadcastState {
  const [matches, setMatches] = useState<SportSrcMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  // The sports array is a module constant in practice, but reading it through a
  // ref keeps a caller passing a fresh literal from re-running the fetch loop.
  const sportsRef = useRef(sports);
  sportsRef.current = sports;

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      const settled = await Promise.allSettled(
        sportsRef.current.map((sport) =>
          loadBroadcastListing(sport, 'inprogress', { maxAgeMs: intervalMs }),
        ),
      );

      if (cancelled) return;

      const next = mergeLiveBroadcasts(
        settled.map((entry) => (entry.status === 'fulfilled' ? entry.value.matches : [])),
      );
      const failed = settled.filter((entry) => entry.status === 'rejected').length;

      // Every category failed: keep the last good strip rather than blanking a
      // band that was working a minute ago.
      if (failed === settled.length) {
        const reason = settled.find((entry) => entry.status === 'rejected') as
          | PromiseRejectedResult
          | undefined;
        setError(
          reason?.reason instanceof Error
            ? reason.reason.message
            : 'The live broadcast listing could not be loaded.',
        );
        setLoading(false);
        return;
      }

      setMatches(next);
      setError(null);
      setUpdatedAt(Date.now());
      setLoading(false);
    };

    void load();
    const timer = setInterval(() => {
      // A background tab has nobody reading a marquee; do not spend the
      // provider's daily allowance on it.
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') void load();
    }, intervalMs);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [intervalMs]);

  return { matches, loading, error, updatedAt };
}

export default useLiveBroadcasts;
