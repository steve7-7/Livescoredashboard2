import { useState, useEffect, useCallback, useRef } from 'react';
import { LiveMatch, liveMatches as fallbackMatches } from '@/app/data/sportsData';
import { getAllSportsLiveMatches } from '@/app/services/allSportsApi';
import { normalizeMatch, extractMatchArray, ApiMatch } from '@/app/services/normalizers';
import { getLiveStreamMatches } from '@/app/services/streamApi';
import {
  fetchStreamListingMatches,
  mergeStreamListingMatches,
  streamPayloadToLiveMatches,
} from '@/app/services/streamMatches';
import { fetchSportMatches } from '@/app/services/sportMatches';
import { fetchEspnMatches, ESPN_MATCH_LEAGUES, type EspnMatchLeague } from '@/app/services/espnMatches';
import { useSportFilter } from '@/app/hooks/useSportFilter';

const POLL_INTERVAL = 30000; // Poll every 30 seconds
const CACHE_KEY = 'scorehub_matches_cache';
const CACHE_DURATION = 5 * 60 * 1000; // Cache for 5 minutes
const FETCH_TIMEOUT_MS = 10_000; // Hard cap per upstream request
/**
 * How long the board waits on the ESPN fan-out before falling through to the
 * next source. The fan-out itself is self-capped per league (10s each); this
 * only abandons the wait — the run finishes and warms the shared cache.
 */
const ESPN_FANOUT_WAIT_MS = 15_000;
const LIVE_SPORTS_API_ENABLED = import.meta.env.VITE_ENABLE_LIVE_SPORTS_API === 'true';

/**
 * Hard cap for one upstream request. Without it a single blackholed
 * connection hangs `fetchLiveScores` forever: the board stays stuck on
 * "Fetching live data..." and every 30-second tick piles another request on.
 */
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms);
    }),
  ]);
}

/**
 * A lightweight identity of a board's rows for change detection across
 * background refreshes: per row it covers exactly what the board renders
 * (ids, scores, status, displayed clock), in order. Two lists with equal
 * signatures render identically, so a refresh that changed nothing can skip
 * the state swap — and the whole-homepage re-render that comes with it.
 */
export function boardSignature(
  rows: Array<Pick<LiveMatch, 'id' | 'homeScore' | 'awayScore' | 'status' | 'time'>>,
): string {
  return rows.map((r) => `${r.id}|${r.homeScore}|${r.awayScore}|${r.status}|${r.time}`).join(',');
}

// Get cached matches if available and not expired
function getCachedMatches(): LiveMatch[] | null {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (!cached) return null;

    const { data, timestamp } = JSON.parse(cached);
    if (Date.now() - timestamp > CACHE_DURATION) {
      localStorage.removeItem(CACHE_KEY);
      return null;
    }

    return data;
  } catch {
    return null;
  }
}

// Save matches to cache
function setCacheMatches(matches: LiveMatch[]) {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ data: matches, timestamp: Date.now() })
    );
  } catch {
    // Cache write failed, continue anyway
  }
}

