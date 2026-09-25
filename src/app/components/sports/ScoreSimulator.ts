import { useState, useEffect, useCallback, useRef } from 'react';
import { LiveMatch, liveMatches as fallbackMatches } from '@/app/data/sportsData';
import { getAllSportsLiveMatches } from '@/app/services/allSportsApi';
import { normalizeMatch, extractMatchArray, ApiMatch } from '@/app/services/normalizers';
import { getLiveStreamMatches } from '@/app/services/streamApi';
import { streamPayloadToLiveMatches } from '@/app/services/streamMatches';
import { fetchSportMatches } from '@/app/services/sportMatches';
import { fetchEspnMatches, ESPN_MATCH_LEAGUES, type EspnMatchLeague } from '@/app/services/espnMatches';
import { useSportFilter } from '@/app/hooks/useSportFilter';

const POLL_INTERVAL = 30000; // Poll every 30 seconds
const CACHE_KEY = 'scorehub_matches_cache';
const CACHE_DURATION = 5 * 60 * 1000; // Cache for 5 minutes
const LIVE_SPORTS_API_ENABLED = import.meta.env.VITE_ENABLE_LIVE_SPORTS_API === 'true';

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
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const unavailableUntilRef = useRef(0);
  /** Why the stream listing was unusable last time, for the demo-data notice. */
  const streamFailureRef = useRef<string | null>(null);
  const { sport: activeSport } = useSportFilter();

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
      const streamMatches = streamPayloadToLiveMatches(await getLiveStreamMatches());
      if (streamMatches.length > 0) {
        setMatches(streamMatches);
        setCacheMatches(streamMatches);
        setSource('live-streams');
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
  }, []);

  /**
   * Try ESPN's public scoreboards — keyless, quota-free, and covering 12
   * soccer leagues plus the NBA, NFL and MLB. This is the primary live source:
   * every match it returns carries its ESPN event id, so the MatchCentre can
   * pull commentary/boxscore stats directly. Returns true when real matches
   * were applied.
   */
  const applyEspnLive = useCallback(async (leagues?: EspnMatchLeague[]): Promise<boolean> => {
    try {
      const espn = await fetchEspnMatches(leagues ? { leagues } : undefined);
      if (espn.matches.length > 0) {
        setMatches(espn.matches);
        setCacheMatches(espn.matches);
        setSource('espn-live');
        setError(null);
        return true;
      }
    } catch (err) {
      console.warn('ESPN matches unavailable:', err);
    }
    return false;
  }, []);

  /**
   * Seeded demo data — the last resort. Carries the reason it was reached, so
   * the page can say *why* it is showing demo matches instead of leaving the
   * user to guess.
   */
  const applyDemoMatches = useCallback((reason?: string | null) => {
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

  const fetchLiveScores = useCallback(async () => {
    // Sport-specific feeds. Currently wired for NBA (2026 season pinned
    // server-side). Other non-football sports fall through to demo data until
    // their own endpoints are wired up.
    const sportKey = String(activeSport || 'all').toLowerCase();
    const isBasketball = sportKey === 'nba' || sportKey === 'basketball';

    if (isBasketball) {
      try {
        setLoading(true);
        // ESPN's NBA scoreboard first (one request, no quota); the pinned
        // Highlightly season feed below is the backup.
        const hoopsLeagues = ESPN_MATCH_LEAGUES.filter((l) => l.sport === 'basketball');
        if (await applyEspnLive(hoopsLeagues)) {
          setLoading(false);
          return;
        }
        const res = await fetchSportMatches({ sport: 'nba', limit: 100 });
        if (res.success && res.matches.length > 0) {
          setMatches(res.matches);
          setCacheMatches(res.matches);
          setSource('sport-highlights-nba');
          setError(null);
          setLoading(false);
          return;
        }
        // No real matches yet — show basketball fallback (from seeded data)
        const basketballDemo = fallbackMatches.filter((m) => m.sport === 'basketball');
        setMatches(basketballDemo.length > 0 ? basketballDemo : fallbackMatches);
        setSource('fallback-demo');
        setError(res.error ? `NBA feed unavailable — ${res.error}` : null);
      } catch (e) {
        setMatches(fallbackMatches.filter((m) => m.sport === 'basketball'));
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
      // it is labelled as configured-off rather than as an outage.
      const cached = getCachedMatches();
      if (cached && cached.length > 0) {
        setMatches(cached);
        setSource('cache');
        setLoading(false);
        return;
      }
      applyDemoMatches('the live score provider is disabled by configuration');
      setLoading(false);
      return;
    }

    if (Date.now() < unavailableUntilRef.current) {
      const cached = getCachedMatches();
      if (cached && cached.length > 0) {
        setMatches(cached);
        setSource('cache');
        setLoading(false);
        return;
      }
      // The backoff only gates the quota-limited primary — ESPN is free, so
      // it is still worth one attempt (its own TTL cache absorbs the polls).
      if (await applyEspnLive()) {
        setLoading(false);
        return;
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
      // Serve cached data immediately, then refresh in the background
      const cachedMatches = getCachedMatches();
      if (cachedMatches && cachedMatches.length > 0) {
        setMatches(cachedMatches);
        setSource('cache');
        setLoading(false);
        setError(null);
      }

      // ESPN first: keyless and quota-free, all sports — including tennis,
      // whose boards the feed flattens out of tournament-shaped events.
      // The edge feed below is the backup.
      if (await applyEspnLive()) {
        setLoading(false);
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
          setMatches(mappedMatches);
          setCacheMatches(mappedMatches);
          setSource('api-live');
          setError(null);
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

      // Real source before fabricated data. Attempted on *any* primary failure,
      // not only a quota one — an unreachable host or a misconfigured key is
      // exactly when a second real source matters.
      if (await applyStreamFallback()) return;

      // Quota exceeded → try the AllSports fallback via the edge proxy (no client key)
      if (err?.quotaExceeded) {
        try {
          const backupResponse = await getAllSportsLiveMatches();
          if (backupResponse.data && backupResponse.data.length > 0) {
            const backupMatches = backupResponse.data
              .map((raw) => normalizeMatch(raw as ApiMatch))
              .filter((match): match is LiveMatch => match !== null);

            if (backupMatches.length > 0) {
              setMatches(backupMatches);
              setCacheMatches(backupMatches);
              setSource('allsports-api');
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
        setMatches(cachedMatches);
        setSource('cache');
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
  }, [activeSport, applyEspnLive]);

  useEffect(() => {
    // Initial fetch
    fetchLiveScores();

    // Set up polling
    intervalRef.current = setInterval(fetchLiveScores, POLL_INTERVAL);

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

  return { matches, source, loading, error, lastUpdated };
}
