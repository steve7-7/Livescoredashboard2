import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EspnSummary,
  fetchEspnSummary,
  resolveEspnEvent,
} from '@/app/services/espnSummary';

/**
 * Minimum shape the ESPN summary needs — works for both the ScoreHub
 * LiveMatch type (live-scores page) and the simpler Match type (match center).
 */
export interface EspnMatchLike {
  id: number | string;
  homeTeam: string;
  awayTeam: string;
  status: string;
  kickoffAt?: string;
  homeColor?: string;
  awayColor?: string;
  espnEventId?: string | number;
  espnLeagueSlug?: string;
}

export type EspnSummaryLoadState = 'idle' | 'loading' | 'ready' | 'unavailable';

export interface UseEspnSummaryOptions {
  /** When true, no fetch is attempted and the state stays `idle`. */
  disabled?: boolean;
  /** Refresh in-play summaries on an interval. Defaults to true. */
  poll?: boolean;
  /** Poll interval in ms. Defaults to 30s. */
  pollIntervalMs?: number;
  /**
   * Resolve scheduled/upcoming matches against the ESPN scoreboard too.
   * Defaults to false (there is usually no summary before kickoff), but the
   * Match Centre opts in: pre-match summaries still carry venue, odds and
   * the team ids the form/H2H sections need.
   */
  resolveScheduled?: boolean;
}

export interface UseEspnSummaryResult {
  state: EspnSummaryLoadState;
  summary: EspnSummary | null;
  error: string | null;
  /** Re-fetch bypassing the cache (used by manual refresh + polling). */
  refresh: () => Promise<void>;
}

/**
 * Resolve a match to an ESPN event and load its summary (timeline, commentary,
 * boxscore stats, scorers, odds).
 *
 * Matches carrying ESPN ids (every ESPN scoreboard row) fetch directly; the
 * rest fuzzy-match against the ESPN scoreboard, except scheduled fixtures,
 * which have no summary yet. Live summaries re-fetch on `pollIntervalMs`
 * while in play.
 */
export function useEspnSummary(
  match: EspnMatchLike | null | undefined,
  opts: UseEspnSummaryOptions = {},
): UseEspnSummaryResult {
  const { disabled = false, poll = true, pollIntervalMs = 30_000, resolveScheduled = false } = opts;
  const [state, setState] = useState<EspnSummaryLoadState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<EspnSummary | null>(null);
  const [resolved, setResolved] = useState<{ eventId: string; sportSlug: string } | null>(null);
  const generationRef = useRef(0);
  const ownerRef = useRef<string | number | undefined>(undefined);

  const id = match?.id;
  const homeTeam = match?.homeTeam;
  const awayTeam = match?.awayTeam;
  const kickoffAt = match?.kickoffAt;
  const status = match?.status;
  const espnEventId = match?.espnEventId;
  const espnLeagueSlug = match?.espnLeagueSlug;

  useEffect(() => {
    const generation = ++generationRef.current;
    ownerRef.current = id;
    setSummary(null);
    setResolved(null);
    setError(null);
    if (disabled || !match) {
      setState('idle');
      setSummary(null);
      setResolved(null);
      setError(null);
      return;
    }

    const run = async () => {
      // Matches from the ESPN scoreboard feed carry their event ids and fetch
      // directly; everything else fuzzy-matches (scheduled fixtures skip —
      // there is usually no summary to fetch before kickoff — unless the
      // caller opts into `resolveScheduled` for pre-match venue/odds/ids).
      let target: { eventId: string; sportSlug: string } | null = null;
      if (match.espnEventId && match.espnLeagueSlug) {
        target = { eventId: String(match.espnEventId), sportSlug: match.espnLeagueSlug };
      } else if (resolveScheduled || (match.status !== 'upcoming' && match.status !== 'scheduled')) {
        setState('loading');
        target = await resolveEspnEvent({
          homeTeam: match.homeTeam,
          awayTeam: match.awayTeam,
          kickoffAt: match.kickoffAt,
        });
      }

      if (generation !== generationRef.current) return;
      if (!target) {
        setSummary(null);
        setResolved(null);
        setState('unavailable');
        setError("ESPN doesn't catalogue this match yet.");
        return;
      }

      setResolved(target);
      setState('loading');
      const data = await fetchEspnSummary(target);
      if (generation !== generationRef.current) return;
      if (!data) {
        setSummary(null);
        setState('unavailable');
        setError('ESPN summary unavailable for this event.');
        return;
      }
      setSummary(data);
      setState('ready');
      setError(null);
    };

    run();
    return () => {
      generationRef.current++;
    };
    // Individual fields, not the match object: parents often rebuild the
    // object every render, which would refetch in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, homeTeam, awayTeam, kickoffAt, status, espnEventId, espnLeagueSlug, disabled, resolveScheduled]);

  const refresh = useCallback(async () => {
    if (disabled || id == null || !homeTeam || !awayTeam) return;
    const generation = ++generationRef.current;
    setState('loading');
    // A scheduled match may have been absent from the scoreboard on first
    // load. Retry event discovery too, rather than only refreshing summaries
    // for matches that already had an ESPN event id.
    const target = resolved ?? (espnEventId && espnLeagueSlug
      ? { eventId: String(espnEventId), sportSlug: espnLeagueSlug }
      : resolveScheduled || (status !== 'upcoming' && status !== 'scheduled')
        ? await resolveEspnEvent({ homeTeam, awayTeam, kickoffAt, force: true })
        : null);
    if (generation !== generationRef.current) return;
    if (!target) {
      setSummary(null);
      setState('unavailable');
      setError("ESPN doesn't catalogue this match yet.");
      return;
    }
    setResolved(target);
    const fresh = await fetchEspnSummary({ ...target, force: true });
    if (generation !== generationRef.current) return;
    if (fresh) {
      setSummary(fresh);
      setState('ready');
      setError(null);
    } else {
      setSummary(null);
      setState('unavailable');
      setError('ESPN summary unavailable for this event.');
    }
  }, [resolved, disabled, id, homeTeam, awayTeam, kickoffAt, status, espnEventId, espnLeagueSlug, resolveScheduled]);

  // Live-match polling — refresh while in-play.
  useEffect(() => {
    if (!poll || state !== 'ready' || !summary || !resolved) return;
    if (summary.statusState !== 'in') return;
    let cancelled = false;
    let pending = false;
    const interval = setInterval(async () => {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      const fresh = await fetchEspnSummary({ ...resolved, force: true });
      pending = false;
      if (!cancelled && fresh) setSummary(fresh);
    }, pollIntervalMs);
    return () => { cancelled = true; clearInterval(interval); };
  }, [poll, pollIntervalMs, state, summary, resolved]);

  return { state, summary: ownerRef.current === id ? summary : null, error, refresh };
}
