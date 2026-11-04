// Match Centre data orchestration.
//
// One hook loads everything the `/match/:id` page needs, sharing a single
// ESPN summary (and its live poll) across all sections:
//
//   - ESPN summary ...... events, commentary, boxscore stats, scorers, venue,
//                         odds, team ids (keyless — always attempted)
//   - detail extras ..... venue/referee/weather/probabilities from the edge
//                         detail feed (provider matches only — gated)
//   - edge stats ........ provider match statistics (provider matches only)
//   - form + H2H ........ derived from ESPN team schedules (keyless)
//   - league table ...... ESPN standings for the match's league (keyless)
//
// Quota discipline: the provider-backed calls (detail extras, edge stats,
// lineups — lineups load lazily in their own tab) are skipped for ESPN-feed
// matches, whose ids the provider doesn't know, so they never waste calls.

import { useEffect, useState } from 'react';
import type { LiveMatch } from '../data/sportsData';
import { useEspnSummary, type EspnSummaryLoadState } from './useEspnSummary';
import type { EspnSummary } from '../services/espnSummary';
import {
  fetchTeamSchedule,
  selectForm,
  deriveHeadToHead,
  type HeadToHeadResult,
  type TeamFormGame,
} from '../services/espnSchedule';
import { resolveTeamEntries } from '../services/espnTeams';
import { guessLeagueRef, type EspnLeagueRef } from '../services/espnLeagueMeta';
import { fetchLeagueTable, type LeagueTable } from '../services/espnStandings';
import { fetchMatchDetailExtra, type MatchDetailExtra } from '../services/matchDetail';
import { fetchEspnSecondOpinion } from '../services/espnSecondOpinion';
import {
  fetchMatchStatistics,
  type MatchStatistics,
} from '../services/matchStatistics';

export type CentreSectionState = 'idle' | 'loading' | 'ready' | 'unavailable';

/**
 * Where a win probability came from. The label is part of the payload, not a
 * detail the view decides: "ESPN Matchup Predictor" and a bookmaker-derived
 * model are different claims and must never be shown as the same one.
 */
export type ProbabilitySource = 'provider' | 'predictor' | 'probabilities';

export interface MatchProbability {
  /** Percentages, not shares — the panel prints them as `%`. */
  home: number;
  draw: number | null;
  away: number;
  source: ProbabilitySource;
  /** The model the payload named, when it named one (e.g. `prematch`). */
  model?: string;
}

export interface MatchCentreData {
  summary: EspnSummary | null;
  summaryState: EspnSummaryLoadState;
  summaryError: string | null;
  refreshSummary: () => Promise<void>;
  detail: MatchDetailExtra | null;
  detailState: CentreSectionState;
  edgeStats: MatchStatistics | null;
  edgeStatsState: CentreSectionState;
  formHome: TeamFormGame[];
  formAway: TeamFormGame[];
  formState: CentreSectionState;
  h2h: HeadToHeadResult | null;
  /** Win probability for this fixture, from whichever model published one. */
  probability: MatchProbability | null;
  probabilityState: CentreSectionState;
  table: LeagueTable | null;
  tableRef: EspnLeagueRef | null;
  tableState: CentreSectionState;
}

const INITIAL: MatchCentreData = {
  summary: null,
  summaryState: 'idle',
  summaryError: null,
  refreshSummary: () => Promise.resolve(),
  detail: null,
  detailState: 'idle',
  edgeStats: null,
  edgeStatsState: 'idle',
  formHome: [],
  formAway: [],
  formState: 'idle',
  h2h: null,
  probability: null,
  probabilityState: 'idle',
  table: null,
  tableRef: null,
  tableState: 'idle',
};

interface TeamIds {
  sportPath: string;
  slug: string;
  homeId?: string | number;
  awayId?: string | number;
}

