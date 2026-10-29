/**
 * Prediction history (betigolo settled results) — recently graded tips with a
 * win/loss record, filters and summary stats.
 *
 * Renamed from `UpcomingMatches.tsx`, which was a trap: the filename promised
 * fixtures but the component renders settled betigolo results, so anyone
 * searching for the upcoming-matches section found prediction history instead.
 * The heading was always "History Predictions"; only the filename lied.
 * The section now lives on /predictions, below the date-filtered picks.
 *
 * Real upcoming fixtures now live in `sports/UpcomingFixtures.tsx` (on
 * /matches), which consumes `useUpcomingMatches()`.
 */
import { CheckCircle2, Clock3, Loader2, Radio, TrendingUp, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  getBetigoloHistory,
  normalizeBetigoloResult,
  summarizeBetigoloHistory,
  type NormalizedBetigoloResult,
} from '@/app/services/betigoloApi';

type HistoryPrediction = NormalizedBetigoloResult;

interface PredictionHistoryProps {
  /** Shares the verified settled rows with the Predictions hero summary. */
  onPredictionsLoaded?: (predictions: HistoryPrediction[] | null) => void;
}

const getTeamCode = (team: string) => team
  .split(' ')
  .map((word) => word[0])
  .join('')
  .slice(0, 3)
  .toUpperCase();

