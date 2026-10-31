/**
 * The `/sure-bets` board, built from the twelve prediction components ported
 * into `src/predictions/`.
 *
 * They arrived from another project, complete with their own page controller,
 * their own `Tip` model and four endpoints from a backend this deployment does
 * not run. This file is the missing controller: it loads predictions from
 * **this** app's own services, adapts them through `predictionTips`, and owns
 * the state the components expect, so each one is driven by real data.
 *
 * Composition (all twelve, each once):
 *
 *   StatsTicker      headline figures — real, or an em dash
 *   MatchOfTheDay    the highest-confidence upcoming pick
 *   WeeklyPerformance seven-day accuracy from settled results
 *   QuickPredict     the daily pick-the-result game
 *   TipsSection      the board → TipCard / TipCardSkeleton
 *   TipResults       settled history and stake/return totals
 *   TipDetailPanel   opened by "view"
 *   OddsCompareModal opened by "compare"
 *   ShareModal       opened by the detail panel's share action
 *   MatchCountdown   rendered inside the card and the detail panel
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getPredictions,
  normalizeApiPrediction,
  type ApiPrediction,
} from '@/app/services/footballApi';
import { fetchSupabaseApi } from '@/app/services/supabaseApi';
import { getBetigoloHistory } from '@/app/services/betigoloApi';
import { attachPredictionAssets } from '@/app/services/espnPredictionAssets';
import { attachTipForm } from '@/app/services/espnTipForm';
import { fetchEspnOddsTips } from '@/app/services/espnOddsTips';
import {
  betigoloHistoryToHistoryTips,
  computePerformance,
  computeStats,
  computeWeek,
  toHistoryTips,
  toTip,
  type NormalizedPrediction,
} from '@/app/services/predictionTips';
import type { ApiStatus, Tip } from '@/types/goaledge';
import type { HistoryFilter } from '@/types/goaledge';
import type { HistoryTip } from '@/predictions/TipResults';

import { StatsTicker } from '@/predictions/StatsTicker';
import { featuredTip, MatchOfTheDay } from '@/predictions/MatchOfTheDay';
import { WeeklyPerformance } from '@/predictions/WeeklyPerformance';
import { QuickPredict } from '@/predictions/QuickPredict';
import { TipsSection } from '@/predictions/TipsSection';
import { TipResults } from '@/predictions/TipResults';
import { TipDetailPanel } from '@/predictions/TipDetailPanel';
import { OddsCompareModal } from '@/predictions/OddsCompareModal';
import { ShareModal } from '@/predictions/ShareModal';

import '@/styles/predictions.css';

/** Shape of the `sureBetsPredictions` response this page reads. */
interface SureBetsResponse {
  matches?: ApiPrediction[];
  pagination?: { no_of_docs_total?: number };
}

/** The blocks this board can render. `/sure-bets` shows all of them. */
export type BoardSection = 'stats' | 'spotlight' | 'weekly' | 'quick' | 'tips' | 'results';

const ALL_SECTIONS: BoardSection[] = ['stats', 'spotlight', 'weekly', 'quick', 'tips', 'results'];

const DAY_INDEX_TODAY = 0;

/** Distinct league names in a tip list — used to describe ESPN's coverage. */
function countLeagues(tips: Tip[]): number {
  return new Set(tips.map((tip) => tip.league).filter(Boolean)).size;
}

