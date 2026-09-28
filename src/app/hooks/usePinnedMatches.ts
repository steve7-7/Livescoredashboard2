import { useState } from 'react';
import type { LiveMatch } from '@/app/data/sportsData';

export const MAX_PINNED_MATCHES = 4;

// Include the teams as well as provider identifiers to avoid attaching a pin
// to an unrelated event when a provider reuses an ID. Demo and real feeds
// never resolve each other's pins.
export function pinnedMatchKey(match: LiveMatch, source?: string) {
  return JSON.stringify([source === 'fallback-demo' ? 'demo' : 'real', match.sport,
    match.league, match.id, match.homeTeam, match.awayTeam]);
}

export interface MatchPin {
  key: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
}

/** Temporary page-session pins. Store identity only, never a stale score. */
export function usePinnedMatches() {
  const [pins, setPins] = useState<MatchPin[]>([]);
  const toggle = (match: LiveMatch, source?: string) => {
    const key = pinnedMatchKey(match, source);
    setPins((current) => current.some((pin) => pin.key === key)
      ? current.filter((pin) => pin.key !== key)
      : current.length >= MAX_PINNED_MATCHES ? current
        : [...current, { key, homeTeam: match.homeTeam, awayTeam: match.awayTeam, league: match.league }]);
  };
  return {
    pins,
    toggle,
    remove: (key: string) => setPins((current) => current.filter((pin) => pin.key !== key)),
    clear: () => setPins([]),
  };
}