const formatMatchDate = (date: string) => {
  const matchDate = new Date(date);
  return Number.isNaN(matchDate.getTime())
    ? 'Recently completed'
    : matchDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const PredictionHistory: React.FC<PredictionHistoryProps> = ({ onPredictionsLoaded }) => {
  const [predictions, setPredictions] = useState<HistoryPrediction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCountry, setSelectedCountry] = useState('all');
  const [selectedLeague, setSelectedLeague] = useState('all');
  const [visibleCount, setVisibleCount] = useState(20);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    const loadHistory = async () => {
      setLoading(true);
      try {
        // `fallbackToDemo: false` is load-bearing. The helper answers an
        // unreachable feed with six invented fixtures; those rows carry scores,
        // so they would look settled and land in a published win/loss record.
        const response = await getBetigoloHistory({ fallbackToDemo: false });
        if (!active) return;

        // `settled` matters as much as the demo filter: the normalizer has to
        // return an outcome for every row, and an unscored, unverdicted one
        // falls back to 0-0 → "win". Showing those would print a perfect record
        // for a feed that has not graded anything.
        const settled = (response.data ?? [])
          .map((row, index) => normalizeBetigoloResult(row, index))
          .filter((row) => row.settled);

        // The helper only sets `error` when it fell back, so rows arriving with
        // an error are not the provider's answer and must not be counted.
        if (!response.error && settled.length > 0) {
          setPredictions(settled);
          setError(null);
          onPredictionsLoaded?.(settled);
        } else {
          // Distinguish "the feed is broken" from "the feed has graded nothing
          // yet", and keep the real reason — the previous version discarded it,
          // so every failure looked identical from the outside.
          const reason = response.error || 'The history feed returned no settled results.';
          console.warn('[PredictionHistory] no settled history to show:', reason);
          setPredictions([]);
          setError(reason);
          onPredictionsLoaded?.(null);
        }
      } catch (caught) {
        if (!active) return;
        const reason = caught instanceof Error ? caught.message : 'Unknown error';
        console.warn('[PredictionHistory] history feed request failed:', reason);
        setPredictions([]);
        setError(reason);
        onPredictionsLoaded?.(null);
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadHistory();
    return () => { active = false; };
  }, [onPredictionsLoaded, reloadKey]);

  const countries = Array.from(new Set(predictions.map((prediction) => prediction.country))).sort();
  const leagues = Array.from(new Set(predictions.map((prediction) => prediction.league))).sort();
  const filteredPredictions = predictions.filter((prediction) =>
    (selectedCountry === 'all' || prediction.country === selectedCountry) &&
    (selectedLeague === 'all' || prediction.league === selectedLeague)
  );
  const visiblePredictions = filteredPredictions.slice(0, visibleCount);
  const { wins, losses, netProfit, totalReturn, averageOdds } = summarizeBetigoloHistory(filteredPredictions);

  return (
    <section id="prediction-history" aria-labelledby="prediction-history-heading" className="scroll-mt-24 border-t border-border pt-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 id="prediction-history-heading" className="section-title flex items-center gap-3 text-2xl text-foreground">
              <Clock3 className="w-6 h-6 text-accent" />
              History Predictions
            </h2>
            <div className="flex items-center gap-2 text-xs">
              {loading ? (
                <span className="flex items-center gap-1.5 px-2.5 py-1 bg-yellow-500/10 border border-yellow-500/20 rounded-full text-yellow-400">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Loading...
                </span>
              ) : error ? (
                <span className="flex items-center gap-1.5 px-2.5 py-1 bg-white/5 border border-white/10 rounded-full text-white">
                  <Radio className="w-3 h-3" />
                  History Unavailable
                </span>
              ) : (
                <span className="flex items-center gap-1.5 px-2.5 py-1 bg-accent/10 border border-accent/20 rounded-full text-accent">
                  <Radio className="w-3 h-3" />
                  History Data
                </span>
              )}
            </div>
          </div>
          <p className="text-sm text-text-secondary">
            Settled tips from the BetiGolo history feed, separate from the date-filtered picks above.
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            Performance assumes a flat 1-unit stake per settled pick; net profit is after stakes, total return includes winning stakes.
          </p>
          <p className="mt-2 text-sm text-premium">
            {loading ? 'Loading completed predictions' : `${filteredPredictions.length} of ${predictions.length} completed predictions`}
          </p>
          {!loading && predictions.length > 0 && (
            <div className="flex flex-col sm:flex-row gap-3 mt-5">
              <select
                value={selectedCountry}
                onChange={(event) => {
                  setSelectedCountry(event.target.value);
                  setVisibleCount(20);
                }}
                className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:ring-2 focus:ring-accent/50 focus:outline-none"
                aria-label="Filter by country"
              >
                <option value="all">All countries</option>
                {countries.map((country) => <option key={country} value={country}>{country}</option>)}
              </select>
              <select
                value={selectedLeague}
                onChange={(event) => {
                  setSelectedLeague(event.target.value);
                  setVisibleCount(20);
                }}
                className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:ring-2 focus:ring-accent/50 focus:outline-none"
                aria-label="Filter by league"
              >
                <option value="all">All leagues</option>
                {leagues.map((league) => <option key={league} value={league}>{league}</option>)}
              </select>
            </div>
          )}
          {!loading && filteredPredictions.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-5">
              <div className="p-3 bg-white/5 border border-white/5 rounded-lg">
                <p className="text-xs text-white uppercase tracking-wider">Wins</p>
                <p className="mt-1 text-lg font-bold text-emerald-400">{wins}</p>
              </div>
              <div className="p-3 bg-white/5 border border-white/5 rounded-lg">
                <p className="text-xs text-white uppercase tracking-wider">Losses</p>
                <p className="mt-1 text-lg font-bold text-red-400">{losses}</p>
              </div>
              <div className="p-3 bg-white/5 border border-white/5 rounded-lg" title="Net profit assumes a flat 1-unit stake on every settled pick.">
                <p className="text-xs text-white uppercase tracking-wider">Net profit (1u)</p>
                <p className={`mt-1 text-lg font-bold ${netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {netProfit > 0 ? '+' : ''}{netProfit.toFixed(2)}u
                </p>
              </div>
              <div className="p-3 bg-white/5 border border-white/5 rounded-lg">
                <p className="text-xs text-white uppercase tracking-wider">Average odds</p>
                <p className="mt-1 text-lg font-bold text-white">{averageOdds.toFixed(2)}</p>
              </div>
              <div className="p-3 bg-white/5 border border-white/5 rounded-lg" title="Total return includes the original 1-unit stake returned on winning picks.">
                <p className="text-xs text-white uppercase tracking-wider">Total return (1u)</p>
                <p className="mt-1 text-lg font-bold flex items-center gap-1 text-white">
                  <TrendingUp className="w-4 h-4" />
                  {totalReturn.toFixed(2)}u
                </p>
              </div>
            </div>
          )}
        </div>

        {filteredPredictions.length > 0 ? (
          <div className="space-y-3">
            {visiblePredictions.map((prediction) => {
              const isWin = prediction.outcome === 'win';

              return (
                <div
                  key={prediction.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-surface border border-white/5 rounded-xl hover:border-white/20 hover:bg-surface-raised transition-all"
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <p className="text-xs text-accent-success uppercase tracking-wider">{prediction.country} • {prediction.league} • {formatMatchDate(prediction.date)}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/5 border border-white/10 text-white text-[10px] font-black flex-shrink-0">
                          {getTeamCode(prediction.homeTeam)}
                        </div>
                        <p className="text-white font-semibold text-sm">{prediction.homeTeam}</p>
                      </div>

                      <span className={`text-xs font-semibold ${prediction.homeScore > prediction.awayScore ? 'text-accent-success' : prediction.homeScore < prediction.awayScore ? 'text-red-500' : 'text-white'}`}>
                        {prediction.homeScore} - {prediction.awayScore}
                      </span>

                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/5 border border-white/10 text-white text-[10px] font-black flex-shrink-0">
                          {getTeamCode(prediction.awayTeam)}
                        </div>
                        <p className="text-white font-semibold text-sm">{prediction.awayTeam}</p>
                      </div>
                    </div>
                  </div>
                  <div className="text-right sm:text-right">
                    <p className="text-accent font-mono font-semibold text-sm">{prediction.prediction}</p>
                    <span className={`mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ${isWin ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
                      {isWin ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                      {isWin ? `Won ${prediction.profit}u` : 'Lost -1.00u'}
                    </span>
                  </div>
                </div>
              );
            })}
            {visiblePredictions.length < filteredPredictions.length && (
              <button
                type="button"
                onClick={() => setVisibleCount((count) => count + 20)}
                className="w-full mt-5 px-4 py-3 rounded-xl border border-white/10 bg-white/5 text-sm font-semibold text-accent-success hover:bg-white/10 transition-all"
              >
                Load more history
              </button>
            )}
          </div>
        ) : !loading ? (
          <div className="text-center py-12">
            <Clock3 className="w-12 h-12 text-white mx-auto mb-4" />
            <p className="text-white font-medium">
              {predictions.length > 0
                ? 'No predictions match the selected filters'
                : 'Prediction history is currently unavailable.'}
            </p>
            <p className="mt-2 text-xs text-text-secondary">
              {error ? 'The results feed did not answer. ' : ''}
              Nothing is shown here rather than unverified results.
            </p>
            {predictions.length === 0 && (
              <button
                type="button"
                onClick={() => setReloadKey((key) => key + 1)}
                className="mt-5 px-4 py-2 rounded-xl border border-white/10 bg-white/5 text-sm font-semibold text-accent-success hover:bg-white/10 transition-all"
              >
                Try again
              </button>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
};

export default PredictionHistory;
