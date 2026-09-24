import { useCallback, useEffect, useRef, useState } from 'react';
import { LiveMatch } from '@/app/data/sportsData';
import { fetchEspnMatches } from '@/app/services/espnMatches';

export interface BoardDayState {
  matches: LiveMatch[];
  loading: boolean;
  /** Called to re-pull the current day (bypasses the fetch cache). */
  refresh: () => void;
}

/**
 * Single-day scoreboard for the dashboard's day navigator. `dateKey` is a
 * YYYYMMDD day as ESPN's `dates=` param expects; null means "live today" and
 * the hook stays idle with an empty result.
 *
 * Unlike the main feed this is deliberately raw: no demo fallback, no sport
 * filtering, no horizon trims — an empty day renders as an honest "0
 * matches found" instead of seed data pretending to be a fixture list.
 */
export function useBoardDay(dateKey: string | null): BoardDayState {
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const requestRef = useRef(0);

  const load = useCallback(
    (force: boolean) => {
      if (!dateKey) {
        setMatches([]);
        setLoading(false);
        return;
      }
      const request = ++requestRef.current;
      setLoading(true);
      void fetchEspnMatches({ dates: dateKey, force }).then((res) => {
        if (request !== requestRef.current) return; // superseded by a later day pick
        setLoading(false);
        setMatches(res.matches);
      });
    },
    [dateKey]
  );

  useEffect(() => {
    load(false);
    return () => {
      // Invalidate any in-flight resolution so a late answer can't paint the
      // day the user already navigated away from.
      requestRef.current += 1;
    };
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);

  return { matches, loading, refresh };
}