export function SureBetsBoards({
  isPremiumUser = false,
  sections = ALL_SECTIONS,
}: {
  isPremiumUser?: boolean;
  /**
   * Which blocks to render.
   *
   * `/sure-bets` takes the default (the whole board). `/predictions` mounts
   * `['tips']` — the page wants the card section, not a second copy of the
   * ticker, the spotlight, the daily game and the results table.
   */
  sections?: BoardSection[];
}) {
  const shows = (name: BoardSection) => sections.includes(name);
  /** The results table is the only reader of the settled-history fetch. */
  const showResults = shows('results');
  const [tips, setTips] = useState<Tip[]>([]);
  /** Bumped on every reload so a slow ESPN form pass cannot patch a newer list. */
  const loadToken = useRef(0);
  /**
   * Settled picks from the Betigolo tips feed.
   *
   * The second source behind "Recent tip results". Fetched separately from the
   * prediction feed because it answers a different question — it carries the
   * final score and `tip_successful` per row, which the prediction feed does
   * not — and because it must be allowed to fail without emptying the board.
   */
  const [settledFromBetigolo, setSettledFromBetigolo] = useState<HistoryTip[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiStatus, setApiStatus] = useState<ApiStatus>('loading');
  const [apiNote, setApiNote] = useState<string | null>(null);

  /* ── listed board state ─────────────────────────────────────────────── */
  const [activeFilter, setActiveFilter] = useState('All');
  const [selectedDate, setSelectedDate] = useState(DAY_INDEX_TODAY);
  const [bookmarkedTips, setBookmarkedTips] = useState<Set<string>>(new Set());
  const [betSlipIds, setBetSlipIds] = useState<string[]>([]);
  const [tipVotes, setTipVotes] = useState<Record<string, 'up' | 'down'>>({});
  const [stakeCalcOpen, setStakeCalcOpen] = useState<string | null>(null);
  const [calcStake, setCalcStake] = useState('100');
  const [searchOpen, setSearchOpen] = useState(false);

  /* ── overlays ───────────────────────────────────────────────────────── */
  const [selectedTip, setSelectedTip] = useState<Tip | null>(null);
  const [compareTip, setCompareTip] = useState<Tip | null>(null);
  const [shareTip, setShareTip] = useState<Tip | null>(null);

  /* ── daily challenge ────────────────────────────────────────────────── */
  const [quickPredictions, setQuickPredictions] = useState<Record<string, '1' | 'X' | '2'>>({});
  const [predictSubmitted, setPredictSubmitted] = useState(false);
  const [predictResults, setPredictResults] = useState<Record<string, 'won' | 'lost' | null>>({});

  /* ── history table ──────────────────────────────────────────────────── */
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [historyPeriod, setHistoryPeriod] = useState<'week' | 'month' | 'all'>('week');

  const load = useCallback(async () => {
    loadToken.current += 1;
    const token = loadToken.current;
    setLoading(true);
    setApiNote(null);
    try {
      // Same service the existing page uses; the backup feed is a fallback so a
      // primary outage degrades rather than empties the board.
      let rows: ApiPrediction[] = [];
      try {
        // Returns the payload itself, not a `{ data }` envelope.
        const result = await fetchSupabaseApi<SureBetsResponse>('sureBetsPredictions', {
          page: '1',
        });
        rows = result?.matches ?? [];
      } catch {
        // fall through to the football-data endpoint
      }

      if (rows.length === 0) {
        const fallback = await getPredictions();
        rows = fallback.data ?? [];
        if (rows.length > 0) {
          setApiNote('Showing the backup prediction feed.');
          setApiStatus('live');
        }
      } else {
        setApiStatus('live');
      }

      const normalized: NormalizedPrediction[] = rows.map((row, index) => {
        const n = normalizeApiPrediction(row, index);
        return n as unknown as NormalizedPrediction;
      });

      // Artwork is progressive enhancement: if ESPN is unreachable the cards
      // fall back to the avatars `normalizeApiPrediction` already attached.
      let assets: Awaited<ReturnType<typeof attachPredictionAssets>> = [];
      try {
        assets = await attachPredictionAssets(normalized);
      } catch {
        assets = [];
      }

      let board: Tip[] = normalized.map((pred, i) => toTip(pred, assets[i]));

      // Both prediction resellers are metered per month, and when either runs
      // dry the board used to go blank — no tips, and therefore no leagues
      // either, because the league filter is derived from the tips on screen.
      // ESPN's odds board needs no subscription, quotes real prices across a
      // dozen soccer competitions, and ships the crests and recent form with
      // them, so the shortest price becomes the pick here.
      if (board.length === 0) {
        const fallbackTips = await fetchEspnOddsTips();
        if (token !== loadToken.current) return;
        if (fallbackTips.length > 0) {
          board = fallbackTips;
          setApiStatus('live');
          setApiNote(
            `The prediction feed is unavailable, so these picks are the market's favourites across ${countLeagues(fallbackTips)} leagues, priced from ESPN's odds board.`,
          );
        } else {
          setApiStatus('offline');
        }
      }

      setTips(board);

      // Form and head-to-head are a second, slower ESPN pass — one schedule
      // request per team — so they fill in behind the already-rendered cards
      // rather than holding the board back. A failure here leaves the cards
      // exactly as they are; it never invents a run to fill the gap.
      void attachTipForm(board.map((tip) => ({ homeTeam: tip.homeTeam, awayTeam: tip.awayTeam, league: tip.league })))
        .then((form) => {
          if (token !== loadToken.current) return;
          setTips((current) => {
            // The board may have been reloaded while this was in flight; only
            // patch the list these patches were built for.
            if (current.length !== board.length) return current;
            return current.map((tip, i) => ({
              ...tip,
              // `??` rather than `undefined`: a card built from ESPN's odds
              // board already carries the form that feed published, and a
              // failed schedule lookup must not erase it.
              homeForm: form[i]?.homeForm.length ? form[i].homeForm : tip.homeForm,
              awayForm: form[i]?.awayForm.length ? form[i].awayForm : tip.awayForm,
              homeFormStats: form[i]?.homeFormStats ?? undefined,
              awayFormStats: form[i]?.awayFormStats ?? undefined,
              headToHead: form[i]?.headToHead ?? undefined,
              headToHeadRecord: form[i]?.headToHeadRecord ?? undefined,
            }));
          });
        })
        .catch(() => {
          /* No form this load — the cards keep their crests and odds. */
        });
    } catch {
      setApiStatus('offline');
      setApiNote('The prediction feed could not be reached. Nothing is shown rather than stale picks.');
      setTips([]);
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * The Betigolo history endpoint, read on its own.
   *
   * `fallbackToDemo: false` is load-bearing: the shared helper answers an
   * unreachable feed with six invented fixtures, and this list feeds a published
   * win rate. An outage must leave the table short, never padded.
   */
  useEffect(() => {
    // Tips-only mounts must not pay for a fetch nothing renders.
    if (!showResults) return;
    let alive = true;
    void getBetigoloHistory({ fallbackToDemo: false })
      .then((result) => {
        if (!alive) return;
        const rows = result.data ?? [];
        setSettledFromBetigolo(betigoloHistoryToHistoryTips(rows));
      })
      .catch(() => {
        if (alive) setSettledFromBetigolo([]);
      });
    return () => {
      alive = false;
    };
  }, [showResults]);

  useEffect(() => {
    void load();
  }, [load]);

  /* ── derived lists ──────────────────────────────────────────────────── */

  const leagues = useMemo(() => {
    const names = Array.from(new Set(tips.map((t) => t.league).filter(Boolean)));
    return ['All', ...names.sort((a, b) => a.localeCompare(b))];
  }, [tips]);

  const filteredTips = useMemo(() => {
    const saved = activeFilter === 'Saved';
    return tips.filter((tip) => {
      if (saved && !bookmarkedTips.has(tip.id)) return false;
      if (!saved && activeFilter !== 'All' && tip.league !== activeFilter) return false;
      return true;
    });
  }, [tips, activeFilter, bookmarkedTips]);

  const upcoming = useMemo(
    () => tips.filter((t) => t.status === 'upcoming'),
    [tips],
  );

  const stats = useMemo(() => computeStats(tips), [tips]);
  const week = useMemo(() => computeWeek(tips), [tips]);
  /**
   * The results table's rows: this feed's settled picks plus Betigolo's,
   * newest first.
   *
   * Both sources can describe the same fixture, so rows are de-duplicated on
   * `home|away|matchday`. Betigolo wins a collision because it is the tips
   * provider and carries an explicit `tip_successful` verdict, whereas this
   * feed only implies one. Without the dedupe a shared match would be counted
   * twice in the win rate below.
   */
  const historyTips = useMemo(() => {
    // No separate creation timestamp exists in either feed; kick-off is the only
    // date either carries, so the history window is measured from that.
    const own = toHistoryTips(tips, (tip) => tip.matchTime);

    const keyOf = (row: HistoryTip) => {
      const day = row.createdAt.slice(0, 10);
      return `${row.homeTeam}|${row.awayTeam}|${day}`.toLowerCase();
    };

    const merged = new Map<string, HistoryTip>();
    for (const row of own) merged.set(keyOf(row), row);
    for (const row of settledFromBetigolo) merged.set(keyOf(row), row);

    return [...merged.values()].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [tips, settledFromBetigolo]);

  /**
   * Money figures, computed from the merged rows rather than from `tips` alone,
   * so the totals always describe exactly what the table lists.
   */
  const performance = useMemo(() => computePerformance(historyTips), [historyTips]);

  /**
   * Disclosure for the results section.
   *
   * Once Betigolo's settled picks are in the table, the win rate above it is a
   * blend of two feeds rather than this app's record alone. Saying so costs one
   * line and keeps the section honest.
   */
  const resultsSourceNote =
    settledFromBetigolo.length > 0
      ? `Includes ${settledFromBetigolo.length} settled ${
          settledFromBetigolo.length === 1 ? 'result' : 'results'
        } from the Betigolo tips feed.`
      : undefined;

  /* ── handlers ───────────────────────────────────────────────────────── */

  const addToSlip = useCallback((tip: Tip) => {
    setBetSlipIds((prev) => (prev.includes(tip.id) ? prev : [...prev, tip.id]));
  }, []);

  const toggleBookmark = useCallback((id: string) => {
    setBookmarkedTips((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const copyTip = useCallback((tip: Tip) => {
    const text = `${tip.homeTeam} vs ${tip.awayTeam} — ${tip.prediction} @ ${tip.odds}`;
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  }, []);

  return (
    <div className="surebets-ported">
      {shows('stats') && <StatsTicker values={stats} oddsFeed={[]} leagues={leagues.slice(1)} />}

      {shows('spotlight') && upcoming.length > 0 && (
        <MatchOfTheDay
          tips={upcoming}
          onAddToSlip={addToSlip}
          onView={setSelectedTip}
          inSlip={betSlipIds.includes(featuredTip(upcoming)?.id ?? '')}
        />
      )}

      {shows('weekly') && <WeeklyPerformance days={week} />}

      {shows('quick') && tips.length > 0 && (
        <QuickPredict
          tips={upcoming}
          quickPredictions={quickPredictions}
          predictSubmitted={predictSubmitted}
          predictResults={predictResults}
          onSetQuickPredictions={setQuickPredictions}
          onSetPredictSubmitted={setPredictSubmitted}
          onSetPredictResults={setPredictResults}
        />
      )}

      {shows('tips') && (
      <TipsSection
        loading={loading}
        apiStatus={apiStatus}
        apiNote={apiNote}
        tipsCount={tips.length}
        selectedDate={selectedDate}
        leagues={leagues}
        activeFilter={activeFilter}
        bookmarkedTips={bookmarkedTips}
        filteredTips={filteredTips}
        betSlipIds={betSlipIds}
        tipVotes={tipVotes}
        liveOdds={{}}
        stakeCalcOpen={stakeCalcOpen}
        calcStake={calcStake}
        onSetSelectedDate={setSelectedDate}
        onSetActiveFilter={setActiveFilter}
        onSetSelectedTip={setSelectedTip}
        onAddToSlip={addToSlip}
        onCopyTip={copyTip}
        onSetTipVotes={setTipVotes}
        onSetStakeCalcOpen={setStakeCalcOpen}
        onSetCalcStake={setCalcStake}
        onSetBookmarkedTips={setBookmarkedTips}
        onFetchTips={() => void load()}
        onSetSearchOpen={setSearchOpen}
        onSeeAll={() => setSearchOpen(true)}
        onSetCompareTip={setCompareTip}
      />
      )}

      {showResults && (
      <TipResults
        historyFilter={historyFilter}
        historyPeriod={historyPeriod}
        onSetHistoryFilter={setHistoryFilter}
        onSetHistoryPeriod={setHistoryPeriod}
        tips={historyTips}
        performance={performance}
        loading={loading}
        sourceNote={resultsSourceNote}
      />
      )}

      {selectedTip && (
        <TipDetailPanel
          tip={selectedTip}
          betSlipIds={new Set(betSlipIds)}
          isPremium={isPremiumUser}
          onClose={() => setSelectedTip(null)}
          onAddToSlip={() => addToSlip(selectedTip)}
          onCopy={() => copyTip(selectedTip)}
          onShare={() => {
            setShareTip(selectedTip);
            setSelectedTip(null);
          }}
          isBookmarked={bookmarkedTips.has(selectedTip.id)}
          onToggleBookmark={() => toggleBookmark(selectedTip.id)}
          onUpgrade={() => undefined}
          allTips={filteredTips}
        />
      )}

      <OddsCompareModal tip={compareTip} onClose={() => setCompareTip(null)} />

      <ShareModal open={shareTip !== null} tip={shareTip} onClose={() => setShareTip(null)} />

      {/* `searchOpen` is held for the search drawer the section exposes; the
          setter is wired above so the control is not inert. */}
      <span className="sr-only" aria-live="polite">
        {searchOpen ? 'Search panel open' : ''}
      </span>
    </div>
  );
}

export default SureBetsBoards;
