import { useEffect, useMemo, useState } from 'react';
import { MOCK_PREDICTIONS } from '../data/mockData';
import { PredictionCard } from '../components/predictions/PredictionCard';
import { PredictionFilters, PredictionFilterOptions } from '../components/PredictionFilters';
import { Button, Card, CardContent, Badge } from '../components/ui';
import { getPredictions, getFederations, getMarkets, normalizeApiPrediction } from '../services/footballApi';
import { RefreshCw, WifiOff, Wifi, Calendar, Globe2, Filter, Target, Code, Copy, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router';
import { useSavedPredictions } from '../hooks/useSavedPredictions';
import { parseOddsNumber } from '../utils/formatOdds';

type PredictionT = typeof MOCK_PREDICTIONS[number] & {
  source?: 'mock' | 'live-api';
  federation?: string;
  market?: string;
  status?: string;
};

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
}

export function PredictionsList() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { savedPredictions } = useSavedPredictions();
  const [filter, setFilter] = useState<'all' | 'free' | 'premium' | 'live'>('all');
  const [selectedFederation, setSelectedFederation] = useState<string>('');
  const [selectedMarket, setSelectedMarket] = useState<string>('classic');
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [filterOptions, setFilterOptions] = useState<PredictionFilterOptions>({
    sport: 'all',
    confidence: 'all',
    timeRange: undefined,
    sortBy: 'confidence',
    savedOnly: false,
  });

  const [livePredictions, setLivePredictions] = useState<PredictionT[]>([]);
  const [federations, setFederations] = useState<{ key: string; name: string }[]>([]);
  const [markets, setMarkets] = useState<{ key: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiFailed, setApiFailed] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [liveCount, setLiveCount] = useState(0);

  const [showApiResponse, setShowApiResponse] = useState(false);
  const [lastRawResponse, setLastRawResponse] = useState<any>(null);
  const [lastApiMeta, setLastApiMeta] = useState<{ endpoint: string; status?: number; proxy?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchLive = async () => {
    if (user?.plan !== 'premium') return;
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
        setLiveCount(normalized.length);
      } else {
        setApiFailed(true);
        if (predsRes.error) setApiError(predsRes.error);
        setLivePredictions([]);
        setLiveCount(0);
      }

      if ((predsRes as any).rawResponse) {
        setLastRawResponse((predsRes as any).rawResponse);
        setLastApiMeta({
          endpoint: `predictions?market=${selectedMarket}&iso_date=${selectedDate}${selectedFederation ? `&federation=${selectedFederation}` : ''}`,
          proxy: 'cors-proxy',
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
  }, [user?.plan]);

  const mockPredictions: PredictionT[] = useMemo(
    () => MOCK_PREDICTIONS.map((p) => ({ ...p, source: 'mock' as const })),
    []
  );

  const allPredictions = useMemo<PredictionT[]>(() => {
    let combined: PredictionT[] = [];

    if (filter === 'live') {
      combined = livePredictions;
    } else if (filter === 'premium') {
      combined = [...livePredictions, ...mockPredictions.filter((p) => p.isPremium)];
    } else if (filter === 'free') {
      combined = mockPredictions.filter((p) => !p.isPremium);
    } else {
      combined = [...livePredictions, ...mockPredictions];
    }

    combined = combined.filter((pred) => {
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
        const oddsA = parseOddsNumber(a.odds, a.prediction);
        const oddsB = parseOddsNumber(b.odds, b.prediction);
        return oddsA - oddsB;
      });
    }

    return combined;
  }, [filter, livePredictions, mockPredictions, filterOptions, savedPredictions]);

  const canSeeLive = user?.plan === 'premium';
  const freeCount = mockPredictions.filter((p) => !p.isPremium).length;
  const premiumCount = mockPredictions.filter((p) => p.isPremium).length + liveCount;
  const avgConfidence =
    allPredictions.length > 0
      ? Math.round(allPredictions.reduce((s, p) => s + (p.confidence || 0), 0) / allPredictions.length)
      : 0;

  const copyResponse = () => {
    if (!lastRawResponse) return;
    navigator.clipboard.writeText(JSON.stringify(lastRawResponse, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="section-title text-xs text-accent">Picks</p>
          <h1 className="font-display mt-1 text-3xl font-semibold uppercase tracking-wide text-foreground sm:text-4xl">
            Predictions
          </h1>
          <p className="mt-2 max-w-xl text-sm text-text-secondary">
            {canSeeLive
              ? `${liveCount} live API picks loaded. Filter by market, federation, and confidence.`
              : 'Free results are visible. Upgrade to Premium for upcoming picks and live API feeds.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fetchLive}
            disabled={loading || !canSeeLive}
            className="inline-flex items-center gap-2 rounded-lg border border-accent-success/40 bg-accent-success/15 px-4 py-2 text-sm font-semibold text-accent-success disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Loading…' : 'Refresh'}
          </button>
          {lastRawResponse && canSeeLive && (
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

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Showing', value: String(allPredictions.length) },
          { label: 'Live API', value: String(liveCount) },
          { label: 'Free picks', value: String(freeCount) },
          { label: 'Avg confidence', value: `${avgConfidence}%` },
        ].map((stat) => (
          <div key={stat.label} className="rounded-lg border border-border bg-card px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{stat.label}</p>
            <p className="font-display mt-1 text-xl font-semibold tabular-nums text-foreground">{stat.value}</p>
          </div>
        ))}
      </div>

      {showApiResponse && lastRawResponse && (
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
          { id: 'all' as const, label: 'All picks', count: allPredictions.length },
          { id: 'free' as const, label: 'Free', count: freeCount },
          { id: 'premium' as const, label: 'Premium', count: premiumCount },
          { id: 'live' as const, label: 'Live API', count: liveCount, premiumOnly: true },
        ].map((f) => {
          const isLocked = Boolean(f.premiumOnly && !canSeeLive);
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => !isLocked && setFilter(f.id)}
              disabled={isLocked}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${
                filter === f.id
                  ? 'bg-accent text-background'
                  : isLocked
                    ? 'cursor-not-allowed border border-border bg-surface text-muted-foreground opacity-60'
                    : 'border border-border bg-card text-foreground hover:bg-surface-raised'
              }`}
            >
              {f.label}
              {!isLocked && <span>({f.count})</span>}
              {isLocked && <span className="ml-1 text-premium">Locked</span>}
            </button>
          );
        })}
      </div>

      {(filter === 'live' || filter === 'all' || filter === 'premium') && canSeeLive && (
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
              {loading ? 'Loading…' : 'Apply filters'}
            </button>
          </div>
        </div>
      )}

      {canSeeLive && (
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
              {apiError ? `: ${apiError}` : ''}. Showing cached/mock premium predictions below.
            </>
          ) : (
            <>
              <Wifi className="h-4 w-4 shrink-0" /> Connected · {liveCount} live predictions for {selectedDate}.
            </>
          )}
        </div>
      )}

      {!canSeeLive && filter === 'all' && (
        <div className="flex flex-col items-center justify-between gap-3 rounded-lg border border-premium/30 bg-card p-4 sm:flex-row">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-premium text-background">
              <Wifi className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-foreground">Live API predictions locked</p>
              <p className="text-sm text-muted-foreground">
                Upgrade to Premium for real-time picks plus federation and market filters.
              </p>
            </div>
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

      {loading && allPredictions.length === 0 ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-64 rounded-lg border border-border bg-card" />
          ))}
        </div>
      ) : allPredictions.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {allPredictions.map((pred, idx) => (
            <div key={`${pred.id}-${idx}`} className="relative">
              {pred.source === 'live-api' && (
                <div className="absolute -right-2 -top-2 z-10">
                  <Badge variant="premium" className="shadow-sm">
                    Live API
                  </Badge>
                </div>
              )}
              <PredictionCard
                prediction={pred}
                forceLocked={!canSeeLive && new Date(pred.date).getTime() > Date.now()}
                onUpgrade={() => navigate('/premium')}
              />
            </div>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-12 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-border bg-surface">
              <Filter className="h-8 w-8 text-muted-foreground" />
            </div>
            <h3 className="mb-1 font-semibold text-foreground">No predictions found</h3>
            <p className="mb-4 text-sm text-muted-foreground">
              {filter === 'live' && canSeeLive
                ? apiFailed
                  ? 'The live API is currently unreachable from this browser. Please try refreshing, or check your filters.'
                  : 'No live predictions match your selected filters. Try a different date or federation.'
                : 'Try adjusting your filters.'}
            </p>
            <Button
              size="sm"
              onClick={() => {
                setFilter('all');
                setSelectedFederation('');
              }}
            >
              Reset filters
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
