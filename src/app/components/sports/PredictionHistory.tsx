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
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Flame,
  Loader2,
  Radio,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  getBetigoloHistory,
  normalizeBetigoloResult,
  summarizeBetigoloHistory,
  type NormalizedBetigoloResult,
} from '@/app/services/betigoloApi';
import {
  attachPredictionAssets,
  type PredictionAssets,
} from '@/app/services/espnPredictionAssets';
import { flagForCountry } from '@/app/services/leagueMeta';

type HistoryPrediction = NormalizedBetigoloResult;

/**
 * Outcome filter. Only `won` and `lost` exist: `normalizeBetigoloResult` maps
 * every settled row to one or the other, so a "void" chip would be a filter
 * that can never match anything.
 */
type OutcomeFilter = 'all' | 'won' | 'lost';

/**
 * The chip used by `PredictionFilters`, reproduced here so the two filter
 * surfaces on the site cannot drift apart. Same classes, same type size.
 */
function FilterChip({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        active
          ? 'bg-accent text-background'
          : 'border border-border bg-surface text-foreground hover:bg-surface-raised'
      }`}
    >
      {children}
    </button>
  );
}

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

/**
 * A placeholders-only URL is not a crest.
 *
 * `normalizeBetigoloResult` gives every row a `ui-avatars.com` initials image
 * so older cards always had *something* to paint. Painting that here would put
 * a second, remotely-rendered set of initials next to the local one — and a
 * third-party request per row — so the local badge stays and only a real club
 * crest replaces it.
 */
const isRealCrest = (url: string | undefined | null): url is string =>
  typeof url === 'string' && url.length > 0 && !url.includes('ui-avatars.com');

/**
 * Club crest with the initials badge as its fallback.
 *
 * The feed knows the club's name before anything knows its crest, and the ESPN
 * directory does not cover every competition the history table lists — so the
 * badge is the base state and the crest replaces it when one resolves. An
 * unavailable crest file falls back rather than leaving a hole.
 */
function TeamCrest({ name, src }: { name: string; src?: string | null }) {
  const [failed, setFailed] = useState(false);
  if (isRealCrest(src) && !failed) {
    // Decorative: the club's name is printed beside it, so a spoken alt would
    // announce every fixture twice.
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-8 w-8 flex-shrink-0 object-contain"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <div
      className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[10px] font-black text-white"
      aria-hidden="true"
    >
      {getTeamCode(name)}
    </div>
  );
}

/**
 * The country's flag, or nothing.
 *
 * A row that names a country gets that country's flag; a row whose label is
 * not a country ("Europe", "International") falls back to the flag of the
 * league it belongs to, and a row with neither draws no slot at all — an empty
 * frame would read as a missing badge rather than "no flag".
 */
function CountryFlag({ country, leagueFlag }: { country: string; leagueFlag?: string | null }) {
  const [failed, setFailed] = useState(false);
  const src = flagForCountry(country) ?? leagueFlag ?? undefined;
  if (!src || failed) return null;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      className="h-3 w-4 flex-shrink-0 rounded-[2px] object-cover"
      onError={() => setFailed(true)}
    />
  );
}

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
  const [selectedOutcome, setSelectedOutcome] = useState<OutcomeFilter>('all');
  /**
   * Expansion is keyed by row id, never by array index. With an index, changing
   * a filter while a card is open left *a different match* expanded — the index
   * still existed, the data behind it did not.
   */
  const [expandedId, setExpandedId] = useState<string | null>(null);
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
  /** Country and league narrow first; the outcome chips narrow on top. */
  const scopedPredictions = predictions.filter((prediction) =>
    (selectedCountry === 'all' || prediction.country === selectedCountry) &&
    (selectedLeague === 'all' || prediction.league === selectedLeague)
  );
  const filteredPredictions = scopedPredictions.filter((prediction) =>
    selectedOutcome === 'all' ||
    (selectedOutcome === 'won' ? prediction.outcome === 'win' : prediction.outcome === 'loss')
  );
  const visiblePredictions = filteredPredictions.slice(0, visibleCount);

  /**
   * Club crests for the rows on screen.
   *
   * The history feed carries club *names*, never artwork, so crests are
   * resolved against ESPN's league directory — already cached per session
   * because the prediction cards ask the same question. Only the visible slice
   * is asked about: a "Load more" that would fan out over ten leagues at once
   * is the difference between two requests and twenty. Rows the directory does
   * not know simply keep their initials badge.
   */
  const [artwork, setArtwork] = useState<Record<string, PredictionAssets>>({});
  useEffect(() => {
    const pending = visiblePredictions.filter((prediction) => !(prediction.id in artwork));
    if (pending.length === 0) return;
    let alive = true;
    void attachPredictionAssets(pending)
      .then((rows) => {
        if (!alive) return;
        setArtwork((current) => {
          const next = { ...current };
          rows.forEach((row, index) => {
            const source = pending[index];
            if (!source) return;
            next[source.id] = {
              homeLogo: row.homeLogo,
              awayLogo: row.awayLogo,
              leagueFlag: row.leagueFlag,
              leagueLogo: row.leagueLogo,
            };
          });
          return next;
        });
      })
      // Artwork is decoration on a page about settled results: a directory that
      // does not answer must never take the record down with it.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [visiblePredictions, artwork]);

  // The chips carry counts for the country/league scope, so the numbers on them
  // do not change as you switch between outcomes.
  const scopeSummary = summarizeBetigoloHistory(scopedPredictions);
  // Everything else describes the rows on screen. Money fields are already
  // scoped to priced rows inside the summary, so an unpriced pick cannot pad
  // the profit or the ROI denominator.
  const summary = summarizeBetigoloHistory(filteredPredictions);
  const { wins, losses, winRate, roi, netProfit, totalReturn, averageOdds, unpriced, streak } = summary;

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
            <div className="mt-5 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by outcome">
              <FilterChip
                active={selectedOutcome === 'all'}
                onClick={() => { setSelectedOutcome('all'); setVisibleCount(20); }}
              >
                All ({scopeSummary.settled})
              </FilterChip>
              <FilterChip
                active={selectedOutcome === 'won'}
                onClick={() => { setSelectedOutcome('won'); setVisibleCount(20); }}
              >
                Won ({scopeSummary.wins})
              </FilterChip>
              <FilterChip
                active={selectedOutcome === 'lost'}
                onClick={() => { setSelectedOutcome('lost'); setVisibleCount(20); }}
              >
                Lost ({scopeSummary.losses})
              </FilterChip>
            </div>
          )}
          {!loading && predictions.length > 0 && (
            <div className="flex flex-col sm:flex-row gap-3 mt-3">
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
              <div
                className="p-3 bg-white/5 border border-white/5 rounded-lg"
                title="Net profit over units staked, across the picks whose price the feed published."
              >
                <p className="text-xs text-white uppercase tracking-wider">ROI</p>
                <p className={`mt-1 text-lg font-bold ${roi >= 0 ? 'text-accent' : 'text-red-400'}`}>
                  {roi >= 0 ? '+' : ''}{roi.toFixed(1)}%
                </p>
              </div>
              <div
                className="p-3 bg-white/5 border border-white/5 rounded-lg"
                title="The current run of identical outcomes, counted from the most recent settled pick."
              >
                <p className="text-xs text-white uppercase tracking-wider">Streak</p>
                <p className={`mt-1 flex items-center gap-1 text-lg font-bold ${streak?.result === 'won' ? 'text-emerald-400' : 'text-red-400'}`}>
                  <Flame className="w-4 h-4" />
                  {streak ? `${streak.length} ${streak.result === 'won' ? 'W' : 'L'}` : '—'}
                </p>
              </div>
            </div>
          )}
          {!loading && unpriced > 0 && (
            <p className="mt-2 text-xs text-white/60">
              {unpriced} pick{unpriced === 1 ? '' : 's'} in this view carry no published price, so
              {unpriced === 1 ? ' it is' : ' they are'} left out of profit, ROI and average odds.
            </p>
          )}
        </div>

        {filteredPredictions.length > 0 && (
          <div className="mb-6 rounded-xl border border-white/5 bg-white/5 p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-medium text-white">Win rate</span>
              <span className="text-sm font-bold text-emerald-400">{winRate.toFixed(1)}%</span>
            </div>
            {/* `w-full` on the track and a percentage width on the fill: the
                reference's bar had no track width, so an empty record drew
                nothing at all rather than an empty rail. */}
            <div
              className="h-3 w-full overflow-hidden rounded-full bg-white/10"
              role="img"
              aria-label={`${wins} won, ${losses} lost`}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-500 transition-all duration-700"
                style={{ width: `${Math.max(0, Math.min(100, winRate))}%` }}
              />
            </div>
            <div className="mt-1 flex justify-between text-xs text-white/60">
              <span>{wins} won</span>
              <span>{losses} lost</span>
            </div>
          </div>
        )}

        {filteredPredictions.length > 0 ? (
          <div className="space-y-3">
            {visiblePredictions.map((prediction) => {
              const isWin = prediction.outcome === 'win';
              const expanded = expandedId === prediction.id;
              const detailId = `history-detail-${prediction.id}`;
              const art = artwork[prediction.id];

              return (
                <div
                  key={prediction.id}
                  className={`rounded-xl border transition-all ${
                    isWin
                      ? 'border-emerald-700/30 bg-surface hover:border-emerald-600/50'
                      : 'border-red-700/30 bg-surface hover:border-red-600/50'
                  }`}
                >
                  {/*
                   * The summary row is the click target, so it carries the
                   * button semantics: the reference made a bare <div> clickable,
                   * which keyboard and screen-reader users could not operate.
                   */}
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : prediction.id)}
                    aria-expanded={expanded}
                    aria-controls={detailId}
                    className="flex w-full flex-col gap-4 p-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-accent-success">
                          {/* The country the row states comes first, so the flag
                              always matches the label beside it; the league's
                              own flag covers labels that are not countries
                              ("Europe", "International"). */}
                          <CountryFlag country={prediction.country} leagueFlag={art?.leagueFlag} />
                          {prediction.country} • {prediction.league}
                        </p>
                        <span className="inline-flex items-center gap-1 text-xs text-white/60">
                          <Calendar className="h-3 w-3" />
                          {formatMatchDate(prediction.date)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                        <div className="flex min-w-0 items-center gap-2">
                          <TeamCrest name={prediction.homeTeam} src={art?.homeLogo} />
                          <p className="truncate text-sm font-semibold text-white">{prediction.homeTeam}</p>
                        </div>

                        <span className={`flex-shrink-0 text-xs font-semibold tabular-nums ${prediction.homeScore > prediction.awayScore ? 'text-accent-success' : prediction.homeScore < prediction.awayScore ? 'text-red-500' : 'text-white'}`}>
                          {prediction.homeScore} - {prediction.awayScore}
                        </span>

                        <div className="flex min-w-0 items-center gap-2">
                          <TeamCrest name={prediction.awayTeam} src={art?.awayLogo} />
                          <p className="truncate text-sm font-semibold text-white">{prediction.awayTeam}</p>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-2 sm:justify-end">
                      <span className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${isWin ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
                        {isWin ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                        {isWin ? 'Won' : 'Lost'}
                      </span>
                      {expanded ? (
                        <ChevronUp className="h-4 w-4 text-white/60" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-white/60" />
                      )}
                    </div>
                  </button>

                  {/*
                   * Four labelled values, the reference's most useful idea. Tip
                   * and score are always real; odds and profit read `—` when
                   * the feed published no price, rather than showing a number
                   * the row never had.
                   */}
                  <div className="grid grid-cols-2 gap-3 border-t border-white/5 px-4 pb-4 pt-4 sm:grid-cols-4">
                    <div className="rounded-lg border border-white/5 bg-white/5 p-3">
                      <p className="text-xs text-white/60">Tip</p>
                      <p className="mt-1 break-words font-mono text-sm font-bold leading-tight text-accent">
                        {prediction.prediction}
                      </p>
                    </div>
                    <div className="rounded-lg border border-white/5 bg-white/5 p-3">
                      <p className="text-xs text-white/60">Tip odds</p>
                      <p className="mt-1 text-sm font-bold tabular-nums text-white">
                        {prediction.priced ? prediction.odds : '—'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-white/5 bg-white/5 p-3">
                      <p className="text-xs text-white/60">Score</p>
                      <p className="mt-1 text-sm font-bold tabular-nums text-white">
                        {prediction.homeScore} – {prediction.awayScore}
                      </p>
                    </div>
                    <div
                      className={`rounded-lg border p-3 ${
                        prediction.profitNum == null
                          ? 'border-white/5 bg-white/5'
                          : isWin
                            ? 'border-emerald-700/50 bg-emerald-900/20'
                            : 'border-red-700/50 bg-red-900/20'
                      }`}
                      title={prediction.profitNum == null ? 'The feed published no price for this pick.' : undefined}
                    >
                      <p className="text-xs text-white/60">Profit</p>
                      <p className={`mt-1 flex items-center gap-1 text-sm font-bold tabular-nums ${prediction.profitNum == null ? 'text-white/60' : isWin ? 'text-emerald-300' : 'text-red-300'}`}>
                        {prediction.profitNum != null &&
                          (isWin ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />)}
                        {prediction.priced ? `${prediction.profit}u` : '—'}
                      </p>
                    </div>
                  </div>

                  {expanded && (
                    <div id={detailId} className="border-t border-white/5 px-4 pb-4 pt-3">
                      <div className="grid gap-3 text-sm sm:grid-cols-2">
                        <div className="flex justify-between gap-4">
                          <span className="text-white/60">Country</span>
                          <span className="flex items-center gap-1.5 text-right font-medium text-white">
                            <CountryFlag country={prediction.country} leagueFlag={art?.leagueFlag} />
                            {prediction.country}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-white/60">League</span>
                          <span className="text-right font-medium text-white">{prediction.league}</span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-white/60">Match date</span>
                          <span className="text-right font-medium text-white">{formatMatchDate(prediction.date)}</span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-white/60">Outcome</span>
                          <span className={`text-right font-medium ${isWin ? 'text-emerald-400' : 'text-red-400'}`}>
                            {isWin ? 'Won' : 'Lost'}
                            {prediction.priced ? ` ${prediction.profit}u` : ' · price not published'}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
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