export function useScoreSimulator() {
  // Do not flash invented live scores before the first real fetch finishes.
  // Demo rows are only applied (and labelled) after every usable source fails.
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [source, setSource] = useState<string>('loading');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Successful feed loads, including unchanged rows. Never bumped for cache/demo.
  const [lastChecked, setLastChecked] = useState<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  /** One poll at a time: a slow cycle must not stack a second request on top. */
  const inFlightRef = useRef(false);
  const unavailableUntilRef = useRef(0);
  /** Why the stream listing was unusable last time, for the demo-data notice. */
  const streamFailureRef = useRef<string | null>(null);
  /** The board currently holds real (non-demo) rows. */
  const realBoardRef = useRef(false);
  /** Signature of the rows currently on screen (see `boardSignature`). */
  const lastSignatureRef = useRef<string | null>(null);
  const { sport: activeSport } = useSportFilter();

  /**
   * The single state-swap point for the board. A background refresh that
   * resolves to rows that render identically to what is already on screen is
   * dropped: no row-state update, no "Last refresh" bump,
   * no localStorage write. This is what keeps the 30s poll invisible when
   * nothing has actually changed.
   */
  const applyRows = useCallback((rows: LiveMatch[], source: string) => {
    if (source !== 'cache' && source !== 'fallback-demo') setLastChecked(Date.now());
    // Provenance can change even when the scorelines have not.
    setSource(source);
    realBoardRef.current = source !== 'fallback-demo';
    const signature = boardSignature(rows);
    if (signature === lastSignatureRef.current) return;
    lastSignatureRef.current = signature;
    setMatches(rows);
    setCacheMatches(rows);
  }, []);

  /**
   * Try the live stream listing — a different RapidAPI product with its own key
   * and its own quota, carrying real scores and clocks.
   *
   * This is the ONLY gate before demo data, and it has to be reachable from
   * every path that would otherwise show demo data. It previously ran only in
   * the `catch`, so the commonest failure of all — the primary answering
   * *successfully* with an empty list, or with rows that map to nothing — went
   * straight to seeded demo data without ever asking the stream listing.
   *
   * Returns true when real matches were applied.
   */
  const applyStreamFallback = useCallback(async (): Promise<boolean> => {
    try {
      const streamMatches = streamPayloadToLiveMatches(
        await withTimeout(getLiveStreamMatches(), FETCH_TIMEOUT_MS, 'Live stream listing'),
      );
      if (streamMatches.length > 0) {
        applyRows(streamMatches, 'live-streams');
        setError(null);
        streamFailureRef.current = null;
        return true;
      }
      streamFailureRef.current = 'it returned no matches';
    } catch (streamError) {
      streamFailureRef.current =
        streamError instanceof Error ? streamError.message : String(streamError);
      console.warn('Live stream fallback unavailable:', streamError);
    }
    return false;
  }, [applyRows]);

  /**
   * Fetch-only ESPN pull. Background refreshes merge the (TTL-cached) stream
   * listing with the result BEFORE applying, so the board updates in one
   * atomic swap instead of ESPN rows flashing in and listing rows out.
   */
  const fetchEspnLiveRows = useCallback(async (leagues?: EspnMatchLeague[]): Promise<LiveMatch[] | null> => {
    try {
      const espn = await fetchEspnMatches({
        ...(leagues ? { leagues } : {}),
        // Wait budget only (see ESPN_FANOUT_WAIT_MS): the run self-caps per
        // league and always finishes, warming the shared cache.
        signal: AbortSignal.timeout(ESPN_FANOUT_WAIT_MS),
      });
      return espn.matches.length > 0 ? espn.matches : null;
    } catch (err) {
      console.warn('ESPN matches unavailable:', err);
      return null;
    }
  }, []);

  /**
   * Try ESPN's public scoreboards — keyless and quota-free, covering the full
   * `ESPN_MATCH_LEAGUES` slate. This is the primary live source: every match
   * it returns carries its ESPN event id, so the MatchCentre can pull
   * commentary/boxscore stats directly. Resolves to the applied matches (the
   * stream listing is unioned onto them afterwards) or null when nothing was
   * applied.
   */
  const applyEspnLive = useCallback(async (leagues?: EspnMatchLeague[]): Promise<LiveMatch[] | null> => {
    const rows = await fetchEspnLiveRows(leagues);
    if (rows) {
      applyRows(rows, 'espn-live');
      setError(null);
    }
    return rows;
  }, [applyRows, fetchEspnLiveRows]);

  /**
   * Union the live stream listing onto an already-applied real list.
   *
   * The listing carries the lower-division leagues ESPN's public scoreboard
   * does not (Swedish/Finnish/Norwegian regional divisions, Gulf and Baltic
   * leagues, …), so its rows complete the board. The stream *page* itself is
   * untouched — this only supplements the scores feeds. Quota-safe: the
   * listing fetch is shared and TTL-cached, and a failed listing must never
   * disturb the applied list, so the call is fire-and-forget.
   */
  const applyStreamListingSupplement = useCallback((base: LiveMatch[], baseSource: string) => {
    fetchStreamListingMatches()
      .then((listing) => {
        const merged = mergeStreamListingMatches(base, listing);
        if (merged.length > base.length) {
          // The merged rows are the same source wearing more leagues — keep
          // the base's badge (a listing supplement to 'api-live' is still
          // 'api-live').
          applyRows(merged, baseSource);
        }
      })
      .catch(() => {
        // fetchStreamListingMatches never throws; belt and braces for a
        // merge error — the applied list stays as-is either way.
      });
  }, [applyRows]);

  /**
   * Seeded demo data — the last resort. Carries the reason it was reached, so
   * the page can say *why* it is showing demo matches instead of leaving the
   * user to guess.
   */
  const applyDemoMatches = useCallback((reason?: string | null) => {
    realBoardRef.current = false;
    // Seeded demo rows never go to localStorage; the signature keeps repeated
    // demo applies (e.g. every backoff cycle) from re-rendering the page.
    lastSignatureRef.current = boardSignature(fallbackMatches);
    setMatches(fallbackMatches);
    setSource('fallback-demo');

    // Name *both* upstreams. Telling the user only that the primary failed
    // hides the actionable half: whether the stream listing was even reachable
    // (an unset RAPIDAPI_ALLSPORTS_KEY looks identical to an outage otherwise).
    const parts = [
      reason,
      streamFailureRef.current ? `stream listing: ${streamFailureRef.current}` : null,
    ].filter(Boolean);

    setError(parts.length > 0 ? `No live source available — ${parts.join('; ')}` : null);
  }, []);

  const runFetchLiveScores = useCallback(async (background: boolean) => {
    // Sport-specific feeds. Currently wired for NBA (2026 season pinned
    // server-side). Other non-football sports fall through to demo data until
    // their own endpoints are wired up.
    const sportKey = String(activeSport || 'all').toLowerCase();
    const isBasketball = sportKey === 'nba' || sportKey === 'basketball';

    if (isBasketball) {
      try {
        // A board that already has rows must not blink to skeletons on every
        // poll — only the very first load does.
        if (!realBoardRef.current) setLoading(true);
        // ESPN's NBA scoreboard first (one request, no quota); the pinned
        // Highlightly season feed below is the backup.
        const hoopsLeagues = ESPN_MATCH_LEAGUES.filter((l) => l.sport === 'basketball');
        if (await applyEspnLive(hoopsLeagues)) {
          setLoading(false);
          return;
        }
        const res = await withTimeout(fetchSportMatches({ sport: 'nba', limit: 100 }), FETCH_TIMEOUT_MS, 'NBA highlights feed');
        if (res.success && res.matches.length > 0) {
          applyRows(res.matches, 'sport-highlights-nba');
          setError(null);
          setLoading(false);
          return;
        }
        // No real matches yet — show basketball fallback (from seeded data)
        const demoRows = fallbackMatches.filter((m) => m.sport === 'basketball');
        const demo = demoRows.length > 0 ? demoRows : fallbackMatches;
        realBoardRef.current = false;
        lastSignatureRef.current = boardSignature(demo);
        setMatches(demo);
        setSource('fallback-demo');
        setError(res.error ? `NBA feed unavailable — ${res.error}` : null);
      } catch (e) {
        const demo = fallbackMatches.filter((m) => m.sport === 'basketball');
        realBoardRef.current = false;
        lastSignatureRef.current = boardSignature(demo);
        setMatches(demo);
        setSource('fallback-demo');
        setError(e instanceof Error ? e.message : 'NBA feed unavailable');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!LIVE_SPORTS_API_ENABLED) {
      // `VITE_ENABLE_LIVE_SPORTS_API=false` is an explicit operator kill switch
      // for live fetching, so the stream listing is deliberately NOT consulted
      // here — that would spend the stream provider's quota against the
      // operator's wishes. Demo data is still reached silently in that case, so
      // it is labelled as configured-off rather than as an outage. Polls just
      // keep the current board — re-running it would only flash the cache or
      // demo over whatever is already showing.
      if (background) return;
      const cached = getCachedMatches();
      if (cached && cached.length > 0) {
        applyRows(cached, 'cache');
        setLoading(false);
        return;
      }
      applyDemoMatches('the live score provider is disabled by configuration');
      setLoading(false);
      return;
    }

    if (Date.now() < unavailableUntilRef.current) {
      // The backoff only gates the quota-limited primary — ESPN is free, so
      // it is still worth one attempt (its own TTL cache absorbs the polls).
      const backoffRows = await fetchEspnLiveRows();
      if (backoffRows) {
        const rows = background
          ? mergeStreamListingMatches(backoffRows, await fetchStreamListingMatches())
          : backoffRows;
        applyRows(rows, 'espn-live');
        setError(null);
        setLoading(false);
        if (!background) applyStreamListingSupplement(backoffRows, 'espn-live');
        return;
      }
      // A failed background refresh must not disturb a board that already
      // holds real rows.
      if (background && realBoardRef.current) {
        setError('Live refresh is backing off — showing the last loaded feed.');
        setLoading(false);
        return;
      }
      if (!background) {
        const cached = getCachedMatches();
        if (cached && cached.length > 0) {
          applyRows(cached, 'cache');
          setLoading(false);
          return;
        }
      }
      // The primary is in its backoff window and there is nothing cached to
      // serve, so this is a demo-data moment: ask the stream listing first.
      if (await applyStreamFallback()) {
        setLoading(false);
        return;
      }
      applyDemoMatches();
      setLoading(false);
      return;
    }

    try {
      // Serve cached data immediately, then refresh — first load only. On a
      // background poll the board already has rows; flashing them out for
      // the localStorage copy (and back) is the 30s jank that used to
      // shake the homepage.
      if (!background) {
        const cachedMatches = getCachedMatches();
        if (cachedMatches && cachedMatches.length > 0) {
          applyRows(cachedMatches, 'cache');
          setLoading(false);
          setError(null);
        }
      }

      // ESPN first: keyless and quota-free, all sports — including tennis,
      // whose boards the feed flattens out of tournament-shaped events.
      // The edge feed below is the backup.
      const espnRows = await fetchEspnLiveRows();
      if (espnRows) {
        // First load: paint the ESPN board immediately and let the listing
        // rows join in as they arrive. Polls merge the (TTL-cached) listing
        // first so the board updates in one atomic swap — no row churn.
        const rows = background
          ? mergeStreamListingMatches(espnRows, await fetchStreamListingMatches())
          : espnRows;
        applyRows(rows, 'espn-live');
        setError(null);
        setLoading(false);
        if (!background) applyStreamListingSupplement(espnRows, 'espn-live');
        return;
      }

      // Fetch from the deployed Supabase edge function (server-side keys only)
      const { projectId, publicAnonKey } = await import('/utils/supabase/info');
      if (!projectId || !publicAnonKey) {
        throw new Error('Supabase configuration missing - check /utils/supabase/info');
      }

      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-ed1dd9fb/matches/live`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
          mode: 'cors',
          credentials: 'omit',
          // A blackholed edge function must not freeze the refresh cycle.
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        }
      ).catch(() => null);

      if (!response) {
        throw new Error('Live score service unavailable');
      }

      if (!response.ok) {
        const errorData = await response.text();
        let userFriendlyError = 'Failed to fetch live data - displaying demo data';
        if (response.status === 503 || errorData.includes('usage_exceeded')) {
          userFriendlyError = 'API usage limit exceeded - displaying demo data';
        } else if (response.status === 429) {
          userFriendlyError = 'API rate limit exceeded - displaying demo data';
        } else if (response.status >= 500) {
          userFriendlyError = 'API temporarily unavailable - displaying demo data';
        }
        throw Object.assign(new Error(userFriendlyError), {
          quotaExceeded: response.status === 503 || response.status === 429 || errorData.includes('usage_exceeded'),
        });
      }

      const data = await response.json();

      // Handle error-shaped responses
      if (data?.error || data?.message) {
        const message = String(data.message || data.error);
        if (message.toLowerCase().includes('usage') || message.toLowerCase().includes('quota')) {
          throw Object.assign(new Error('API usage limit exceeded - trying backup live data'), { quotaExceeded: true });
        }
        throw new Error(message || 'API returned an error');
      }

      const apiMatches = extractMatchArray(data);

      if (apiMatches.length > 0) {
        const mappedMatches = apiMatches
          .map((raw) => normalizeMatch(raw as ApiMatch))
          .filter((m): m is LiveMatch => m !== null);

        if (mappedMatches.length > 0) {
          const rows = background
            ? mergeStreamListingMatches(mappedMatches, await fetchStreamListingMatches())
            : mappedMatches;
          applyRows(rows, 'api-live');
          setError(null);
          if (!background) applyStreamListingSupplement(mappedMatches, 'api-live');
        } else if (!(await applyStreamFallback())) {
          // Rows came back but none mapped to a usable match.
          applyDemoMatches('the live score feed returned no usable matches');
        }
      } else if (!(await applyStreamFallback())) {
        // A successful-but-empty primary response is the classic "quiet day"
        // shape, but it is also what a quota-exhausted upstream returns. Ask
        // the stream listing before concluding there is nothing to show.
        applyDemoMatches('the live score feed returned no matches');
      }
    } catch (err: any) {
      unavailableUntilRef.current = Date.now() + POLL_INTERVAL;

      // A failed background refresh keeps the last good board untouched: no
      // narrowing to the stream listing, no cache swap, no demo. The rows
      // already on screen are real and fresher than anything the fallback
      // chain below could serve right now.
      if (background && realBoardRef.current) {
        setError(
          `Live refresh failed (${err?.message || 'network error'}) — showing the last loaded feed.`,
        );
        return;
      }

      // Real source before fabricated data. Attempted on *any* primary failure,
      // not only a quota one — an unreachable host or a misconfigured key is
      // exactly when a second real source matters.
      if (await applyStreamFallback()) return;

      // Quota exceeded → try the AllSports fallback via the edge proxy (no client key)
      if (err?.quotaExceeded) {
        try {
          const backupResponse = await withTimeout(getAllSportsLiveMatches(), FETCH_TIMEOUT_MS, 'AllSportsAPI backup');
          if (backupResponse.data && backupResponse.data.length > 0) {
            const backupMatches = backupResponse.data
              .map((raw) => normalizeMatch(raw as ApiMatch))
              .filter((match): match is LiveMatch => match !== null);

            if (backupMatches.length > 0) {
              applyRows(backupMatches, 'allsports-api');
              setError('Primary live API quota exceeded; using AllSportsAPI.');
              return;
            }
          }
        } catch (backupError) {
          console.warn('AllSportsAPI fallback failed:', backupError);
        }
      }

      const isNetworkIssue =
        err?.name === 'TypeError' ||
        err?.message?.includes('fetch') ||
        err?.message?.includes('service unavailable');

      // Fall back to cache, then demo data
      const cachedMatches = getCachedMatches();
      if (cachedMatches && cachedMatches.length > 0) {
        applyRows(cachedMatches, 'cache');
        setError('Using cached data (API unavailable)');
      } else {
        // A network-shaped failure used to null the error out, which hid the
        // one case an operator most needs to see: both real sources are down
        // and this page is now showing invented scores.
        applyDemoMatches(
          isNetworkIssue ? null : err?.message || 'Network error',
        );
      }
    } finally {
      setLoading(false);
    }
  }, [
    activeSport,
    applyEspnLive,
    applyDemoMatches,
    applyRows,
    applyStreamFallback,
    applyStreamListingSupplement,
    fetchEspnLiveRows,
  ]);

  const fetchLiveScores = useCallback(async (background: boolean) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      await runFetchLiveScores(background);
    } finally {
      inFlightRef.current = false;
    }
  }, [runFetchLiveScores]);

  useEffect(() => {
    // Initial fetch, then a 30s background refresh. Background runs never
    // flash the board (cache swaps are first-load only, unchanged data is
    // dropped by `applyRows`, and a failed poll keeps the last good feed).
    fetchLiveScores(false);

    // Set up polling
    intervalRef.current = setInterval(() => fetchLiveScores(true), POLL_INTERVAL);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [fetchLiveScores]);

  // Any change to the board's rows counts as a refresh — the timestamp the
  // stats bar surfaces, so "Last refresh" is when these exact rows last moved.
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  useEffect(() => {
    if (matches.length > 0) setLastUpdated(Date.now());
  }, [matches]);

  return { matches, source, loading, error, lastUpdated, lastChecked };
}
