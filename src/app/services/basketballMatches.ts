// Browser-side client for the server-proxied basketball matches endpoint.
//
// Basketball pages call this instead of hitting ESPN's public scoreboard
// directly. The server (/api/matches/basketball) fetches the raw ESPN
// scoreboards; this client normalizes them into LiveMatch rows via the same
// `espnEventToLiveMatches` converter the direct ESPN client uses, so the
// rendered output is identical.

import type { LiveMatch } from '@/app/data/sportsData';
import {
  ESPN_MATCH_LEAGUES,
  espnEventToLiveMatches,
  type EspnMatchLeague,
} from '@/app/services/espnMatches';

export interface BasketballMatchesResult {
  matches: LiveMatch[];
  leaguesServed: number;
}

interface LeaguePayload {
  slug: string;
  label: string;
  events: unknown[];
  leagueName: string;
  leagueLogo?: string;
}

export interface BasketballMatchesPayload {
  success: boolean;
  leagues: LeaguePayload[];
  source: 'espn' | 'cached' | 'unavailable';
  fetchedAt?: string;
  error?: string;
}

const ENDPOINT = '/api/matches/basketball';

/** Basketball league metadata from the shared registry (slug + sport bucket). */
const BASKETBALL_LEAGUES: EspnMatchLeague[] = ESPN_MATCH_LEAGUES.filter(
  (l) => l.sport === 'basketball',
);

/**
 * Fetch basketball scoreboards via the server proxy and normalize them into
 * LiveMatch rows. Never throws — resolves `{ matches: [], leaguesServed: 0 }`
 * on failure so the caller's fallback chain (seed demo data) proceeds exactly
 * as it did with the direct ESPN call.
 */
export async function fetchBasketballMatchesViaServer(): Promise<BasketballMatchesResult> {
  try {
    const res = await fetch(ENDPOINT, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return { matches: [], leaguesServed: 0 };
    const payload: BasketballMatchesPayload = await res.json();
    if (!payload.success || !payload.leagues?.length) {
      return { matches: [], leaguesServed: 0 };
    }

    let leaguesServed = 0;
    const seen = new Set<string>();
    const matches: LiveMatch[] = [];

    for (const lp of payload.leagues) {
      const league = BASKETBALL_LEAGUES.find((l) => l.slug === lp.slug);
      if (!league) continue;
      const rows = lp.events.flatMap((ev) => {
        try {
          return espnEventToLiveMatches(ev, league, lp.leagueName, lp.leagueLogo);
        } catch {
          return [];
        }
      });
      if (rows.length > 0) leaguesServed += 1;
      for (const m of rows) {
        const dedupeKey = `${m.espnLeagueSlug}:${m.espnEventId ?? ''}#${m.id}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        matches.push(m);
      }
    }

    return { matches, leaguesServed };
  } catch {
    return { matches: [], leaguesServed: 0 };
  }
}
