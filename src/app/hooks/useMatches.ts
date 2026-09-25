import { toDetailMatch } from "../services/matchNavigation";
import { useState, useEffect, useRef } from "react";
import { Match, mockMatches } from "../data/mockData";
import { LiveMatch } from "../data/sportsData";
import { ApiMatch, extractMatchArray, normalizeMatch } from "../services/normalizers";
import { fetchEspnMatches } from "../services/espnMatches";
import {
  fetchStreamListingMatches,
  mergeStreamListingMatches,
} from "../services/streamMatches";
import { projectId, publicAnonKey } from "/utils/supabase/info";

const LIVE_MATCHES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-ed1dd9fb/matches/live`;

interface LiveMatchesResponse {
  ok: boolean;
  status: number;
  /** Parsed body, or null when it was empty / not JSON. */
  data: unknown;
  nonJson: boolean;
}

/**
 * Concurrent mounts share a single in-flight request.
 *
 * `/matches` renders MatchCenter *and* LiveScores, and both call useMatches, so
 * the page used to issue two identical calls to this endpoint on every load —
 * halving the effective daily quota of a BASIC-plan RapidAPI product that has
 * already hit `429 exceeded the DAILY quota` in production. There is no TTL
 * cache here on purpose: only overlapping requests are coalesced, so freshness
 * and `refetch` behave exactly as before.
 */
let inFlight: Promise<LiveMatchesResponse> | null = null;

function fetchLiveMatchesOnce(): Promise<LiveMatchesResponse> {
  if (!inFlight) {
    inFlight = fetch(LIVE_MATCHES_URL, {
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
      },
    })
      .then(async (response) => {
        const text = await response.text();
        let data: unknown = null;
        let nonJson = false;
        try {
          data = text ? JSON.parse(text) : null;
        } catch {
          nonJson = true;
        }
        return { ok: response.ok, status: response.status, data, nonJson };
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

export function useMatches({ pollIntervalMs = 0 }: { pollIntervalMs?: number } = {}) {
  const fetching = useRef(false);
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [useMockData, setUseMockData] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    fetchMatches();
  }, []);

  const fetchMatches = async (background = false) => {
    if (fetching.current) return;
    fetching.current = true;
    if (!background) setLoading(true);
    setError(null);
    setQuotaExceeded(false);

    try {
      // ESPN first: keyless and quota-free, so deep links (`/match/:id`) into
      // ESPN matches resolve even when the edge feed is quota-exhausted. The
      // quota-limited edge feed below is the backup.
      const espn = await fetchEspnMatches({ force: background });
      if (espn.matches.length > 0) {
        setMatches(espn.matches.map(toDetailMatch));
        setUseMockData(false);
        setError(null);
        setLoading(false);
        // Stream-listing rows (lower-division leagues ESPN does not carry)
        // join the board when the shared, TTL-cached listing resolves.
        fetchStreamListingMatches()
          .then((listing) => {
            const merged = mergeStreamListingMatches(espn.matches, listing);
            if (merged.length > espn.matches.length) {
              setMatches(merged.map(toDetailMatch));
            }
          })
          .catch(() => {
            // The supplement must never disturb the applied board.
          });
        return;
      }

      const result = await fetchLiveMatchesOnce();

      if (result.nonJson) {
        throw new Error(
          result.ok
            ? "Live matches endpoint returned a non-JSON response"
            : `Live matches request failed with status ${result.status}`
        );
      }

      const data = result.data as any;

      // Quota. The edge function now propagates the upstream 429 as a real
      // 429, but a deployment that predates that change only carries the
      // signal in the body, so both are checked. This runs before the generic
      // status handling below so a quota signal is never reported as a plain
      // failure.
      const bodySaysQuota =
        typeof data?.error === "string" &&
        (data.error.includes("429") || data.details?.includes("exceeded the DAILY quota"));

      if (result.status === 429 || bodySaysQuota) {
        console.warn("API quota exceeded, using mock data");
        setQuotaExceeded(true);
        if (!background) setUseMockData(true);
        if (!background) setMatches(mockMatches);
        setError("API quota exceeded. Showing demo data.");
        setLoading(false);
        return;
      }

      // Not configured. Distinguished from a quiet day: the endpoint says so
      // explicitly and names the secret that needs adding.
      if (result.status === 503 && data?.missing) {
        throw new Error(`Live matches API is not configured: set ${data.missing} in Supabase`);
      }

      // A 404 (function deployed under the wrong name) or a 500 used to fall
      // through here as if it had succeeded.
      if (!result.ok) {
        throw new Error(
          data?.error
            ? `${data.error} (status ${result.status})`
            : `Live matches request failed with status ${result.status}`
        );
      }

      if (data?.error) {
        throw new Error(`API error: ${data.error}`);
      }

      // Transform API data to match our Match interface
      const transformedMatches: Match[] = transformApiData(data);

      if (transformedMatches.length === 0) {
        if (background) setError("No current scores were returned. Showing the last loaded feed.");
        console.log("No live matches from API, using mock data");
        if (!background) setUseMockData(true);
        if (!background) setMatches(mockMatches);
      } else {
        setMatches(transformedMatches);
        setUseMockData(false);
      }
    } catch (err) {
      console.error("Error fetching live matches:", err);
      setError(err instanceof Error ? err.message : "Failed to fetch matches");
      if (!background) setUseMockData(true);
      if (!background) setMatches(mockMatches);
    } finally {
      fetching.current = false;
      setLoading(false);
    }
  };

  const refreshRef = useRef(fetchMatches);
  refreshRef.current = fetchMatches;
  useEffect(() => {
    if (!pollIntervalMs) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') void refreshRef.current(true);
    }, pollIntervalMs);
    return () => clearInterval(timer);
  }, [pollIntervalMs]);

  /**
   * Map provider payloads onto the detail page's `Match` shape.
   *
   * This replaces three hand-written transforms that between them recognised
   * `response.live`, `response.events` and a bare `events` array — none of which
   * is what the configured highlights API returns (`{ data: [...] }`). Every
   * lookup therefore missed and fell back to demo data, so `/match/:id` never
   * rendered a real fixture and finished matches were never reachable at all.
   *
   * Routing through the same normalizer as the live feed means this page
   * inherits the status, date and minute handling instead of re-deriving it.
   */
  const transformApiData = (apiData: unknown): Match[] =>
    extractMatchArray(apiData)
      .map((raw) => normalizeMatch(raw as ApiMatch))
      .filter((match): match is LiveMatch => match !== null)
      .map(toDetailMatch);

  return { matches, loading, error, useMockData, quotaExceeded, refetch: fetchMatches };
}