/** Best-effort ESPN team ids: summary first, name resolution as fallback. */
async function resolveIds(match: LiveMatch, summary: EspnSummary | null): Promise<TeamIds | null> {
  if (summary?.home.id && summary?.away.id && summary.sportSlug) {
    const [sportPath, slug] = summary.sportSlug.split('/');
    if (sportPath && slug) {
      return { sportPath, slug, homeId: summary.home.id, awayId: summary.away.id };
    }
  }
  const ref = guessLeagueRef(match.league);
  if (!ref) return null;
  try {
    const entries = await resolveTeamEntries([match.homeTeam, match.awayTeam], [ref]);
    const homeId = entries.get(match.homeTeam)?.id;
    const awayId = entries.get(match.awayTeam)?.id;
    if (homeId == null && awayId == null) return null;
    return { sportPath: ref.sportPath, slug: ref.slug, homeId, awayId };
  } catch {
    return null;
  }
}

export function useMatchCentreData(match: LiveMatch | null | undefined): MatchCentreData {
  const poll = match?.status === 'live' || match?.status === 'halftime';
  const {
    state: summaryState,
    summary,
    error: summaryError,
    refresh: refreshSummary,
  } = useEspnSummary(match, { disabled: !match, poll, resolveScheduled: true });

  const [detail, setDetail] = useState<MatchDetailExtra | null>(null);
  const [detailState, setDetailState] = useState<CentreSectionState>('idle');
  const [edgeStats, setEdgeStats] = useState<MatchStatistics | null>(null);
  const [edgeStatsState, setEdgeStatsState] = useState<CentreSectionState>('idle');
  const [formHome, setFormHome] = useState<TeamFormGame[]>([]);
  const [formAway, setFormAway] = useState<TeamFormGame[]>([]);
  const [formState, setFormState] = useState<CentreSectionState>('idle');
  const [h2h, setH2h] = useState<HeadToHeadResult | null>(null);
  const [probability, setProbability] = useState<MatchProbability | null>(null);
  const [probabilityState, setProbabilityState] = useState<CentreSectionState>('idle');
  const [table, setTable] = useState<LeagueTable | null>(null);
  const [tableRef, setTableRef] = useState<EspnLeagueRef | null>(null);
  const [tableState, setTableState] = useState<CentreSectionState>('idle');

  const matchId = match?.id;

  // Provider detail extras + edge stats — provider ids only.
  useEffect(() => {
    if (!match) {
      setDetail(null);
      setDetailState('idle');
      setEdgeStats(null);
      setEdgeStatsState('idle');
      return;
    }
    if (match.espnEventId != null) {
      // ESPN-feed match: the provider doesn't know this id — skip quietly.
      setDetail(null);
      setDetailState('unavailable');
      setEdgeStats(null);
      setEdgeStatsState('unavailable');
      return;
    }
    let cancelled = false;
    setDetailState('loading');
    setEdgeStatsState('loading');
    void fetchMatchDetailExtra(match.id).then((data) => {
      if (cancelled) return;
      setDetail(data);
      setDetailState(data ? 'ready' : 'unavailable');
    });
    let pending = false;
    const loadStats = () => {
      if (pending) return;
      pending = true;
      void fetchMatchStatistics(match.id)
      .then((res) => {
        if (cancelled) return;
        const stats = res && res.success && Object.keys(res.statistics ?? {}).length > 0
          ? res.statistics
          : null;
        setEdgeStats(stats);
        setEdgeStatsState(stats ? 'ready' : 'unavailable');
      })
      .catch(() => {
        if (cancelled) return;
        setEdgeStats(null);
        setEdgeStatsState('unavailable');
      }).finally(() => { pending = false; });
    };
    loadStats();
    const timer = poll ? setInterval(() => {
      if (document.visibilityState !== 'hidden') loadStats();
    }, 30_000) : undefined;
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, match?.espnEventId, poll]);

  // Form + H2H from ESPN schedules. Runs once the summary settles (ids may
  // come from it) — or immediately when the summary is already unavailable.
  useEffect(() => {
    if (!match) {
      setFormHome([]);
      setFormAway([]);
      setFormState('idle');
      setH2h(null);
      return;
    }
    if (summaryState === 'idle' || summaryState === 'loading') {
      setFormState('loading');
      return;
    }
    let cancelled = false;
    setFormState('loading');
    void (async () => {
      const ids = await resolveIds(match, summary);
      if (cancelled) return;
      if (!ids || (ids.homeId == null && ids.awayId == null)) {
        setFormHome([]);
        setFormAway([]);
        setFormState('unavailable');
        setH2h(null);
        return;
      }
      const [homeSched, awaySched] = await Promise.all([
        ids.homeId != null
          ? fetchTeamSchedule({ sportPath: ids.sportPath, slug: ids.slug, teamId: ids.homeId })
          : Promise.resolve([]),
        ids.awayId != null
          ? fetchTeamSchedule({ sportPath: ids.sportPath, slug: ids.slug, teamId: ids.awayId })
          : Promise.resolve([]),
      ]);
      if (cancelled) return;
      if (homeSched.length === 0 && awaySched.length === 0) {
        setFormHome([]);
        setFormAway([]);
        setFormState('unavailable');
        setH2h(null);
        return;
      }
      setFormHome(selectForm(homeSched, match.homeTeam));
      setFormAway(selectForm(awaySched, match.awayTeam));
      setFormState('ready');
      setH2h(deriveHeadToHead(homeSched, awaySched, match.homeTeam, match.awayTeam));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, summaryState]);

  /**
   * Win probability.
   *
   * Two publishers, one slot. The provider's detail feed carries a model for
   * provider-sourced fixtures; ESPN publishes a Matchup Predictor (and, for
   * live games, a win-probability series) for everyone else. The provider wins
   * when it answers because it covers the same fixture the page is showing,
   * and ESPN is only asked once the provider has definitively not answered —
   * never while its request is still open, and never for a fixture with no
   * kickoff instant to match against ESPN's boards.
   *
   * A missing probability stays missing: `unavailable` renders an explicit
   * line, not a 33/33/33 split.
   */
  const providerProbability = detail?.probabilities;
  useEffect(() => {
    if (!match) {
      setProbability(null);
      setProbabilityState('idle');
      return;
    }
    if (providerProbability) {
      setProbability({
        home: providerProbability.home,
        draw: providerProbability.draw ?? null,
        away: providerProbability.away,
        source: 'provider',
        ...(providerProbability.model ? { model: providerProbability.model } : {}),
      });
      setProbabilityState('ready');
      return;
    }
    if (detailState === 'idle' || detailState === 'loading') {
      // The provider may still answer with its own model — do not pre-empt it.
      setProbabilityState('loading');
      return;
    }
    if (!match.kickoffAt) {
      setProbability(null);
      setProbabilityState('unavailable');
      return;
    }
    let cancelled = false;
    setProbabilityState('loading');
    void fetchEspnSecondOpinion({
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      league: match.league,
      date: match.kickoffAt,
    }).then((opinion) => {
      if (cancelled) return;
      // A half-read — a favourite with no numbers, or numbers that leave both
      // sides at zero — is not a probability. Say so instead of drawing arcs.
      const usable = opinion
        && opinion.home != null
        && opinion.away != null
        && opinion.home + opinion.away + (opinion.draw ?? 0) > 0;
      if (!usable || !opinion) {
        setProbability(null);
        setProbabilityState('unavailable');
        return;
      }
      setProbability({
        home: opinion.home as number,
        draw: opinion.draw ?? null,
        away: opinion.away as number,
        source: opinion.source,
      });
      setProbabilityState('ready');
    }).catch(() => {
      if (cancelled) return;
      setProbability(null);
      setProbabilityState('unavailable');
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, detailState, providerProbability?.home, providerProbability?.away, providerProbability?.draw]);

  // League table for the match's competition.
  useEffect(() => {
    if (!match) {
      setTable(null);
      setTableRef(null);
      setTableState('idle');
      return;
    }
    const ref = guessLeagueRef(match.league);
    if (!ref) {
      setTable(null);
      setTableRef(null);
      setTableState('unavailable');
      return;
    }
    let cancelled = false;
    setTableRef(ref);
    setTableState('loading');
    void fetchLeagueTable(ref).then((t) => {
      if (cancelled) return;
      setTable(t && t.rows.length > 0 ? t : null);
      setTableState(t && t.rows.length > 0 ? 'ready' : 'unavailable');
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  if (!match) return INITIAL;

  return {
    summary,
    summaryState,
    summaryError,
    refreshSummary,
    detail,
    detailState,
    edgeStats,
    edgeStatsState,
    formHome,
    formAway,
    formState,
    h2h,
    probability,
    probabilityState,
    table,
    tableRef,
    tableState,
  };
}
