import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { PredictionCard } from '../components/predictions/PredictionCard';
import PredictionHistory from '../components/sports/PredictionHistory';
import { PredictionFilters, PredictionFilterOptions } from '../components/PredictionFilters';
import { Button, Card, CardContent } from '../components/ui';
import { getPredictions, getFederations, getMarkets, normalizeApiPrediction } from '../services/footballApi';
import { attachPredictionAssets } from '../services/espnPredictionAssets';
import { RefreshCw, WifiOff, Wifi, Calendar, Globe2, Filter, Target, Code, Copy, Check, Clock3, Layers } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, useSearchParams } from 'react-router';
import { useSavedPredictions } from '../hooks/useSavedPredictions';
import { parseOddsNumber } from '../utils/formatOdds';
import type { NormalizedBetigoloResult } from '../services/betigoloApi';
import { toIsoDate } from '../utils/predictionShare';
import { isFinishedPrediction, isPendingPrediction } from '../utils/predictionStatus';
import type { Prediction } from '../data/mockData';
export { isFinishedPrediction, isPendingPrediction };
import PredictionTrustPanel from '../components/PredictionTrustPanel';
import SureBetsSection from '../components/predictions/SureBetsSection';
import OddsMatchBoard from '../components/predictions/OddsMatchBoard';
import JackpotBoard from '../components/predictions/JackpotBoard';
import StoredJackpotBoard from '../components/predictions/StoredJackpotBoard';
import { PredictionStatsStrip } from '../components/predictions/PredictionStatsStrip';
import { PredictionCardSkeleton } from '../components/predictions/PredictionCardSkeleton';
import WonPredictionsTicker from '../components/predictions/WonPredictionsTicker';
import PredictionsHero from '../components/predictions/PredictionsHero';

/**
 * The tips card board (`src/predictions/`) — its card section only.
 *
 * Lazy on purpose: those components are their own theme, their own stylesheet
 * and a second data path, and nothing above the fold needs them. Loaded on
 * demand, the route's first chunk keeps its budget and the section fills in a
 * moment later.
 */
const TipsBoard = lazy(() =>
  import('../components/predictions/SureBetsBoards').then((m) => ({ default: m.SureBetsBoards })),
);

type PredictionT = Prediction & {
  source?: 'mock' | 'live-api';
  federation?: string;
  market?: string;
};

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
}

