import { useState, useEffect, useCallback } from 'react';
import { getPreviousResults, normalizeBetigoloResult, type BetigoloResult } from '../services/betigoloApi';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router';
import { Button, Card, CardContent, Badge } from './ui';
import {
  TrendingUp, CheckCircle2, XCircle, BarChart3, Filter,
  ChevronLeft, ChevronRight, RefreshCw, Wifi, WifiOff,
  Copy, Check, Server, Globe, Database, FileJson, AlertTriangle,
  ShieldCheck, Target, Clock, LayoutGrid, Table2
} from 'lucide-react';

interface ResultDisplay {
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  date: string;
  homeScore: number;
  awayScore: number;
  prediction: string;
  odds: string;
  outcome: 'win' | 'loss' | 'push';
  profit: string;
  /** `null` when the feed published no price — the row is then unpriced. */
  profitNum: number | null;
  goalDiff: number;
  goalDiffStr: string;
  resultType: 'H' | 'D' | 'A';
  confidence: number;
  isPremium: boolean;
  source: 'mock' | 'betigolo-api';
}

const EMPTY: ResultDisplay[] = [];

type Section = 'slideshow' | 'table' | 'raw_api';
type OutcomeFilter = 'all' | 'win' | 'loss';

function teamInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 3).toUpperCase();
}

function OutcomePill({ outcome }: { outcome: ResultDisplay['outcome'] }) {
  const win = outcome === 'win';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
        win
          ? 'border-accent-success/30 bg-accent-success/10 text-accent-success'
          : outcome === 'push'
            ? 'border-border bg-surface-raised text-muted-foreground'
            : 'border-destructive/30 bg-destructive/10 text-destructive'
      }`}
    >
      {win ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
      {outcome}
    </span>
  );
}

function FilterPills({
  filter,
  onChange,
  winLabel,
  lossLabel,
}: {
  filter: OutcomeFilter;
  onChange: (id: OutcomeFilter) => void;
  winLabel: string;
  lossLabel: string;
}) {
  const options: Array<{ id: OutcomeFilter; label: string }> = [
    { id: 'all', label: 'All results' },
    { id: 'win', label: winLabel },
    { id: 'loss', label: lossLabel },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Filter className="h-4 w-4 text-muted-foreground" aria-hidden />
      {options.map((f) => (
        <button
          key={f.id}
          type="button"
          onClick={() => onChange(f.id)}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            filter === f.id
              ? 'bg-accent text-background'
              : 'border border-border bg-surface text-muted-foreground hover:bg-surface-raised hover:text-foreground'
          }`}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

