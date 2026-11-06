// The bridge between ScoreHub's live feeds and the two sport centres.
//
// The pages at `/basketball-center` and `/nfl-center` shipped with their own
// demonstration rows. This hook replaces those rows with the app's real ones —
// the same ESPN-backed scoreboards `/nba-scores` and `/nfl-scores` render, the
// same conference tables, the same `/api/leaders` payload — and says which of
// the two a reader is looking at, so the footnote under the board can never
// call a real score a demonstration or the reverse.
//
// It deliberately reads the *services*, not ESPN: `useSportPageMatches`
// already owns the polling, the caching, the honest-empty rule and the
// demo fallback, and a second fetch path into the same upstream would be a
// second set of bugs.

import { useEffect, useMemo, useState } from 'react';

import { useSportPageMatches, type SportPageSource } from '@/app/hooks/useSportPageMatches';
import { fetchSportCenterDay, SportCenterDayPartialError } from '@/app/services/sportCenterDay';
import type { LiveMatch } from '@/app/data/sportsData';
import { useLeagueLeaders } from '@/app/hooks/useLeagueLeaders';
import { fetchLeagueGroups, type ConferenceGroup } from '@/app/services/espnStandings';
import type { EspnMatchLeague } from '@/app/services/espnMatches';
import type { EspnLeagueRef } from '@/app/services/espnLeagueMeta';
import {
  centreDataFrom,
  type CentreData,
  type CentreSource,
  type CentreSport,
} from '@/app/pages/sportCenterData';

/** NFL rows arrive under the short label or ESPN's full league name. */
const isNfl = (league: string) => {
  const label = (league || '').trim().toLowerCase();
  return label === 'nfl' || label.includes('national football league');
};

/**
 * The NFL's own board for the surrounding-days read. One league only: the
 * window costs a request per day, so it must not fan out.
 */
const NFL_SLATE_LEAGUES: EspnMatchLeague[] = [{ slug: 'football/nfl', sport: 'football', label: 'NFL' }];

const NFL_OPTIONS = {
  honestEmpty: true,
  slateWindow: { leagues: NFL_SLATE_LEAGUES, pastDays: 3, futureDays: 3 },
};

const BASKETBALL_OPTIONS = { honestEmpty: true };

/** The conference table each centre prints. */
const TABLE_REFS: Record<CentreSport, EspnLeagueRef> = {
  basketball: { sportPath: 'basketball', slug: 'nba', label: 'NBA' },
  nfl: { sportPath: 'football', slug: 'nfl', label: 'NFL' },
};

/** The leaders feed each centre prints, and how many cards it asks for. */
const LEADER_LEAGUES: Record<CentreSport, string> = { basketball: 'nba', nfl: 'nfl' };
const LEADER_LIMIT = 6;

export interface SportCenterFeed {
  /** Props for the page; `null` means "render the demonstration set". */
  props: CentreData | null;
  source: CentreSource;
  loading: boolean;
  warning?: string;
}

/**
 * Map the hook's own vocabulary onto the pages': `fallback-demo` is a page
 * showing demonstration rows, `no-events` is a healthy feed with an empty
 * board, and anything the feed answered is live.
 */
function centreSource(source: SportPageSource): CentreSource {
  if (source === 'loading') return 'loading';
  if (source === 'fallback-demo') return 'demo';
  if (source === 'no-events') return 'empty';
  return 'live';
}

export function useSportCenterData(sport: CentreSport, selectedDay?: string): SportCenterFeed {
  // Module-level predicates and options keep the hook's identity stable, so
  // the 60-second poll is not torn down and rebuilt on every render.
  const matches = useSportPageMatches(
    sport === 'nfl' ? 'football' : 'basketball',
    sport === 'nfl' ? isNfl : undefined,
    sport === 'nfl' ? NFL_OPTIONS : BASKETBALL_OPTIONS,
  );

  const [groups, setGroups] = useState<ConferenceGroup[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setGroups(null);
    fetchLeagueGroups(TABLE_REFS[sport])
      .then((next) => {
        if (!cancelled) setGroups(next ?? []);
      })
      .catch(() => {
        // A table that fails is a table the page leaves out; it is not a reason
        // to drop the board the scoreboard feed already returned.
        if (!cancelled) setGroups([]);
      });
    return () => {
      cancelled = true;
    };
  }, [sport]);

  const leaders = useLeagueLeaders(LEADER_LEAGUES[sport], LEADER_LIMIT);

  const now = new Date();
  const today = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  const dated = Boolean(selectedDay && selectedDay !== today);
  const dayQuestion = `${sport}:${selectedDay}`;
  const [dayResult, setDayResult] = useState<{ key: string; rows: LiveMatch[]; error?: boolean; warning?: string; updatedAt: number } | null>(null);
  useEffect(() => {
    if (!dated) return;
    let cancelled = false;
    const load = () => fetchSportCenterDay(sport, selectedDay!).then(rows => {
      if (!cancelled) setDayResult({ key: dayQuestion, rows, updatedAt: Date.now() });
    }).catch(error => {
      if (!cancelled) {
        const partial = error instanceof SportCenterDayPartialError;
        setDayResult({ key: dayQuestion, rows: partial ? error.rows : [], error: !partial || !error.rows.length,
          warning: partial ? `Incomplete schedule — unavailable feeds: ${error.failedLeagues.join(', ')}. Retry shortly; missing games may exist.` : undefined,
          updatedAt: Date.now() });
      }
    });
    load();
    const timer = setInterval(load, 60_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [dated, sport, selectedDay]);
  const currentDay = dayResult?.key === dayQuestion ? dayResult : null;
  const source: CentreSource = dated ? !currentDay ? 'loading' : currentDay.error ? 'error' : currentDay.rows.length ? 'live' : 'empty' : centreSource(matches.source);

  return useMemo(() => {
    // While the feed is in flight, and when it failed outright, the page keeps
    // its demonstration set — labelled as such under the board. Passing no
    // props is what selects that set.
    if (source === 'demo') {
      return { props: null, source, loading: false };
    }

    return {
      props: centreDataFrom(sport, dated ? currentDay?.rows ?? [] : matches.matches, {
        groups,
        leaders: leaders.data,
        updatedAt: dated ? currentDay?.updatedAt ?? null : matches.updatedAt,
      }),
      source,
      loading: source === 'loading',
      warning: dated ? currentDay?.warning : undefined,
    };
  }, [source, sport, matches.matches, matches.updatedAt, groups, leaders.data, dated, currentDay]);
}
