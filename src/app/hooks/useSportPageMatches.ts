import { useEffect, useMemo, useState } from 'react';
import {
  liveMatches as seedLive,
  upcomingMatches as seedUpcoming,
  type LiveMatch,
  type Sport,
  type UpcomingMatch,
} from '@/app/data/sportsData';
import { fetchEspnMatches, fetchEspnSlateWindow, type EspnMatchLeague } from '@/app/services/espnMatches';
import { fetchBasketballMatchesViaServer } from '@/app/services/basketballMatches';
import { fetchStreamListingMatches, mergeStreamListingMatches } from '@/app/services/streamMatches';

/** League predicate for competition-scoped pages (e.g. the NFL page). */
export type LeagueTest = (league: string) => boolean;

export type SportPageSource = 'espn-live' | 'fallback-demo' | 'loading' | 'no-events';

/** Normalized "home|away" key for joining/deduping matches across feeds. */
export function matchJoinKey(homeTeam: string, awayTeam: string): string {
  const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${norm(homeTeam)}|${norm(awayTeam)}`;
}

/**
 * Adapt an upcoming fixture to the live-match shape so the sport browser can
 * render one unified list. Converted fixtures keep their display date
 * (`scheduleDate`) because fixtures carry no kickoff instant, and take a
 * negative id that can never collide with a live-feed or seed id.
 */
export function upcomingToLiveMatch(fixture: UpcomingMatch): LiveMatch {
  return {
    id: -Math.abs(fixture.id),
    sport: fixture.sport,
    league: fixture.league,
    homeTeam: fixture.homeTeam,
    awayTeam: fixture.awayTeam,
    homeScore: 0,
    awayScore: 0,
    time: fixture.time,
    status: 'scheduled',
    homeColor: fixture.homeColor ?? '#64748B',
    awayColor: fixture.awayColor ?? '#64748B',
    homeAbbr: fixture.homeAbbr,
    awayAbbr: fixture.awayAbbr,
    homeLogo: fixture.homeLogo,
    awayLogo: fixture.awayLogo,
    leagueLogo: fixture.leagueLogo,
    countryLogo: fixture.countryLogo,
    odds: fixture.odds,
    scheduleDate: fixture.date,
    espnEventId: fixture.espnEventId,
    espnLeagueSlug: fixture.espnLeagueSlug,
  };
}

/**
 * Append fixtures that are not already in the base list — matched by ESPN
 * event id when both sides carry one, otherwise by normalized team pair.
 */
export function mergeFixtures(base: LiveMatch[], fixtures: UpcomingMatch[]): LiveMatch[] {
  const teamKeys = new Set(base.map((m) => matchJoinKey(m.homeTeam, m.awayTeam)));
  const espnKeys = new Set(
    base
      .filter((m) => m.espnLeagueSlug && m.espnEventId != null)
      .map((m) => `${m.espnLeagueSlug}:${m.espnEventId}`),
  );
  const out = [...base];
  for (const fixture of fixtures) {
    const teamKey = matchJoinKey(fixture.homeTeam, fixture.awayTeam);
    const espnKey =
      fixture.espnLeagueSlug && fixture.espnEventId != null
        ? `${fixture.espnLeagueSlug}:${fixture.espnEventId}`
        : '';
    if (teamKeys.has(teamKey)) continue;
    if (espnKey && espnKeys.has(espnKey)) continue;
    teamKeys.add(teamKey);
    if (espnKey) espnKeys.add(espnKey);
    out.push(upcomingToLiveMatch(fixture));
  }
  return out;
}

export interface SportPageMatches {
  /** Live feed filtered to the sport, or the seed fallback when it has none. */
  matches: LiveMatch[];
  source: SportPageSource;
  loading: boolean;
  /**
   * Epoch ms of the last feed response (success or failure); null until the
   * first one resolves. Competition pages show it as “Updated …” so a visitor
   * never has to guess how fresh the list is.
   */
  updatedAt: number | null;
}

export interface SportPageMatchesOptions {
  /**
   * Primary search landing surfaces (the basketball page) must not dress an
   * empty board up as scores. With this on, a healthy feed that simply has no
   * fixtures for the sport renders an honest “no games right now” state instead
   * of the seeded demo slate. A feed that failed outright still falls back to
   * the clearly labelled demo list.
   */
  honestEmpty?: boolean;
  /**
   * Read the days around today as well, for competition pages that have to
   * show live, finished *and* upcoming games at any hour.
   *
   * The board itself answers with the current slate. That is empty of finals
   * on a Tuesday and empty of everything in the off-season, which left the NFL
   * page with nothing to render but its own empty-state copy. These reads add
   * the last few days (finals) and the next few (fixtures); they are cached for
   * ten minutes inside `fetchEspnSlateWindow`, so the 60 s poll costs one
   * board read, not one per day.
   */
  slateWindow?: {
    /** The page's own leagues — never the whole app's list. */
    leagues: EspnMatchLeague[];
    pastDays?: number;
    futureDays?: number;
  };
}

interface FeedState {
  matches: LiveMatch[];
  /** Boards that answered with rows — 0 means the feed gave us nothing at all. */
  leaguesServed: number;
  /** Set when the ESPN call itself failed (as opposed to answering empty). */
  espnFailed: boolean;
  updatedAt: number;
}

/**
 * One sport's full match list for the sport pages (`/sport/:sport` and the
 * `/nba-scores`-style landing pages).
 *
 * Show a loading state until ESPN's scoreboards resolve (refreshed every 60s).
 * When the feed has nothing for this sport — an off-season league or an outage —
 * show only seed matches for this sport with an explicit demo label; fixtures
 * are merged in for the schedule tabs. Seed fixtures are never mixed into a
 * live list: fabricated rows must not sit next to real scores.
 *
 * With `honestEmpty` (basketball landing page) a *healthy* feed that has no
 * fixtures for the sport reports `source: 'no-events'` — an empty board is a
 * real answer and gets an honest empty state rather than seeded scores.
 */
export function useSportPageMatches(
  sport: Exclude<Sport, 'all'>,
  leagueTest?: LeagueTest,
  options: SportPageMatchesOptions = {},
): SportPageMatches {
  const { honestEmpty = false, slateWindow } = options;
  const [feed, setFeed] = useState<FeedState | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      let espn: { matches: LiveMatch[]; leaguesServed: number };
      let espnFailed = false;
      try {
        if (sport === 'basketball') {
          // Basketball pages fetch ESPN scoreboards through the server proxy
          // (/api/matches/basketball) instead of calling ESPN from the browser.
          // The server handler reuses the same normalization logic and
          // returns already-parsed LiveMatch rows.
          const result = await fetchBasketballMatchesViaServer();
          espn = { matches: result.matches, leaguesServed: result.leaguesServed };
          espnFailed = result.matches.length === 0 && result.leaguesServed === 0;
        } else {
          // Wider scheduled window than the homepage board: these pages are the
          // match browser, and sparse sports (F1 race weekends, UFC cards, NHL
          // slates) must show their real next events instead of falling through
          // to demo seeds the moment nothing is live *right now*.
          espn = await fetchEspnMatches({ scheduledHorizonDays: 30 });
          if (slateWindow) {
            // Surrounding days, merged by identity. A row that the current
            // slate already carries (Sunday's game on a Saturday board) keeps
            // the board's copy — the fresher of the two.
            //
            // Caught separately: the window is a supplement, so a day that
            // fails must not throw away the board that succeeded — doing that
            // would drop the whole page onto the demo fallback.
            try {
              const windowRows = (await fetchEspnSlateWindow(slateWindow)).matches;
              const seen = new Set(
                espn.matches.map((m) => `${m.espnEventId ?? ''}#${m.id}`),
              );
              const extra = windowRows.filter((m) => !seen.has(`${m.espnEventId ?? ''}#${m.id}`));
              if (extra.length > 0) {
                espn = { ...espn, matches: [...espn.matches, ...extra] };
              }
            } catch {
              // Keep the current slate.
            }
          }
        }
      } catch {
        if (!cancelled) {
          setFeed({ matches: [], leaguesServed: 0, espnFailed: true, updatedAt: Date.now() });
        }
        return;
      }
      if (cancelled) return;

      // Union the shared, TTL-cached stream listing — it carries the
      // lower-division leagues ESPN's scoreboard does not. The stream *page*
      // keeps its own endpoint; this only supplements the browser. A listing
      // failure must not discard ESPN's rows, so it is caught separately.
      let matches = espn.matches;
      try {
        const listing = await fetchStreamListingMatches();
        if (cancelled) return;
        matches = mergeStreamListingMatches(espn.matches, listing);
      } catch {
        // Keep the ESPN rows — the listing is a supplement, not a dependency.
      }
      if (cancelled) return;
      setFeed({
        matches,
        leaguesServed: espn.leaguesServed,
        espnFailed,
        updatedAt: Date.now(),
      });
    };
    load();
    const timer = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return useMemo(() => {
    const inScope = (m: { sport: Sport; league: string }) =>
      m.sport === sport && (leagueTest ? leagueTest(m.league) : true);

    // Do not show fabricated matches as live while the feed is still loading.
    // The seed is only displayed after a failed/empty response, with a demo badge.
    if (feed === null) {
      return { matches: [], source: 'loading' as SportPageSource, loading: true, updatedAt: null };
    }

    const live = feed.matches.filter(inScope);
    if (live.length > 0) {
      return {
        matches: live,
        source: 'espn-live' as SportPageSource,
        loading: false,
        updatedAt: feed.updatedAt,
      };
    }

    // The feed answered, other boards carried rows, and this sport's boards are
    // simply empty (between slates, off-season). Say so — do not seed scores.
    if (honestEmpty && !feed.espnFailed && feed.leaguesServed > 0) {
      return {
        matches: [],
        source: 'no-events' as SportPageSource,
        loading: false,
        updatedAt: feed.updatedAt,
      };
    }

    // Nothing usable from the feed: fall back to this sport's seed matches plus
    // its seed fixtures, clearly labelled as demo data.
    return {
      matches: mergeFixtures(seedLive.filter(inScope), seedUpcoming.filter(inScope)),
      source: 'fallback-demo' as SportPageSource,
      loading: false,
      updatedAt: feed.updatedAt,
    };
  }, [feed, sport, leagueTest, honestEmpty]);
}