export function SlideResults() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [slide, setSlide] = useState(0);
  const [filter, setFilter] = useState<OutcomeFilter>('all');
  const [activeSection, setActiveSection] = useState<Section>('slideshow');

  const [results, setResults] = useState<ResultDisplay[]>(EMPTY);
  const [rawResponse, setRawResponse] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fetched, setFetched] = useState(false);
  const [copied, setCopied] = useState(false);
  const [debug, setDebug] = useState<any>(null);

  const doFetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getPreviousResults();
      setRawResponse(res.rawResponse);
      setDebug(res.debug);

      if (res.data && res.data.length > 0) {
        const normalized = res.data.map((r: BetigoloResult, i: number) => {
          const n = normalizeBetigoloResult(r, i);
          return {
            id: n.id,
            homeTeam: n.homeTeam,
            awayTeam: n.awayTeam,
            league: n.league,
            date: n.date,
            homeScore: n.homeScore,
            awayScore: n.awayScore,
            prediction: n.prediction,
            odds: n.odds,
            outcome: n.outcome,
            profit: n.profit,
            // Kept as-is: `null` means the feed published no price, and the fallback
            // that used to run here priced a loss at -1 on a bet that never existed.
            profitNum: n.profitNum,
            goalDiff: (n as any).goalDiff ?? n.homeScore - n.awayScore,
            goalDiffStr: (n as any).goalDiffStr ?? String(n.homeScore - n.awayScore),
            resultType: (n as any).resultType ?? (n.homeScore > n.awayScore ? 'H' : n.awayScore > n.homeScore ? 'A' : 'D'),
            confidence: n.confidence,
            isPremium: n.isPremium,
            source: 'betigolo-api' as const,
          };
        });
        setResults(normalized);
      } else {
        setError(res.error || 'No data returned from API');
      }
      setFetched(true);
    } catch (e: any) {
      setError(e?.message || 'Unknown error');
      setFetched(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!fetched) doFetch();
  }, [doFetch]);

  const filteredResults = results.filter((r) => {
    if (filter === 'win') return r.outcome === 'win';
    if (filter === 'loss') return r.outcome === 'loss';
    return true;
  });

  const totalWins = results.filter((r) => r.outcome === 'win').length;
  const totalLosses = results.filter((r) => r.outcome === 'loss').length;
  const winRate = results.length > 0 ? Math.round((totalWins / results.length) * 100) : 0;
  const totalProfit = results.reduce((s, r) => {
    const val = parseFloat(r.profit);
    return s + (isNaN(val) ? 0 : val);
  }, 0);

  const current = filteredResults[slide] || filteredResults[0];

  const prev = () => setSlide((s) => (s - 1 + filteredResults.length) % filteredResults.length);
  const next = () => setSlide((s) => (s + 1) % filteredResults.length);

  const applyFilter = (id: OutcomeFilter) => {
    setFilter(id);
    setSlide(0);
  };

  useEffect(() => {
    if (activeSection !== 'slideshow') return;
    const timer = setInterval(() => {
      setSlide((s) => (s + 1) % Math.max(filteredResults.length, 1));
    }, 3800);
    return () => clearInterval(timer);
  }, [filteredResults.length, activeSection]);

  const copyJson = () => {
    if (!rawResponse) return;
    navigator.clipboard.writeText(JSON.stringify(rawResponse, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const jsonSize = rawResponse ? new Blob([JSON.stringify(rawResponse)]).size : 0;
  const jsonSizeKb = jsonSize ? (jsonSize / 1024).toFixed(1) : '0';
  const isConnected = fetched && !error && results.length > 0;
  const sourceLabel = results[0]?.source === 'betigolo-api' ? 'BetiGolo API' : 'prediction data';

  const viewTabs: Array<{ id: Section; label: string; icon: typeof LayoutGrid }> = [
    { id: 'slideshow', label: 'Scoreboard', icon: LayoutGrid },
    { id: 'table', label: 'Full table', icon: Table2 },
    { id: 'raw_api', label: 'API response', icon: FileJson },
  ];

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="section-title text-xs text-accent">Performance</p>
          <h1 className="font-display mt-1 text-3xl font-semibold uppercase tracking-wide text-foreground sm:text-4xl">
            Results
          </h1>
          <p className="mt-2 max-w-xl text-sm text-text-secondary">
            {isConnected
              ? `${results.length} settled ${results.length === 1 ? 'pick' : 'picks'} from ${sourceLabel}`
              : 'Settled prediction results and profit & loss'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Results views"
          className="flex w-full gap-1 overflow-x-auto rounded-lg border border-border bg-surface p-1 sm:w-auto"
        >
          {viewTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeSection === tab.id}
              onClick={() => setActiveSection(tab.id)}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:flex-none ${
                activeSection === tab.id
                  ? 'bg-accent text-background'
                  : 'text-text-secondary hover:bg-surface-raised hover:text-foreground'
              }`}
            >
              <tab.icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="premium"
          size="sm"
          onClick={doFetch}
          disabled={loading}
          className="flex items-center gap-2"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Fetching…' : 'Refresh results'}
        </Button>

        {isConnected && (
          <div className="inline-flex items-center gap-2 rounded-full border border-accent-success/30 bg-accent-success/10 px-3 py-1.5 text-sm text-accent-success">
            <Wifi className="h-4 w-4" />
            Connected · {results.length} results · {winRate}% win rate
          </div>
        )}

        {fetched && !isConnected && !loading && (
          <div className="inline-flex items-center gap-2 rounded-full border border-premium/30 bg-premium/10 px-3 py-1.5 text-sm text-premium">
            <WifiOff className="h-4 w-4" />
            {error || 'No results found'}
          </div>
        )}
      </div>

      {activeSection !== 'raw_api' && results.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: 'Win rate', value: `${winRate}%`, icon: BarChart3 },
            { label: 'Wins', value: String(totalWins), icon: CheckCircle2 },
            { label: 'Losses', value: String(totalLosses), icon: XCircle },
            {
              label: 'Net P/L',
              value: `${totalProfit >= 0 ? '+' : ''}${totalProfit.toFixed(2)}u`,
              icon: TrendingUp,
            },
          ].map((stat) => (
            <Card key={stat.label} className="border-border bg-card">
              <CardContent className="flex items-center gap-3 p-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface-raised">
                  <stat.icon className="h-5 w-5 text-accent" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {stat.label}
                  </p>
                  <p className="font-display text-xl font-semibold tabular-nums text-foreground">
                    {stat.value}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {fetched && !loading && results.length === 0 && (
        <Card className="border-dashed">
          <CardContent className="space-y-3 p-10 text-center">
            <Server className="mx-auto h-10 w-10 text-muted-foreground" />
            <p className="font-semibold text-muted-foreground">{error || 'No results loaded from API'}</p>
            <Button variant="premium" size="sm" onClick={doFetch}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Retry fetch
            </Button>
          </CardContent>
        </Card>
      )}

      {activeSection === 'slideshow' && results.length > 0 && (
        <div className="space-y-4">
          <FilterPills filter={filter} onChange={applyFilter} winLabel="Wins" lossLabel="Losses" />

          {current && (
            <div className="relative">
              <Card
                className={`overflow-hidden border ${
                  current.outcome === 'win' ? 'border-accent-success/40' : 'border-destructive/40'
                }`}
              >
                <div className="flex items-center gap-2 border-b border-border bg-surface-raised px-5 py-3 text-sm font-semibold">
                  <OutcomePill outcome={current.outcome} />
                  <span className="text-muted-foreground">{current.league}</span>
                  {import.meta.env.DEV && (
                    <Badge variant="premium" className="ml-1">
                      {current.source.toUpperCase()}
                    </Badge>
                  )}
                  <span className="ml-auto inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    {current.date}
                  </span>
                </div>

                <CardContent className="p-6 sm:p-8">
                  <div className="mb-8 flex items-center justify-between gap-3">
                    <div className="flex flex-1 flex-col items-center gap-2">
                      <div className="flex h-16 w-16 items-center justify-center rounded-full border border-border bg-surface-raised font-display text-lg font-semibold text-foreground">
                        {teamInitials(current.homeTeam)}
                      </div>
                      <span className="max-w-[9rem] text-center text-sm font-semibold leading-tight">
                        {current.homeTeam}
                      </span>
                    </div>

                    <div className="px-2 text-center sm:px-6">
                      <div className="font-display text-4xl font-bold tabular-nums tracking-tight sm:text-5xl">
                        <span
                          className={
                            current.homeScore > current.awayScore
                              ? 'text-foreground'
                              : 'text-muted-foreground'
                          }
                        >
                          {current.homeScore}
                        </span>
                        <span className="mx-2 text-muted-foreground">–</span>
                        <span
                          className={
                            current.awayScore > current.homeScore
                              ? 'text-foreground'
                              : 'text-muted-foreground'
                          }
                        >
                          {current.awayScore}
                        </span>
                      </div>
                      <p className="mt-2 text-[11px] uppercase tracking-widest text-muted-foreground">
                        Full time
                      </p>
                    </div>

                    <div className="flex flex-1 flex-col items-center gap-2">
                      <div className="flex h-16 w-16 items-center justify-center rounded-full border border-border bg-surface-raised font-display text-lg font-semibold text-foreground">
                        {teamInitials(current.awayTeam)}
                      </div>
                      <span className="max-w-[9rem] text-center text-sm font-semibold leading-tight">
                        {current.awayTeam}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 border-t border-border pt-5">
                    <div className="text-center">
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-accent">
                        Pick
                      </p>
                      <p className="rounded-md border border-border px-2 py-1 text-sm font-semibold">
                        {current.prediction}
                      </p>
                    </div>
                    <div className="text-center">
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Odds
                      </p>
                      <p className="font-display text-lg font-semibold tabular-nums">{current.odds}</p>
                    </div>
                    <div className="text-center">
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        P/L
                      </p>
                      <p
                        className={`font-display text-lg font-semibold tabular-nums ${
                          current.outcome === 'win' ? 'text-accent-success' : 'text-destructive'
                        }`}
                      >
                        {current.profit}u
                      </p>
                    </div>
                  </div>

                  <div className="mt-6 flex items-center justify-center gap-1.5">
                    {filteredResults.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        aria-label={`Show result ${i + 1}`}
                        onClick={() => setSlide(i)}
                        className={`rounded-full transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                          i === slide ? 'h-2 w-6 bg-accent' : 'h-2 w-2 bg-muted-foreground/40'
                        }`}
                      />
                    ))}
                  </div>
                </CardContent>
              </Card>

              <button
                type="button"
                onClick={prev}
                aria-label="Previous result"
                className="absolute left-0 top-1/2 hidden h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card shadow-sm hover:bg-surface-raised sm:flex"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={next}
                aria-label="Next result"
                className="absolute right-0 top-1/2 hidden h-9 w-9 translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card shadow-sm hover:bg-surface-raised sm:flex"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {activeSection === 'table' && (
        <>
          <FilterPills
            filter={filter}
            onChange={applyFilter}
            winLabel="Wins only"
            lossLabel="Losses only"
          />
          {filter !== 'all' && (
            <p className="text-xs text-muted-foreground">
              {filteredResults.length} match{filteredResults.length !== 1 ? 'es' : ''} found
            </p>
          )}
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-surface-raised/60">
                    {[
                      { h: 'Match', a: 'left' },
                      { h: 'League', a: 'left' },
                      { h: 'Pick', a: 'left' },
                      { h: 'Score', a: 'center' },
                      { h: 'GD', a: 'center' },
                      { h: 'H/A', a: 'center' },
                      { h: 'Odds', a: 'center' },
                      { h: 'P/L', a: 'center' },
                      { h: 'Result', a: 'center' },
                    ].map((col) => (
                      <th
                        key={col.h}
                        className={`${col.a === 'center' ? 'text-center' : 'text-left'} px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground`}
                      >
                        {col.h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredResults.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                        {loading
                          ? 'Loading...'
                          : results.length === 0
                            ? 'No results loaded. Click “Refresh results”.'
                            : 'No matches match the current filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredResults.map((r) => (
                      <tr key={r.id} className="transition-colors hover:bg-surface-raised/40">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground">{r.homeTeam}</span>
                            <span className="text-muted-foreground">vs</span>
                            <span className="font-semibold text-foreground">{r.awayTeam}</span>
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">{r.date}</div>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{r.league}</td>
                        <td className="px-4 py-3">
                          <span className="font-medium text-foreground">{r.prediction}</span>
                          {import.meta.env.DEV && (
                            <Badge variant="premium" className="ml-2 text-[10px]">
                              {r.source.toUpperCase()}
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center font-display font-bold tabular-nums text-foreground">
                          {r.homeScore} – {r.awayScore}
                        </td>
                        <td
                          className={`px-4 py-3 text-center font-bold tabular-nums ${
                            r.goalDiff > 0
                              ? 'text-accent-success'
                              : r.goalDiff < 0
                                ? 'text-destructive'
                                : 'text-muted-foreground'
                          }`}
                        >
                          {r.goalDiffStr}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-flex h-6 w-7 items-center justify-center rounded-md text-xs font-black ${
                              r.resultType === 'H'
                                ? 'bg-accent-success/15 text-accent-success'
                                : r.resultType === 'A'
                                  ? 'bg-destructive/15 text-destructive'
                                  : 'bg-surface-raised text-muted-foreground'
                            }`}
                          >
                            {r.resultType}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center tabular-nums text-foreground">{r.odds}</td>
                        <td
                          className={`px-4 py-3 text-center font-semibold tabular-nums ${
                            r.outcome === 'win' ? 'text-accent-success' : 'text-destructive'
                          }`}
                        >
                          <span className="font-bold">{r.profit}u</span>
                          <div className="text-[10px] opacity-70">
                            {/* Unpriced rows carry no stake, so there is no second
                                line to print rather than a re-derived one. */}
                            {r.profitNum == null
                              ? 'no published price'
                              : r.outcome === 'win'
                                ? `+${r.profitNum.toFixed(2)}u`
                                : `-${Math.abs(r.profitNum).toFixed(2)}u staked`}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <OutcomePill outcome={r.outcome} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {results.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
                <span>
                  {filteredResults.length} of {results.length} shown · {totalWins}W / {totalLosses}L · {winRate}%
                  win rate
                  {filter !== 'all' && (
                    <span className="ml-2 text-accent">
                      (filtered: {filter === 'win' ? 'wins only' : 'losses only'})
                    </span>
                  )}
                </span>
                <span>
                  Avg profit:{' '}
                  <span
                    className={`font-bold tabular-nums ${
                      totalProfit / results.length >= 0 ? 'text-accent-success' : 'text-destructive'
                    }`}
                  >
                    {totalProfit / results.length >= 0 ? '+' : ''}
                    {(totalProfit / results.length).toFixed(2)}u
                  </span>
                  {' · '}Net P/L:{' '}
                  <span
                    className={`font-bold tabular-nums ${
                      totalProfit >= 0 ? 'text-accent-success' : 'text-destructive'
                    }`}
                  >
                    {totalProfit >= 0 ? '+' : ''}
                    {totalProfit.toFixed(2)}u
                  </span>
                </span>
              </div>
            )}
          </Card>
        </>
      )}

      {activeSection === 'raw_api' && (
        <Card>
          <CardContent className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-background">
                  <FileJson className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-foreground">API response inspector</h2>
                  <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                    GET https://betigolo-predictions.p.rapidapi.com/sample
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                {rawResponse && (
                  <Button size="sm" variant="outline" onClick={copyJson} className="h-8 text-xs">
                    {copied ? (
                      <>
                        <Check className="mr-1.5 h-3.5 w-3.5 text-accent-success" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="mr-1.5 h-3.5 w-3.5" />
                        Copy JSON
                      </>
                    )}
                  </Button>
                )}
                <Button size="sm" onClick={doFetch} disabled={loading}>
                  <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  {loading ? 'Fetching…' : 'Re-fetch'}
                </Button>
              </div>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-3 text-[11px] sm:grid-cols-4">
              {[
                { label: 'Host', icon: Globe, value: 'betigolo-predictions.p.rapidapi.com' },
                { label: 'Endpoint', icon: Server, value: '/sample' },
                { label: 'Method', icon: Database, value: 'GET' },
                { label: 'Auth', icon: ShieldCheck, value: 'x-rapidapi-key' },
              ].map((m) => (
                <div key={m.label} className="rounded-lg border border-border bg-surface px-3 py-2">
                  <div className="flex items-center gap-1 font-semibold uppercase tracking-wider text-muted-foreground">
                    <m.icon className="h-3 w-3" />
                    {m.label}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-foreground">{m.value}</div>
                </div>
              ))}
            </div>

            {loading && (
              <div className="rounded-lg border border-border bg-surface py-14 text-center">
                <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-accent" />
                <p className="text-sm font-medium text-foreground">Fetching from BetiGolo API…</p>
              </div>
            )}

            {!loading && rawResponse && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${
                      results.length > 0
                        ? 'bg-accent-success/10 text-accent-success'
                        : 'bg-premium/10 text-premium'
                    }`}
                  >
                    {results.length > 0 ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <AlertTriangle className="h-3 w-3" />
                    )}
                    {results.length > 0 ? 'OK' : 'Partial'}
                  </span>
                  <span className="text-muted-foreground">Size: {jsonSizeKb} KB</span>
                  <span className="text-muted-foreground">·</span>
                  <span className="text-muted-foreground">
                    {Array.isArray(rawResponse)
                      ? `${rawResponse.length} items`
                      : typeof rawResponse === 'object'
                        ? 'Object'
                        : 'response'}
                  </span>
                  {debug?.proxy && (
                    <>
                      <span className="text-muted-foreground">·</span>
                      <span className="text-muted-foreground">via {debug.proxy}</span>
                    </>
                  )}
                </div>

                <div className="relative overflow-hidden rounded-lg border border-border bg-background-deep">
                  <div className="flex items-center justify-between border-b border-border px-4 py-2.5 text-[11px]">
                    <span className="flex items-center gap-2 font-mono text-muted-foreground">
                      <Database className="h-3.5 w-3.5 text-accent" />
                      response.json
                    </span>
                    <span className="text-muted-foreground">UTF-8</span>
                  </div>
                  <div className="max-h-[560px] overflow-auto p-4 text-[11.5px] leading-relaxed">
                    <pre className="whitespace-pre-wrap break-words font-mono text-accent-success">
                      {JSON.stringify(rawResponse, null, 2)}
                    </pre>
                  </div>
                </div>
              </div>
            )}

            {!loading && !rawResponse && !fetched && (
              <div className="space-y-3 rounded-lg border border-dashed border-border bg-surface p-10 text-center">
                <Server className="mx-auto h-8 w-8 text-muted-foreground" />
                <p className="font-semibold text-foreground">Click “Refresh results”</p>
              </div>
            )}

            {!loading && !rawResponse && fetched && (
              <div className="rounded-lg border border-premium/30 bg-premium/5 p-5 text-sm">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-premium" />
                  <div>
                    {/* User-facing copy only. This block used to print a cURL
                        command and a placeholder API key to end users — a
                        leftover from when the browser called RapidAPI directly.
                        Provider calls now go through the Supabase edge function,
                        so there is no key for a user to supply. */}
                    <p className="font-bold text-foreground">Results are temporarily unavailable</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      We couldn&apos;t load the latest results just now. This is usually
                      brief — try again in a moment.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>

          {results.length > 0 && (
            <div className="border-t border-border p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-foreground">
                <Target className="h-4 w-4 text-accent" />
                Parsed results ({results.length})
              </h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                {results.slice(0, 12).map((r) => (
                  <div
                    key={r.id}
                    className={`rounded-lg border p-2.5 text-[11px] ${
                      r.outcome === 'win'
                        ? 'border-accent-success/30 bg-accent-success/5'
                        : 'border-destructive/30 bg-destructive/5'
                    }`}
                  >
                    <div className="truncate font-semibold text-foreground">
                      {r.homeTeam} vs {r.awayTeam}
                    </div>
                    <div className="mt-0.5 tabular-nums text-muted-foreground">
                      {r.homeScore}–{r.awayScore} · {r.prediction}
                    </div>
                    <div
                      className={`mt-0.5 text-xs font-bold ${
                        r.outcome === 'win' ? 'text-accent-success' : 'text-destructive'
                      }`}
                    >
                      {r.outcome === 'win' ? '✓ WIN' : '✕ LOSS'} {r.profit}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {user?.plan !== 'premium' && activeSection !== 'raw_api' && (
        <Card className="border-premium/30 bg-surface">
          <CardContent className="flex flex-col items-center justify-between gap-4 p-6 sm:flex-row">
            <div>
              <h3 className="mb-1 font-display text-lg font-semibold uppercase tracking-wide">
                Unlock premium
              </h3>
              <p className="text-sm text-text-secondary">
                Full access to {sourceLabel === 'BetiGolo API' ? 'BetiGolo' : 'prediction'} history, live
                picks, and advanced analytics.
              </p>
            </div>
            <Button variant="premium" onClick={() => navigate('/premium')} className="shrink-0">
              Upgrade for KSh 100
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
