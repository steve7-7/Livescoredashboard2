// Resolve which leagues/tournaments the live-streamed matches belong to.
//
// Streams providers send free-form league labels; this hook pins each one to
// an ESPN competition (slug/ref, then official name, flag and crest from the
// core API) so the Watch page can group matches by verified competition
// instead of raw provider strings.
//
// All network work goes through the session-cached fetchLeagueMeta, and every
// failure mode is a soft fallback: unknown or blocked labels stay
// unidentified (never guessed), failed fetches keep meta null, and the UI
// falls back to the provider's own text.

import { useEffect, useMemo, useState } from 'react';
import {
  identifyStreamLeagues,
  resolveStreamLeagueMeta,
  type StreamLeagueIdentity,
} from '@/app/services/streamLeagueIdentity';

export interface StreamLeaguesState {
  /** Every distinct competition in the listing, identified or not. */
  leagues: StreamLeagueIdentity[];
  /** Leagues we could pin to an ESPN competition (name/crest/flag known). */
  identified: StreamLeagueIdentity[];
  /** Leagues ESPN doesn't carry (or the label didn't match anything). */
  unidentified: StreamLeagueIdentity[];
  /** True while ESPN metadata is being loaded for identified leagues. */
  loadingMeta: boolean;
}

export function useStreamLeagueIdentity(
  matches: Array<{ league?: string }>,
): StreamLeaguesState {
  // Immediate, synchronous identity pass — no network involved, so the UI
  // renders competition names/counts instantly; crests fill in afterwards.
  const base = useMemo(() => identifyStreamLeagues(matches), [matches]);
  const [hydrated, setHydrated] = useState<StreamLeagueIdentity[]>(base);

  useEffect(() => {
    let alive = true;
    setHydrated(base);
    resolveStreamLeagueMeta(base)
      .then((resolved) => {
        if (alive) setHydrated(resolved);
      })
      .catch(() => {
        /* resolveStreamLeagueMeta never throws; belt-and-braces */
      });
    return () => {
      alive = false;
    };
  }, [base]);

  return useMemo(
    () => ({
      leagues: hydrated,
      identified: hydrated.filter((l) => l.identified),
      unidentified: hydrated.filter((l) => !l.identified),
      // resolveStreamLeagueMeta always resolves with a fresh array, so the
      // window between setHydrated(base) and the hydration landing is the
      // only loading state. Fetches that fail resolve meta === null — that's
      // finished, not loading.
      loadingMeta: hydrated === base && base.some((l) => l.identified),
    }),
    [base, hydrated],
  );
}