export function PredictionsList() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { savedPredictions } = useSavedPredictions();
  // Shared prediction links (/predictions?date=…&match=…) open the same day and
  // market the sender was looking at, and highlight the card they shared.
  const sharedMatchId = searchParams.get('match') || '';
  const [filter, setFilter] = useState<'all' | 'finished' | 'pending'>('all');
  // League chip picked from the "on the board" strip below the feed controls.
  const [selectedLeague, setSelectedLeague] = useState<string>('');
  const [selectedFederation, setSelectedFederation] = useState<string>('');
  const [selectedMarket, setSelectedMarket] = useState<string>(searchParams.get('market') || 'classic');
  const [selectedDate, setSelectedDate] = useState<string>(
    toIsoDate(searchParams.get('date') ?? undefined) || new Date().toISOString().split('T')[0]
  );
  const [filterOptions, setFilterOptions] = useState<PredictionFilterOptions>({
    sport: 'all',
    confidence: 'all',
    timeRange: undefined,
    sortBy: 'confidence',
    savedOnly: false,
  });

  const [livePredictions, setLivePredictions] = useState<PredictionT[]>([]);
  const [sureBetPreview, setSureBetPreview] = useState<Prediction[]>([]);
  const [sureBetPreviewLoading, setSureBetPreviewLoading] = useState(true);
  const [historyPreview, setHistoryPreview] = useState<NormalizedBetigoloResult[] | null>(null);
  const [historyPreviewLoading, setHistoryPreviewLoading] = useState(true);
  const [federations, setFederations] = useState<{ key: string; name: string }[]>([]);
  const [markets, setMarkets] = useState<{ key: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiFailed, setApiFailed] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [showApiResponse, setShowApiResponse] = useState(false);
  const [lastRawResponse, setLastRawResponse] = useState<any>(null);
  const [lastApiMeta, setLastApiMeta] = useState<{ endpoint: string; status?: number; proxy?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const isPremium = user?.plan === 'premium';
  const handleSureBetsLoaded = useCallback((predictions: Prediction[]) => {
    setSureBetPreview(predictions);
    setSureBetPreviewLoading(false);
  }, []);
  const handleHistoryLoaded = useCallback((predictions: NormalizedBetigoloResult[] | null) => {
    setHistoryPreview(predictions);
    setHistoryPreviewLoading(false);
  }, []);

  const fetchLive = async () => {
    setLoading(true);
    setApiFailed(false);
    setApiError(null);
    try {
      const [predsRes, fedsRes, mrktsRes] = await Promise.all([
        getPredictions({
          market: selectedMarket,
          iso_date: selectedDate,
          federation: selectedFederation || undefined,
        }),
        getFederations(),
        getMarkets(),
      ]);

      if (predsRes.data && predsRes.data.length > 0) {
        const normalized = predsRes.data.map((p: any, i: number) => normalizeApiPrediction(p, i));
        setLivePredictions(normalized);
        // ESPN crests/flags resolve a beat later — only apply if this fetch
        // is still the list on screen.
        void attachPredictionAssets(normalized).then((enriched) => {
          setLivePredictions((prev) => (prev === normalized ? enriched : prev));
        });
      } else {
        setApiFailed(true);
        if (predsRes.error) setApiError(predsRes.error);
        setLivePredictions([]);
      }

      if ((predsRes as any).rawResponse) {
        setLastRawResponse((predsRes as any).rawResponse);
        setLastApiMeta({
          endpoint: `predictions?market=${selectedMarket}&iso_date=${selectedDate}${selectedFederation ? `&federation=${selectedFederation}` : ''}`,
          // The browser goes through the `rapidapi` edge function now; the
          // old "cors-proxy" label described a retired path.
          proxy: 'supabase',
        });
      }

      if (fedsRes.data) {
        setFederations(
          fedsRes.data
            .map((f: any) => ({
              key: f.federation || f.key || f.name || '',
              name: f.name || f.federation || f.key || '',
            }))
            .filter((f: any) => f.key)
        );
      }
      if (mrktsRes.data) {
        setMarkets(
          mrktsRes.data
            .map((m: any) => ({
              key: m.market || m.key || m.name || '',
              name: m.name || m.market || m.key || '',
            }))
            .filter((m: any) => m.key)
        );
      }
    } catch (e: any) {
      setApiFailed(true);
      setApiError(e?.message || 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Leagues on today's board, biggest first. Counted from the unfiltered feed
   * so the chips don't collapse to whatever the other filters left behind —
   * a count that changes when you select it is worse than no count.
   */
  const leagueBoard = useMemo<{ name: string; count: number }[]>(() => {
    const counts = new Map<string, number>();
    for (const pred of livePredictions) {
      const name = (pred.league || '').trim();
      if (!name) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 10);
  }, [livePredictions]);

  const allPredictions = useMemo<PredictionT[]>(() => {
    let combined = [...livePredictions];

    if (filter === 'finished') combined = combined.filter(isFinishedPrediction);
    if (filter === 'pending') combined = combined.filter(isPendingPrediction);

    combined = combined.filter((pred) => {
      if (selectedLeague && (pred.league || '').trim() !== selectedLeague) return false;

      if (filterOptions.sport && filterOptions.sport !== 'all') {
        const predSport = (pred as any).sport || 'football';
        if (predSport !== filterOptions.sport) return false;
      }

      if (filterOptions.confidence && filterOptions.confidence !== 'all') {
        const confidence = pred.confidence || 0;
        if (filterOptions.confidence === 'high' && confidence < 70) return false;
        if (filterOptions.confidence === 'medium' && (confidence < 50 || confidence >= 70)) return false;
        if (filterOptions.confidence === 'low' && confidence >= 50) return false;
      }

      if (filterOptions.savedOnly && !savedPredictions.includes(pred.id)) {
        return false;
      }

      if (filterOptions.timeRange) {
        const t = startOfDay(new Date(pred.date));
        const today = startOfDay(new Date());
        const day = 86400000;
        if (filterOptions.timeRange === 'today' && t !== today) return false;
        if (filterOptions.timeRange === 'tomorrow' && t !== today + day) return false;
        if (filterOptions.timeRange === 'week' && (t < today || t > today + 7 * day)) return false;
      }

      return true;
    });

    if (filterOptions.sortBy === 'confidence') {
      combined.sort((a, b) => (b.confidence || 0) - (a.confidence || 0));
    } else if (filterOptions.sortBy === 'recent') {
      combined.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    } else if (filterOptions.sortBy === 'odds') {
      combined.sort((a, b) => {
        const oddsA = parseOddsNumber(a.odds, a.pickCode || a.prediction);
        const oddsB = parseOddsNumber(b.odds, b.pickCode || b.prediction);
        return oddsA - oddsB;
      });
    }

    return combined;
  }, [filter, livePredictions, filterOptions, savedPredictions, selectedLeague]);

  // A refetch can drop the league being viewed. Clear the chip rather than
  // leave the grid held empty by a filter the reader can no longer see.
  useEffect(() => {
    if (!selectedLeague) return;
    if (!leagueBoard.some((entry) => entry.name === selectedLeague)) setSelectedLeague('');
  }, [leagueBoard, selectedLeague]);

  const finishedCount = livePredictions.filter(isFinishedPrediction).length;
  const pendingCount = livePredictions.filter(isPendingPrediction).length;
  const avgConfidence =
    allPredictions.length > 0
      ? Math.round(allPredictions.reduce((s, p) => s + (p.confidence || 0), 0) / allPredictions.length)
      : 0;
  /**
   * Whether the Sure Bets section will have anything to show.
   *
   * It reports back through `onPredictionsLoaded`, so the board can tell the
   * difference between "this section is still loading" (show it — its own
   * skeletons are the honest placeholder) and "this section is actually empty"
   * (fall back to the board's empty state instead of a blank slot).
   */
  const sureBetsAvailable = sureBetPreviewLoading || sureBetPreview.length > 0;

  /**
   * The full Sure Bets section — heading, feed note, cards, loading skeletons.
   *
   * Rendered with this page's own cards so the premium lock, sharing and crest
   * behaviour stay identical to the picks above it.
   */
  const sureBetsSection = (
    <SureBetsSection
      existing={livePredictions}
      isPremium={isPremium}
      onUpgrade={() => navigate('/premium')}
      sharedMatchId={sharedMatchId}
      onPredictionsLoaded={handleSureBetsLoaded}
    />
  );

  const avgOdds =
    allPredictions.length > 0
      ? (
          allPredictions.reduce((s, p) => s + parseOddsNumber(p.odds, p.pickCode || p.prediction), 0) /
          allPredictions.length
        ).toFixed(2)
      : '—';

  const copyResponse = () => {
    if (!lastRawResponse) return;
    navigator.clipboard.writeText(JSON.stringify(lastRawResponse, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <>
      <PredictionsHero
        featured={livePredictions[0] ?? null}
        sureBets={sureBetPreview}
        sureBetsLoading={sureBetPreviewLoading}
        history={historyPreview}
        historyLoading={historyPreviewLoading}
        isPremium={isPremium}
        count={livePredictions.length}
        selectedDate={selectedDate}
        loading={loading}
        apiFailed={apiFailed}
      />
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        <PredictionTrustPanel />

        {/* Settled wins up top — the track record the picks below are judged by. */}
        <WonPredictionsTicker />

        {/* Design ported from the uploaded StatsTicker; every value is counted
            from the data this page already loaded — see the component. */}
        <PredictionStatsStrip
          showing={allPredictions.length}
          finished={finishedCount}
          pending={pendingCount}
          averageOdds={String(avgOdds)}
          averageConfidence={avgConfidence}
          leagues={leagueBoard.length}
        />

        <header id="prediction-board" className="scroll-mt-24 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="section-title text-xs text-accent">Picks</p>
            <h2 className="font-display mt-1 text-3xl font-semibold uppercase tracking-wide text-foreground sm:text-4xl">
              Prediction board
            </h2>
            <p className="mt-2 max-w-xl text-sm text-text-secondary">
              Finished matches are open to everyone. Pending picks stay locked until you upgrade — odds and confidence stay visible.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="#prediction-history"
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <Clock3 className="h-4 w-4" aria-hidden="true" />
              History predictions
            </a>
            <button
              type="button"
              onClick={fetchLive}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-accent-success/40 bg-accent-success/15 px-4 py-2 text-sm font-semibold text-accent-success disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Fetching…' : 'Fetch matches'}
            </button>
            {lastRawResponse && import.meta.env.DEV && (
              <button
                type="button"
                onClick={() => setShowApiResponse((s) => !s)}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${
                  showApiResponse
                    ? 'bg-accent text-background'
                    : 'border border-border bg-card text-foreground hover:bg-surface-raised'
                }`}
              >
                <Code className="h-4 w-4" />
                {showApiResponse ? 'Hide JSON' : 'Show API JSON'}
              </button>
            )}
          </div>
        </header>

      {showApiResponse && lastRawResponse && import.meta.env.DEV && (
        <div className="space-y-3 rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Code className="h-4 w-4 text-accent" />
                Live raw JSON
              </h3>
              <p className="mt-1 font-mono text-xs text-muted-foreground">
                GET /api/v2/predictions?market={selectedMarket}&iso_date={selectedDate}
                {selectedFederation && `&federation=${selectedFederation}`}
              </p>
              <div className="mt-1.5 flex gap-2">
                <span className="rounded bg-accent/20 px-2 py-1 text-[11px] text-accent">Live API</span>
                <span className="text-[11px] text-muted-foreground">{lastApiMeta?.proxy || 'cors-proxy'}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={copyResponse}
              className="h-8 rounded-lg border border-border bg-surface px-3 py-1 text-xs text-foreground hover:bg-surface-raised"
            >
              {copied ? (
                <>
                  <Check className="mr-1 inline h-3.5 w-3.5 text-accent-success" /> Copied
                </>
              ) : (
                <>
                  <Copy className="mr-1 inline h-3.5 w-3.5" /> Copy JSON
                </>
              )}
            </button>
          </div>
          <div className="max-h-[420px] overflow-auto rounded-lg bg-background-deep p-4 font-mono text-[11px] leading-relaxed text-accent-success">
            <pre className="whitespace-pre-wrap break-all">{JSON.stringify(lastRawResponse, null, 2)}</pre>
          </div>
        </div>
      )}

      <PredictionFilters options={filterOptions} onChange={setFilterOptions} showAdvanced={true} />

      <div className="flex flex-wrap items-center gap-2">
        <Filter className="h-4 w-4 text-muted-foreground" />
        {[
          { id: 'all' as const, label: 'All matches', count: livePredictions.length },
          { id: 'finished' as const, label: 'Finished', count: finishedCount },
          { id: 'pending' as const, label: 'Pending', count: pendingCount },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${
              filter === f.id
                ? 'bg-accent text-background'
                : 'border border-border bg-card text-foreground hover:bg-surface-raised'
            }`}
          >
            {f.label}
            <span>({f.count})</span>
          </button>
        ))}
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Calendar className="h-3.5 w-3.5" /> Date
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent/50"
            />
          </div>
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Globe2 className="h-3.5 w-3.5" /> Federation
            </label>
            <select
              value={selectedFederation}
              onChange={(e) => setSelectedFederation(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent/50"
            >
              <option value="">All federations</option>
              {federations.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.name || f.key}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Target className="h-3.5 w-3.5" /> Market
            </label>
            <select
              value={selectedMarket}
              onChange={(e) => setSelectedMarket(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent/50"
            >
              {markets.length > 0 ? (
                markets.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.name || m.key}
                  </option>
                ))
              ) : (
                <>
                  <option value="classic">Classic</option>
                  <option value="over_25">Over 2.5 Goals</option>
                  <option value="over_35">Over 3.5 Goals</option>
                  <option value="btts">BTTS</option>
                  <option value="home_win">Home Win</option>
                  <option value="away_win">Away Win</option>
                </>
              )}
            </select>
          </div>
        </div>
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={fetchLive}
            disabled={loading}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-background disabled:opacity-50"
          >
            {loading ? 'Fetching…' : 'Fetch matches'}
          </button>
        </div>
      </div>

      <div
        className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${
          apiFailed
            ? 'border-premium/30 bg-premium/10 text-premium'
            : 'border-accent-success/30 bg-accent-success/10 text-accent-success'
        }`}
      >
        {apiFailed ? (
          <>
            <WifiOff className="h-4 w-4 shrink-0" /> Could not reach live API
            {apiError ? `: ${apiError}` : ''}. Use Fetch matches to try again.
          </>
        ) : (
          <>
            <Wifi className="h-4 w-4 shrink-0" /> {livePredictions.length} matches loaded for {selectedDate}.
          </>
        )}
      </div>

      {!isPremium && pendingCount > 0 && (
        <div className="flex flex-col items-center justify-between gap-3 rounded-lg border border-premium/30 bg-card p-4 sm:flex-row">
          <div>
            <p className="font-semibold text-foreground">Pending picks are locked</p>
            <p className="text-sm text-muted-foreground">
              Teams, odds, and confidence stay visible. Upgrade to reveal the selection before kick-off.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/premium')}
            className="whitespace-nowrap rounded-lg bg-premium px-4 py-2 font-semibold text-background hover:opacity-90"
          >
            Unlock Premium
          </button>
        </div>
      )}

      {/* Which leagues are actually on the feed, with honest counts. Built from
          the unfiltered list, so a chip keeps its count while selected; picking
          one narrows the grid and clicking it again clears the filter. */}
      {leagueBoard.length > 1 && (
        <div
          role="group"
          aria-label="Leagues on the board"
          className="space-y-2 rounded-lg border border-border bg-card p-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" /> On the board
            </p>
            <p className="text-[11px] text-muted-foreground">
              {livePredictions.length} {livePredictions.length === 1 ? 'pick' : 'picks'} across{' '}
              {leagueBoard.length} {leagueBoard.length === 1 ? 'league' : 'leagues'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedLeague('')}
              aria-pressed={!selectedLeague}
              aria-label={`All leagues — ${livePredictions.length} ${
                livePredictions.length === 1 ? 'pick' : 'picks'
              }`}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                !selectedLeague
                  ? 'bg-accent text-background'
                  : 'border border-border bg-surface text-foreground hover:bg-surface-raised'
              }`}
            >
              All leagues
              <span className="tabular-nums opacity-70">{livePredictions.length}</span>
            </button>
            {leagueBoard.map(({ name, count }) => {
              const active = selectedLeague === name;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setSelectedLeague(active ? '' : name)}
                  aria-pressed={active}
                  aria-label={`${name} — ${count} ${count === 1 ? 'pick' : 'picks'}`}
                  title={`${name} — ${count} ${count === 1 ? 'pick' : 'picks'}`}
                  className={`inline-flex max-w-full items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-accent text-background'
                      : 'border border-border bg-surface text-foreground hover:bg-surface-raised'
                  }`}
                >
                  <span className="truncate">{name}</span>
                  <span className="tabular-nums opacity-70">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {loading && allPredictions.length === 0 ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-live="polite">
          <p className="sr-only">Loading predictions…</p>
          {Array.from({ length: 6 }).map((_, i) => (
            <PredictionCardSkeleton key={i} />
          ))}
        </div>
      ) : allPredictions.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {allPredictions.map((pred, idx) => (
            <PredictionCard
              key={`${pred.id}-${idx}`}
              prediction={pred}
              forceLocked={!isPremium && isPendingPrediction(pred)}
              onUpgrade={() => navigate('/premium')}
              highlighted={!!sharedMatchId && pred.id === sharedMatchId}
            />
          ))}
        </div>
      ) : sureBetsAvailable ? (
        <div className="space-y-4" data-testid="board-sure-bets">
          {/*
           * The board is empty for this date/filter, so the section below it
           * carries the page: today's Sure Bets, with their own heading, feed
           * note and cards. A "no matches found" panel in that space would be
           * a dead end on a page that does have picks to offer — the empty
           * state is only honest when both feeds are empty.
           */}
          {apiFailed && (
            <p
              role="status"
              className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-text-secondary"
            >
              The live predictions feed is unreachable, so these are today&rsquo;s Sure Bets
              instead. Fetch matches to retry the date query.
            </p>
          )}
          {sureBetsSection}
        </div>
      ) : (
        <Card>
          <CardContent className="p-12 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-border bg-surface">
              <Filter className="h-8 w-8 text-muted-foreground" />
            </div>
            <h3 className="mb-1 font-semibold text-foreground">No matches found</h3>
            <p className="mb-4 text-sm text-muted-foreground">
              {apiFailed
                ? 'The live API is currently unreachable. Click Fetch matches to retry.'
                : 'Try another date, federation, or market, then fetch again.'}
            </p>
            <Button size="sm" onClick={fetchLive} disabled={loading}>
              Fetch matches
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Fixtures with published prices. Independent of the prediction feed,
          so the page still lists real matches with real odds when the
          prediction provider is out of quota. */}
      <OddsMatchBoard />

      {/* The jackpot slate: thirteen priced football fixtures, numbered the way
          a jackpot slip is. Built from the odds feed, so it appears whenever
          the site has prices and never invents a leg. */}
      <StoredJackpotBoard />
      <JackpotBoard />

      {/* The ported tips card, wired to this page: it loads its own feed
          (`sureBetsPredictions`, falling back to the football feed) and renders
          the card section alone. The ticker, spotlight, daily game and results
          table stay on /sure-bets, where the whole board lives. */}
      <Suspense fallback={null}>
        <TipsBoard sections={['tips']} />
      </Suspense>

      {/* The Sure Bets feed lives in ONE place on the page and moves with the
          board: it fills the board slot when the date query comes back empty,
          and sits below the odds board when there are picks above it. Two
          copies would duplicate both the cards and the section heading. */}
      {allPredictions.length > 0 ? sureBetsSection : null}

      <PredictionHistory onPredictionsLoaded={handleHistoryLoaded} />
      </div>
    </>
  );
}
