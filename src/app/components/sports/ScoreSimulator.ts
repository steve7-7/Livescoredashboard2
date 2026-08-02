import { useState, useEffect, useCallback, useRef } from 'react';
import { LiveMatch, liveMatches as fallbackMatches } from '@/app/data/sportsData';
import { getAllSportsLiveMatches } from '@/app/services/allSportsApi';
import { normalizeMatch, ApiMatch } from '@/app/services/normalizers';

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

/** Extract the match array from various provider response envelopes. */
function extractMatchArray(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  const record = data as Record<string, unknown>;
  for (const key of ['matches', 'response', 'data', 'result', 'live']) {
    if (Array.isArray(record[key])) return record[key] as unknown[];
  }
  return [];
}

export function useScoreSimulator() {
  const [matches, setMatches] = useState<LiveMatch[]>(fallbackMatches);
  const [source, setSource] = useState<string>('loading');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const unavailableUntilRef = useRef(0);

  const fetchLiveScores = useCallback(async () => {
    if (!LIVE_SPORTS_API_ENABLED) {
      setMatches(getCachedMatches() || fallbackMatches);
      setSource(getCachedMatches() ? 'cache' : 'fallback-demo');
      setLoading(false);
      return;
    }

    if (Date.now() < unavailableUntilRef.current) {
      setMatches(getCachedMatches() || fallbackMatches);
      setSource(getCachedMatches() ? 'cache' : 'fallback-demo');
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
        } else {
          setMatches(fallbackMatches);
          setSource('fallback-demo');
          setError(null);
        }
      } else {
        // No live matches right now — normal when nothing is in play
        setMatches(fallbackMatches);
        setSource('fallback-demo');
        setError(null);
      }
    } catch (err: any) {
      unavailableUntilRef.current = Date.now() + POLL_INTERVAL;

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
        setMatches(fallbackMatches);
        setSource('fallback-demo');
        setError(isNetworkIssue ? null : (err?.message || 'Network error'));
      }
    } finally {
      setLoading(false);
    }
  }, []);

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

  return { matches, source, loading, error };
}
