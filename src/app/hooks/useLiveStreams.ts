import { useCallback, useEffect, useRef, useState } from 'react';
import { mockMatches, type Match } from '@/app/data/mockData';
import { normalizeMatch, type ApiMatch } from '@/app/services/normalizers';
import {
  extractLiveStreamMatches,
  extractUpcomingStreamMatches,
  getLiveStreamMatches,
} from '@/app/services/streamApi';
import {
  probeStreamCoverage,
  type StreamCoverage,
} from '@/app/services/streamCoverage';
import {
  loadFallbackStreams,
  loadUpcomingFallbackStreams,
  type FallbackMatch,
  type UpcomingMatch,
} from '@/app/services/fallbackStreams';
import {
  readCachedStreamListing,
  writeCachedStreamListing,
} from '@/app/services/streamListingCache';

const demoStreamMatches = mockMatches.filter(
  (match) => match.status === 'live' && match.sport === 'football',
);

type StreamMatch = Match & { streamId?: string; streamUnavailable?: boolean };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function readText(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

/**
 * The id the stream provider's `/link/{id}` endpoint resolves.
 *
 * Its `/all-match` listing is a Sofascore-style event feed: every event
 * carries a numeric scoreboard `id` *and* an opaque `customId` (e.g.
 * "pxwrxlhyljyvryk") plus a `slug`. Only the opaque values are stream keys —
 * posting the numeric scoreboard id makes the provider answer
 * `{"url": ""}`, which surfaced as "Stream not live yet" on every card.
 * Prefer `customId`, then `slug`, then the numeric id.
 */
function readStreamId(rec: Record<string, unknown>): string | undefined {
  const opaque = readText(rec.customId, rec.customID, rec.streamId, rec.stream_id, rec.slug);
  if (opaque) return opaque;
  if (typeof rec.id === 'number' && Number.isFinite(rec.id)) return String(rec.id);
  return readText(rec.id);
}

/**
 * Elapsed minute for a Sofascore-style event. The feed sends period
 * timestamps rather than a played minute, so derive one from the period start
 * (45' for the second half) and fall back to an explicit clock when present.
 */
function deriveLiveMinute(rec: Record<string, unknown>): string | undefined {
  const time = asRecord(rec.time);

  const explicit = Number(time?.minute ?? time?.played ?? rec.minute);
  if (Number.isFinite(explicit) && explicit > 0) return `${Math.floor(explicit)}'`;

  const status = asRecord(rec.status);
  const description = readText(status?.description)?.toLowerCase() ?? '';
  const base = /2nd half|second half/.test(description)
    ? 45
    : /1st half|first half/.test(description)
      ? 0
      : null;
  const periodStart = Number(time?.currentPeriodStartTimestamp);
  if (base === null || !Number.isFinite(periodStart) || periodStart <= 0) return undefined;

  const elapsed = Math.floor((Date.now() / 1000 - periodStart) / 60);
  const minute = Math.min(90, base + Math.max(0, elapsed));
  return minute > 0 ? `${minute}'` : undefined;
}

/**
 * Normalize a raw event into the Match shape expected by stream cards.
 * Handles the flat provider shape (`home_name`/`away_name`/`score`/`id`),
 * the Sofascore-style event feed the stream provider actually serves
 * (`homeTeam.name`, `homeScore.current`, `customId`), and the scores-only
 * AllSports fallback (tagged `_streamUnavailable` server-side).
 */
function toStreamMatch(raw: unknown, index: number): StreamMatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;

  // Primary-provider shape: `home_name`, `away_name`, `score` ("1 - 0"),
  // opaque string `id`, optional `league`, `status`, `kickoff`.
  const isStreamProviderShape =
    typeof rec.home_name === 'string' || typeof rec.away_name === 'string';

  if (isStreamProviderShape) {
    const homeTeam = String(rec.home_name ?? rec.homeName ?? 'Home');
    const awayTeam = String(rec.away_name ?? rec.awayName ?? 'Away');
    const league = typeof rec.league === 'string' ? rec.league : 'Live Football';
    const statusRaw = String(rec.status ?? '').toLowerCase();
    const isLive = /live|inplay|in play|half.?time|1h|2h/.test(statusRaw) ||
      (!/not.start|scheduled|upcoming|ft|full.?time|finished/i.test(statusRaw) &&
        (rec.score != null));

    const scoreStr = typeof rec.score === 'string' ? rec.score : '';
    let homeScore = 0;
    let awayScore = 0;
    const parts = scoreStr.split(/[-–]/).map((p) => parseInt(p.trim(), 10));
    if (parts.length >= 2) {
      homeScore = Number.isFinite(parts[0]) ? parts[0] : 0;
      awayScore = Number.isFinite(parts[1]) ? parts[1] : 0;
    } else {
      const hs = typeof rec.home_score === 'number' ? rec.home_score : (rec.homeScore as number | undefined);
      const as = typeof rec.away_score === 'number' ? rec.away_score : (rec.awayScore as number | undefined);
      if (typeof hs === 'number') homeScore = hs;
      if (typeof as === 'number') awayScore = as;
    }

    const rawId = rec.id != null ? String(rec.id) : `stream-match-${index}`;
    const unavailable = Boolean(rec._streamUnavailable);

    return {
      id: rawId,
      streamId: unavailable ? undefined : rawId,
      sport: 'football',
      homeTeam,
      awayTeam,
      homeScore,
      awayScore,
      status: isLive ? 'live' : 'upcoming',
      time: isLive ? 'LIVE' : (rec.kickoff != null ? new Date(String(rec.kickoff)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'TBD'),
      league: league.trim(),
      streamUnavailable: unavailable,
    };
  }

  // Fallback shape: AllSports / generic ApiMatch — and the Sofascore-style
  // listing the stream provider actually returns. `normalizeMatch` already
  // understands `homeTeam`/`awayTeam` objects, `status` objects and nested
  // `homeScore.current` scores, so use it for the shared fields.
  const normalized = normalizeMatch(raw as ApiMatch);
  if (!normalized) return null;

  // The stream provider is a football provider. Keep non-football events out.
  if (normalized.sport !== 'soccer' && normalized.sport !== 'football') return null;
  if (normalized.status === 'final') return null;

  // Only a listing from the stream provider itself carries usable stream ids.
  // Scores-only fallbacks are tagged `_streamUnavailable` by the edge function.
  const streamId = rec._streamUnavailable ? undefined : readStreamId(rec);
  const derivedMinute = normalized.status === 'live' ? deriveLiveMinute(rec) : undefined;

  return {
    id: String(normalized.id || readText(rec.customId) || `stream-match-${index}`),
    streamId,
    streamUnavailable: Boolean(rec._streamUnavailable) || !streamId,
    sport: 'football',
    homeTeam: normalized.homeTeam,
    awayTeam: normalized.awayTeam,
    homeScore: normalized.homeScore,
    awayScore: normalized.awayScore,
    status: normalized.status === 'scheduled' ? 'upcoming' : 'live',
    time: normalized.status === 'halftime' ? 'HT' : (derivedMinute ?? normalized.time),
    minute: normalized.status === 'halftime' ? 'HT' : (derivedMinute ?? normalized.minute),
    kickoffAt: normalized.kickoffAt,
    league: normalized.league.trim(),
  };
}

interface StreamListingEnvelope {
  matches?: unknown;
  streamLinksAvailable?: boolean;
}

export function normalizeStreamMatches(payload: unknown): StreamMatch[] {
  const array = extractLiveStreamMatches(payload);
  const linksAvailable =
    payload && typeof payload === 'object'
      ? (payload as StreamListingEnvelope).streamLinksAvailable !== false
      : true;

  return array
    .map((raw, i) => toStreamMatch(raw, i))
    .filter((m): m is StreamMatch => m !== null)
    .map((m) => ({ ...m, streamUnavailable: m.streamUnavailable || !linksAvailable }));
}

/** Cap on upcoming cards. The server caps at 12; this guards cached lists. */
export const MAX_UPCOMING_CARDS = 12;

function kickoffMsOf(...values: unknown[]): number | undefined {
  for (const value of values) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) continue;
    // The providers send unix seconds; guard against milliseconds.
    return parsed > 1e12 ? parsed : parsed * 1000;
  }
  return undefined;
}

/**
 * Turn one `upcoming` row into a listing card.
 *
 * Deliberately builds a fresh object instead of reusing `toStreamMatch`: a
 * scheduled fixture has no stream yet, so `streamId`, `streamUrl`,
 * `streamServers` and `streamUnavailable` are all dropped. Nothing downstream
 * can then offer a Watch button for a match that has not kicked off.
 */
function toUpcomingMatch(raw: unknown, index: number): UpcomingMatch | null {
  const base = toStreamMatch(raw, index);
  if (!base) return null;

  const rec = asRecord(raw);
  const startsAt = kickoffMsOf(rec?.startTimestamp, rec?.start_time, rec?.kickoff);

  return {
    id: base.id,
    sport: 'football',
    homeTeam: base.homeTeam,
    awayTeam: base.awayTeam,
    homeScore: 0,
    awayScore: 0,
    status: 'upcoming',
    time:
      startsAt === undefined
        ? base.time || 'TBD'
        : new Date(startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    league: base.league,
    kickoffAt: startsAt === undefined ? base.kickoffAt : new Date(startsAt).toISOString(),
    startsAt,
  };
}

/**
 * Normalize the `upcoming` array of a listing payload, soonest kick-off first.
 *
 * Returns an empty list for payloads that predate the `upcoming` field; the
 * caller then asks the backup provider instead of silently showing nothing.
 */
export function normalizeUpcomingMatches(payload: unknown): UpcomingMatch[] {
  return extractUpcomingStreamMatches(payload)
    .map((raw, index) => toUpcomingMatch(raw, index))
    .filter((match): match is UpcomingMatch => match !== null)
    .sort(
      (a, b) => (a.startsAt ?? Number.MAX_SAFE_INTEGER) - (b.startsAt ?? Number.MAX_SAFE_INTEGER),
    )
    .slice(0, MAX_UPCOMING_CARDS);
}

export const COVERAGE_UNAVAILABLE_NOTE =
  'Live video is temporarily unavailable — our stream provider is not returning playable links right now. The scores below are live and still updating; the demo player previews the interface.';

/**
 * How often the listing refreshes while the page is visible. Live scores and
 * the elapsed clock are worthless if they freeze, and the old copy claimed the
 * listings refreshed automatically when nothing ever re-fetched them.
 */
export const STREAMS_REFRESH_INTERVAL_MS = 60_000;

/** Shown when the backup provider is serving the video instead. */
export const FALLBACK_ACTIVE_NOTE =
  'Our main stream provider is down, so these matches are playing from the backup source. Backup coverage is a smaller slice of the live fixtures — the rest keep live scores only.';

/**
 * Shown when the primary provider is up but could not open a link for some
 * matches, and the backup source can. The rest of the page is unaffected, so
 * this must not read like an outage.
 */
export const FALLBACK_PARTIAL_NOTE =
  'A few matches have no link from our main provider, so they are playing from the backup source. Everything else on this page is the main feed.';

/** How the backup provider came to be on screen. */
export type FallbackMode = 'none' | 'partial' | 'primary-down';

/**
 * Merge backup-provider cards into the primary listing.
 *
 * The two feeds describe the same fixtures with different ids, so the join is
 * on the team names (normalized: case/punctuation-insensitive). A fixture that
 * the backup source can actually play replaces its primary card — otherwise the
 * page would show a dead "Preview" card next to a working stream of the same
 * match. Primary-only fixtures are kept so the page still reports every live
 * score it knows about; they simply stay in preview mode.
 */
export function mergeFallbackMatches<T extends Match>(
  primary: T[],
  fallback: FallbackMatch[],
): Array<T | FallbackMatch> {
  if (fallback.length === 0) return primary;

  const taken = new Set<string>();
  for (const match of fallback) {
    taken.add(`${normalizeTeamName(match.homeTeam)}|${normalizeTeamName(match.awayTeam)}`);
  }

  const remaining = primary.filter(
    (match) => !taken.has(`${normalizeTeamName(match.homeTeam)}|${normalizeTeamName(match.awayTeam)}`),
  );

  // Playable cards lead; score-only cards follow.
  return [...fallback, ...remaining];
}

/**
 * Pair dead primary cards with backup cards for the *same* fixture.
 *
 * Used for per-match rescue: when the coverage probe proves the primary has no
 * link for a specific match, the backup source may still have one. Only
 * fixtures already on the page are considered — a rescue must never add a card
 * the page was not already showing, or the listing would quietly grow every
 * refresh.
 */
export function matchBackupToFixtures<T extends Match>(
  dead: T[],
  fallback: FallbackMatch[],
): Map<string, FallbackMatch> {
  const byFixture = new Map<string, FallbackMatch>();
  for (const match of fallback) {
    byFixture.set(
      `${normalizeTeamName(match.homeTeam)}|${normalizeTeamName(match.awayTeam)}`,
      match,
    );
  }

  const paired = new Map<string, FallbackMatch>();
  for (const match of dead) {
    const hit = byFixture.get(
      `${normalizeTeamName(match.homeTeam)}|${normalizeTeamName(match.awayTeam)}`,
    );
    if (hit) paired.set(match.id, hit);
  }
  return paired;
}

export function useLiveStreams() {
  // Paint the last good listing immediately, then revalidate. Reading this in
  // the state initialiser keeps the first render free of an empty flash.
  const [cached] = useState(() => readCachedStreamListing());

  const [matches, setMatches] = useState<StreamMatch[]>(
    () => (cached?.matches ?? []) as StreamMatch[],
  );
  /**
   * Fixtures that have not kicked off yet. Kept apart from `matches` so the
   * live grid can never render one as a playable card.
   */
  const [upcoming, setUpcoming] = useState<UpcomingMatch[]>(
    () => (cached?.upcoming ?? []) as UpcomingMatch[],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usingDemoData, setUsingDemoData] = useState(false);
  const [streamLinksAvailable, setStreamLinksAvailable] = useState(
    () => cached?.streamLinksAvailable ?? true,
  );
  const [coverage, setCoverage] = useState<StreamCoverage>('unknown');
  /** How the backup provider came to be on screen (see `FallbackMode`). */
  const [fallbackMode, setFallbackMode] = useState<FallbackMode>('none');
  /** When the data on screen was fetched — drives the "Updated …" label. */
  const [updatedAt, setUpdatedAt] = useState<number | null>(() => cached?.savedAt ?? null);

  // Latest fetch wins: a slow probe from an earlier load must not overwrite
  // the verdict of a newer one.
  const probeToken = useRef(0);
  /** One listing request at a time; a poll must not stack on a slow load. */
  const inFlight = useRef(false);
  /** When the last listing attempt started, so a tab return can decide. */
  const lastFetchAt = useRef(0);
  /** The cards currently on screen, readable from async callbacks. */
  const matchesRef = useRef<StreamMatch[]>(matches);
  /** Fallback mode as of now — callbacks must not read stale state. */
  const fallbackModeRef = useRef<FallbackMode>('none');
  /** Dead-fixture set already sent to the backup source, to protect quota. */
  const rescueKeyRef = useRef<string>('');
  /** The upcoming cards on screen, readable from async callbacks. */
  const upcomingRef = useRef<UpcomingMatch[]>(upcoming);
  /** Latest-known link availability, so a cache write never resurrects a stale flag. */
  const linksRef = useRef<boolean>(cached?.streamLinksAvailable ?? true);
  /** Latest upcoming fetch wins, exactly like the coverage probe token. */
  const upcomingToken = useRef(0);
  /**
   * The backup listing last applied during a full outage.
   *
   * A background refresh replaces the primary cards with fresh ones, and while
   * the provider is still down those carry no video. Keeping the backup cards
   * means a poll does not silently strip playable links off the page.
   */
  const lastFallbackRef = useRef<FallbackMatch[]>([]);

  const showMatches = useCallback((next: StreamMatch[]) => {
    matchesRef.current = next;
    setMatches(next);
  }, []);

  const setMode = useCallback((mode: FallbackMode) => {
    fallbackModeRef.current = mode;
    setFallbackMode(mode);
  }, []);

  const updateLinks = useCallback((value: boolean) => {
    linksRef.current = value;
    setStreamLinksAvailable(value);
  }, []);

  /**
   * Persist what is on screen, upcoming fixtures included.
   *
   * Reading the refs (never the state) means a caller can persist immediately
   * after `showMatches` and get the new cards, not the previous render's.
   */
  const persistCache = useCallback(() => {
    writeCachedStreamListing(
      matchesRef.current,
      linksRef.current,
      Date.now(),
      upcomingRef.current,
    );
  }, []);

  /**
   * Put the upcoming fixtures on screen.
   *
   * The primary listing supplies them when it can; otherwise (provider outage,
   * or a deployment that predates the `upcoming` field) the backup provider is
   * asked. A failure here is silent — the live page is unaffected and an empty
   * section is honest, while an error banner over fixtures nobody asked for is
   * not.
   */
  const refreshUpcoming = useCallback(
    async (fromPrimary: UpcomingMatch[]) => {
      const token = ++upcomingToken.current;

      let list = fromPrimary;
      if (list.length === 0) {
        try {
          list = await loadUpcomingFallbackStreams();
        } catch {
          list = [];
        }
      }

      if (token !== upcomingToken.current) return;

      // Nothing new and something already on screen: keep it. Cards that have
      // since kicked off are filtered at render time.
      if (list.length === 0 && upcomingRef.current.length > 0) return;

      upcomingRef.current = list;
      setUpcoming(list);
      if (list.length > 0) persistCache();
    },
    [persistCache],
  );

  /**
   * Try the backup provider and, if it has playable matches, put them on the
   * page. Returns true when the page is now backed by it.
   *
   * The primary cards handed in are already marked unavailable — anything the
   * backup source cannot play must not keep advertising Watch.
   */
  const applyFallback = useCallback(
    async (
      token: number,
      primary: StreamMatch[],
      mode: FallbackMode = 'primary-down',
    ): Promise<boolean> => {
      if (token !== probeToken.current) return false;

      let alt;
      try {
        alt = await loadFallbackStreams();
      } catch {
        return false; // Backup down too — the honest "video offline" state stands.
      }

      if (token !== probeToken.current || alt.length === 0) return false;

      const merged = mergeFallbackMatches(primary, alt) as StreamMatch[];
      lastFallbackRef.current = alt;
      showMatches(merged);
      setMode(mode);
      setCoverage('available');
      updateLinks(true);
      setError(null);
      setUpdatedAt(Date.now());
      persistCache();
      return true;
    },
    [persistCache, setMode, showMatches, updateLinks],
  );

  /**
   * Rescue individual cards the probe proved dead.
   *
   * The coverage probe can report "the provider is fine" while individual
   * matches have no link — a fixture outside the provider's package looks
   * exactly like that. Before this existed, only a *total* outage consulted the
   * backup source, so those cards stayed unplayable while a working link sat
   * behind the fallback endpoint.
   *
   * Only fixtures already on the page are rescued, and each distinct set is
   * tried once per session so the 50 req/min plan is not spent re-asking.
   */
  const rescueDeadMatches = useCallback(
    async (token: number, deadIds: string[]): Promise<void> => {
      if (deadIds.length === 0) return;

      const rescueKey = [...deadIds].sort().join(',');
      if (rescueKeyRef.current === rescueKey) return;
      rescueKeyRef.current = rescueKey;

      const dead = matchesRef.current.filter((match) => deadIds.includes(match.id));
      if (dead.length === 0) return;

      let alt;
      try {
        alt = await loadFallbackStreams();
      } catch {
        // Backup unreachable — the cards stay honestly marked dead, and the
        // attempt is forgotten so a later refresh can try again.
        rescueKeyRef.current = '';
        return;
      }
      if (token !== probeToken.current) return;

      const paired = matchBackupToFixtures(dead, alt);
      if (paired.size === 0) return;

      const rescued = matchesRef.current.map((match) => paired.get(match.id) ?? match);
      showMatches(rescued as StreamMatch[]);
      setMode('partial');
      updateLinks(true);
      persistCache();
    },
    [persistCache, showMatches, setMode, updateLinks],
  );

  const fetchStreams = useCallback(
    async ({ forceProbe = false, silent = false }: { forceProbe?: boolean; silent?: boolean } = {}) => {
      // A background refresh must never stack on a request already running,
      // and never blank the page while it works.
      if (silent && inFlight.current) return;
      inFlight.current = true;
      lastFetchAt.current = Date.now();

      if (!silent) {
        setLoading(true);
        setError(null);
        setMode('none');
        rescueKeyRef.current = '';
        lastFallbackRef.current = [];
      }

      try {
        const payload = await getLiveStreamMatches();
        const liveMatches = normalizeStreamMatches(payload);
        // Filter to live football only (matches that haven't kicked off yet also
        // come back from /all-match, but the "Watch Live" UX is misleading for
        // them — they don't have a stream URL until near kickoff).
        const liveOnly = liveMatches.filter((m) => m.status === 'live');
        const shown = liveOnly.length > 0 ? liveOnly : liveMatches;
        const linksAvailable =
          payload && typeof payload === 'object'
            ? (payload as StreamListingEnvelope).streamLinksAvailable !== false
            : true;

        // While the provider is down, keep the backup cards on the page and
        // let them carry the video; the fresh listing supplies scores for the
        // fixtures the backup source does not cover.
        const keepBackup =
          fallbackModeRef.current === 'primary-down' && lastFallbackRef.current.length > 0;
        const shownCards = keepBackup
          ? (mergeFallbackMatches(
              shown.map((match) => ({ ...match, streamUnavailable: true })),
              lastFallbackRef.current,
            ) as StreamMatch[])
          : shown;

        showMatches(shownCards);
        setUsingDemoData(false);
        updateLinks(linksAvailable);
        setCoverage('unknown');
        setUpdatedAt(Date.now());
        if (linksAvailable) persistCache();

        // Fixtures that have not kicked off live in their own array. When this
        // deployment does not send them (or the provider is down) the backup
        // source is asked; it never blocks the live grid.
        void refreshUpcoming(normalizeUpcomingMatches(payload));

        // A healthy listing is not proof of playable video. Probe the provider
        // itself before promising "Watch" on every card.
        if (linksAvailable) {
          const token = ++probeToken.current;
          probeStreamCoverage(shown, { force: forceProbe })
            .then((result) => {
              if (token !== probeToken.current) return;
              setCoverage(result.state);
              if (result.state === 'unavailable') {
                // Provider-wide outage: no primary card can play, so withdraw
                // the promise — then see if the backup source can honour it.
                updateLinks(false);

                // Already serving the backup? Leave those cards alone; only
                // re-mark the primary cards the outage applies to.
                if (fallbackModeRef.current !== 'primary-down') {
                  const deadCards = shown.map((match) => ({
                    ...match,
                    streamUnavailable: true,
                  }));
                  showMatches(deadCards);
                  void applyFallback(token, deadCards, 'primary-down');
                }
              } else if (result.state === 'available') {
                // The provider works again — stop advertising the backup even
                // if a previous cycle put it on the page.
                if (fallbackModeRef.current !== 'partial') setMode('none');

                // Individual probed matches that came back empty are genuinely
                // uncovered…
                const deadIds: string[] = [];
                for (const [id, playable] of result.probed) {
                  if (!playable) deadIds.push(id);
                }
                const marked = matchesRef.current.map((match) =>
                  result.probed.get(match.id) === false
                    ? { ...match, streamUnavailable: true }
                    : match,
                );
                if (deadIds.length > 0) showMatches(marked);

                // …so ask the backup source whether it can cover them.
                void rescueDeadMatches(token, deadIds);
              }
            })
            .catch(() => {
              // A probe must never sink a working page.
            });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Live stream listing is unavailable.';

        // The live listing failed, but the backup provider may still know what
        // is coming up — the Watch page should not go empty just because the
        // provider's live endpoint is down.
        void refreshUpcoming([]);

        // A background poll that fails must not replace a working page with
        // demo cards: keep the last good listing and only surface the error.
        if (silent) {
          setError(message);
          return;
        }

        const token = ++probeToken.current;

        // The listing itself failed. The backup provider keeps its own list,
        // so try it before giving up on real fixtures.
        const recovered = await applyFallback(token, [], 'primary-down');
        if (recovered) {
          setUsingDemoData(false);
          return;
        }

        // Still nothing live? Keep the last known listing rather than
        // replacing real scores with fabricated ones. The error explains that
        // the list is stale.
        if (matchesRef.current.length > 0) {
          setUsingDemoData(false);
          setError(`${message} Showing the last known listing.`);
          return;
        }

        // Tag demo matches so clicking Watch Live doesn't try to hit a stream
        // API with a synthetic slug.
        const demoTagged: StreamMatch[] = demoStreamMatches.map((m) => ({
          ...m,
          streamUnavailable: true,
        }));
        showMatches(demoTagged);
        setUsingDemoData(true);
        updateLinks(false);
        setCoverage('unknown');
        setError(`${message} Showing demo cards.`);
      } finally {
        inFlight.current = false;
        if (!silent) setLoading(false);
      }
    },
    [applyFallback, persistCache, refreshUpcoming, rescueDeadMatches, setMode, showMatches, updateLinks],
  );

  useEffect(() => {
    fetchStreams();
    // Invalidate any in-flight probe on unmount so it cannot set state on a
    // hook that no longer exists.
    return () => {
      probeToken.current += 1;
    };
  }, [fetchStreams]);

  /**
   * Keep the listing fresh while the page is open.
   *
   * Live scores and the elapsed clock are the point of the page, and the old
   * copy promised automatic refresh that did not exist. Polling pauses while
   * the tab is hidden (a background tab costs the provider quota for nothing)
   * and catches up on return only if the data has actually aged.
   */
  useEffect(() => {
    if (typeof document === 'undefined') return;

    let timer: ReturnType<typeof setInterval> | undefined;

    const stop = () => {
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    };

    const start = () => {
      stop();
      timer = setInterval(() => {
        if (document.visibilityState === 'visible') void fetchStreams({ silent: true });
      }, STREAMS_REFRESH_INTERVAL_MS);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        stop();
        return;
      }
      if (Date.now() - lastFetchAt.current >= STREAMS_REFRESH_INTERVAL_MS) {
        void fetchStreams({ silent: true });
      }
      start();
    };

    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [fetchStreams]);

  // Wrapped so React's click event is never mistaken for probe options.
  const refetch = useCallback(() => fetchStreams({ forceProbe: true }), [fetchStreams]);

  const coverageNote = usingDemoData
    ? null
    : fallbackMode === 'primary-down'
      ? FALLBACK_ACTIVE_NOTE
      : fallbackMode === 'partial'
        ? FALLBACK_PARTIAL_NOTE
        : coverage === 'unavailable'
          ? COVERAGE_UNAVAILABLE_NOTE
          : null;

  return {
    matches,
    /** Fixtures that have not kicked off yet — listing only, never playable. */
    upcoming,
    loading,
    error,
    usingDemoData,
    streamLinksAvailable,
    coverage,
    /** True when the backup provider is supplying any playable matches. */
    fallbackActive: fallbackMode !== 'none',
    /** `primary-down` for a full outage, `partial` for rescued fixtures. */
    fallbackMode,
    /** Honest explanation when video is degraded — never fabricated. */
    coverageNote,
    /** Epoch ms of the last successful listing, for the "Updated …" label. */
    updatedAt,
    refetch,
  };
}

/**
 * Normalize strings for fuzzy fixture matching.
 *
 * Lowercase, accent-free, punctuation-free: the two providers spell the same
 * club differently ("Làzio" vs "Lazio", "Saint-Étienne" vs "Saint Etienne"), and
 * a join that misses those pairs silently drops a playable card.
 */
export function normalizeTeamName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[·.'’\-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Try to find the streams-page Match that corresponds to a live-scores feed
 * fixture. Exposed so StreamsPage can auto-open a card navigated to via a
 * "Watch" link on a live-score card, even though the two feeds use different
 * providers (and therefore different ids).
 */
export function findMatchingStreamMatch(
  streamMatches: Match[],
  fixture: { homeTeam: string; awayTeam: string; league?: string } | null,
): Match | null {
  if (!fixture) return null;
  const home = normalizeTeamName(fixture.homeTeam);
  const away = normalizeTeamName(fixture.awayTeam);
  const league = fixture.league ? normalizeTeamName(fixture.league) : null;

  let best: Match | null = null;
  let bestScore = 0;

  for (const m of streamMatches) {
    const mHome = normalizeTeamName(m.homeTeam);
    const mAway = normalizeTeamName(m.awayTeam);
    const mLeague = normalizeTeamName(m.league);

    const homeHit =
      mHome === home ||
      mHome.includes(home) ||
      home.includes(mHome) ||
      mHome.startsWith(home.slice(0, 4)) ||
      home.startsWith(mHome.slice(0, 4));
    const awayHit =
      mAway === away ||
      mAway.includes(away) ||
      away.includes(mAway) ||
      mAway.startsWith(away.slice(0, 4)) ||
      away.startsWith(mAway.slice(0, 4));

    if (!homeHit || !awayHit) continue;

    let score = (homeHit ? 1 : 0) + (awayHit ? 1 : 0);
    if (league && (mLeague === league || mLeague.includes(league) || league.includes(mLeague))) {
      score += 1;
    }
    // Prefer live matches over upcoming ones for a Watch link.
    if (m.status === 'live') score += 2;
    else if (m.status === 'upcoming') score += 1;
    if (m.streamId && !m.streamUnavailable) score += 1;

    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }

  return bestScore >= 2 ? best : null;
}
