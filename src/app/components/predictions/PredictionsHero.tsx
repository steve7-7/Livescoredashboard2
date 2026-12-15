import React from 'react';
import { ArrowRight, CalendarDays, Clock3, LockKeyhole, Radio } from 'lucide-react';
import type { Prediction } from '@/app/data/mockData';
import {
  summarizeBetigoloHistory,
  type NormalizedBetigoloResult,
} from '@/app/services/betigoloApi';
import { Crest } from '@/app/components/ui/Crest';
import { crestImageUrl } from '@/app/services/teamCrest';
import { flagcdnFlagForLeague } from '@/app/services/espnPredictionAssets';
import { getLeagueMeta } from '@/app/services/leagueMeta';

interface PredictionsHeroProps {
  featured: Prediction | null;
  sureBets: Prediction[];
  sureBetsLoading: boolean;
  history: NormalizedBetigoloResult[] | null;
  historyLoading: boolean;
  isPremium: boolean;
  count: number;
  selectedDate: string;
  loading: boolean;
  apiFailed: boolean;
}

function formatDate(date: string): string {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return 'Kickoff time TBC';
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
}

function dateLabel(date: string): string {
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(parsed);
}

function fallbackInitial(team: string): string {
  return team.trim().slice(0, 3).toUpperCase() || '?';
}

function isSettled(prediction: Prediction): boolean {
  const status = (prediction.status || '').toLowerCase();
  return Boolean(prediction.result) || ['won', 'lost', 'win', 'loss', 'expired', 'finished'].includes(status);
}

/**
 * `null` means the feed published no price for that pick (see
 * `normalizeBetigoloResult`), so there is no profit to state. The em dash is
 * the same "not supplied" mark the rest of the app uses — and it is why this
 * takes `number | null` rather than defaulting to zero, which would read as
 * break-even.
 */
function formatProfit(value: number | null): string {
  if (value == null) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}u`;
}

function StatTile({ label, value, title, valueClass = 'text-white' }: {
  label: string;
  value: string;
  title?: string;
  valueClass?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-white/10 bg-white/5 px-3 py-2" title={title}>
      <p className="truncate text-[10px] font-bold uppercase tracking-wider text-white/55">{label}</p>
      <p className={`mt-0.5 truncate text-sm font-bold tabular-nums sm:text-base ${valueClass}`}>{value}</p>
    </div>
  );
}

/** Predictions-page stadium hero, visually paired with the homepage feature. */
export function PredictionsHero({
  featured,
  sureBets,
  sureBetsLoading,
  history,
  historyLoading,
  isPremium,
  count,
  selectedDate,
  loading,
  apiFailed,
}: PredictionsHeroProps) {
  const sureBet = sureBets[0] ?? null;
  const featuredBet = sureBet ?? featured;
  const featuredLeagueFlag = featuredBet?.leagueFlag ?? (featuredBet ? flagcdnFlagForLeague(featuredBet.league) : undefined);
  const leagueCountry = featuredBet ? getLeagueMeta(featuredBet.league).country : null;
  const flagAlt = leagueCountry ? `Flag of ${leagueCountry}` : `Country flag for ${featuredBet?.league || 'this competition'}`;
  const isFeaturedSureBet = Boolean(sureBet);
  const featuredPickLocked = Boolean(featuredBet && !isPremium && !isSettled(featuredBet));
  const recentHistory = history?.[0] ?? null;
  const historySummary = history?.length ? summarizeBetigoloHistory(history) : null;
  const waitingForPicks = loading || (count === 0 && sureBetsLoading);
  const noAvailablePicks = apiFailed && count === 0 && sureBets.length === 0 && !sureBetsLoading;
  const status = loading
    ? 'Checking the prediction board'
    : count > 0
      ? `${count} ${count === 1 ? 'pick' : 'picks'} for ${dateLabel(selectedDate)}`
      : sureBets.length > 0
        ? `${sureBets.length} Sure Bets ${sureBets.length === 1 ? 'pick' : 'picks'} featured`
        : sureBetsLoading
          ? 'Checking the Sure Bets feed'
          : apiFailed
            ? 'No picks available for this date'
            : `Browse the board for ${dateLabel(selectedDate)}`;

  return (
    <section aria-labelledby="predictions-hero-title" className="relative isolate overflow-hidden border-b border-white/10 bg-background-deep">
      <img
        src="/home-stadium.jpg"
        alt=""
        width="1600"
        height="900"
        decoding="async"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[70%_center] brightness-110"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background-deep via-background-deep/75 to-background-deep/25" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-background-deep/85 via-transparent to-transparent" />

      <div className="relative mx-auto grid max-w-7xl gap-7 px-4 py-8 sm:px-6 sm:py-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.85fr)] lg:items-center lg:gap-10 lg:py-12">
        <div className="min-w-0 max-w-2xl">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.24em] text-accent">
            <CalendarDays className="h-4 w-4" aria-hidden="true" /> Matchday predictions
          </p>
          <h1 id="predictions-hero-title" className="mt-3 font-display text-[clamp(2.5rem,7vw,4.5rem)] font-semibold uppercase leading-[0.95] tracking-tight text-white">
            Predictions<span aria-hidden="true" className="text-accent">.</span>
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg">
            Explore Sure Bets, match picks and settled results, with odds and history performance in view.
          </p>

          <div
            role="status"
            className={`mt-5 inline-flex min-h-8 flex-wrap items-center gap-2 rounded-full border bg-background-deep/75 px-3 py-1.5 text-xs font-semibold ${
              waitingForPicks || noAvailablePicks
                ? 'border-yellow-500/30 text-yellow-300'
                : 'border-accent-success/30 text-accent-success'
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${waitingForPicks ? 'animate-pulse bg-yellow-400' : noAvailablePicks ? 'bg-yellow-400' : 'bg-accent-success'}`} aria-hidden="true" />
            {status}
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <a
              href="#prediction-board"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent-deep px-5 py-3 text-sm font-bold text-white shadow-lg shadow-accent-deep/20 transition-colors hover:bg-accent-deep/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Explore predictions <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a
              href="#prediction-history"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/20 bg-background-deep/70 px-5 py-3 text-sm font-semibold text-white backdrop-blur transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <Clock3 className="h-4 w-4" aria-hidden="true" /> View history
            </a>
          </div>
        </div>

        <aside aria-label="Featured bets and history summary" className="min-w-0 overflow-hidden rounded-2xl border border-white/20 bg-background-deep/90 shadow-2xl shadow-black/30 backdrop-blur-md">
          <div className="p-4 sm:p-5">
            {featuredBet ? (
              <>
                <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[11px] font-bold uppercase tracking-[0.14em] text-white/70" title={featuredBet.league || 'Football'}>
                    {featuredBet.leagueLogo && (
                      <img
                        src={crestImageUrl(featuredBet.leagueLogo, 16)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-4 w-4 shrink-0 object-contain"
                        onError={(event) => { event.currentTarget.style.display = 'none'; }}
                      />
                    )}
                    {featuredLeagueFlag && (
                      <img
                        src={featuredLeagueFlag}
                        alt={flagAlt}
                        title={flagAlt}
                        loading="lazy"
                        decoding="async"
                        className="h-3 w-4 shrink-0 rounded-[2px] object-cover"
                        onError={(event) => { event.currentTarget.style.display = 'none'; }}
                      />
                    )}
                    <span className="truncate">{featuredBet.league || 'Football'}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white/80">
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                    {isFeaturedSureBet ? 'Sure Bets' : 'Featured pick'}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div className="min-w-0 text-center">
                    <Crest src={featuredBet.homeLogo} alt={featuredBet.homeTeam} fallback={fallbackInitial(featuredBet.homeTeam)} size={36} shape="rounded" className="mx-auto mb-1.5" />
                    <p className="line-clamp-2 min-h-9 break-words text-xs font-semibold leading-tight text-white sm:text-sm" title={featuredBet.homeTeam}>{featuredBet.homeTeam}</p>
                  </div>
                  <div className="text-center">
                    <span className="font-display text-lg font-bold uppercase tracking-wider text-white/75">vs</span>
                    <span className="mt-1 block max-w-24 text-[10px] font-semibold uppercase tracking-wide text-accent">{formatDate(featuredBet.date)}</span>
                  </div>
                  <div className="min-w-0 text-center">
                    <Crest src={featuredBet.awayLogo} alt={featuredBet.awayTeam} fallback={fallbackInitial(featuredBet.awayTeam)} size={36} shape="rounded" className="mx-auto mb-1.5" />
                    <p className="line-clamp-2 min-h-9 break-words text-xs font-semibold leading-tight text-white sm:text-sm" title={featuredBet.awayTeam}>{featuredBet.awayTeam}</p>
                  </div>
                </div>

                <div className="mt-4 flex min-w-0 items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-white/55">Selection</p>
                    <p className="mt-0.5 truncate text-sm font-bold text-white" title={featuredPickLocked ? undefined : featuredBet.prediction}>
                      {featuredPickLocked ? 'Premium pick locked' : featuredBet.prediction || 'Pick details unavailable'}
                    </p>
                  </div>
                  {featuredPickLocked ? (
                    <LockKeyhole className="h-4 w-4 shrink-0 text-amber-300" aria-label="Premium selection locked" />
                  ) : (
                    <span className="shrink-0 rounded-full bg-accent-success/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-accent-success">
                      {isSettled(featuredBet) ? 'Settled' : 'Open'}
                    </span>
                  )}
                </div>

                <div className="mt-2 grid grid-cols-2 gap-2">
                  <StatTile label="Odds" value={featuredBet.odds || '—'} />
                  <StatTile label="Confidence" value={`${featuredBet.confidence ?? 0}%`} valueClass="text-accent-success" />
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-white/65">
                  <CalendarDays className="h-3.5 w-3.5 text-accent" aria-hidden="true" /> {dateLabel(selectedDate)} board
                </span>
                <h2 className="mt-2 font-display text-lg font-semibold uppercase tracking-wide text-white">
                  {waitingForPicks ? 'Checking the fixture list.' : apiFailed ? 'No picks for this date yet.' : 'Your next pick starts here'}
                </h2>
                <p className="mt-1 text-xs leading-5 text-white/65">
                  {waitingForPicks
                    ? 'We’re checking for published predictions.'
                    : apiFailed
                      ? 'Try another date or refresh the board to check again.'
                      : 'Choose a date or explore the board below to check the available picks.'}
                </p>
              </div>
            )}

            <div className="mt-4 border-t border-white/10 pt-3">
              <div className="mb-2 flex items-center justify-between gap-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Settled-history pick</p>
                {recentHistory && (
                  <span className={`shrink-0 text-[10px] font-bold uppercase tracking-wide ${recentHistory.outcome === 'win' ? 'text-emerald-300' : recentHistory.outcome === 'loss' ? 'text-red-300' : 'text-white/60'}`}>
                    {recentHistory.outcome === 'win' ? 'Won' : recentHistory.outcome === 'loss' ? 'Lost' : 'Settled'}
                  </span>
                )}
              </div>
              {recentHistory ? (
                <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white" title={`${recentHistory.homeTeam} ${recentHistory.homeScore}–${recentHistory.awayScore} ${recentHistory.awayTeam}`}>
                      {recentHistory.homeTeam} {recentHistory.homeScore}–{recentHistory.awayScore} {recentHistory.awayTeam}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-white/65" title={recentHistory.prediction}>
                      {recentHistory.prediction}
                      {recentHistory.priced ? ` · ${recentHistory.odds} odds` : ' · no published price'}
                    </p>
                  </div>
                  <span className={`shrink-0 text-xs font-bold tabular-nums ${recentHistory.profitNum == null ? 'text-white/60' : recentHistory.profitNum >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                    {formatProfit(recentHistory.profitNum)}
                  </span>
                </div>
              ) : (
                <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/60">
                  {historyLoading ? 'Loading settled history…' : 'No verified settled-history result available.'}
                </p>
              )}
            </div>

            <div className="mt-4 border-t border-white/10 pt-3">
              {historySummary ? (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <StatTile
                      label="History wins"
                      value={`${historySummary.wins} / ${historySummary.settled}`}
                      title="Won settled picks / all settled picks in the history feed."
                      valueClass="text-emerald-300"
                    />
                    <StatTile
                      label="Net profit (1u)"
                      value={formatProfit(historySummary.netProfit)}
                      title="Net profit assumes a flat 1-unit stake per settled pick."
                      valueClass={historySummary.netProfit < 0 ? 'text-red-300' : 'text-emerald-300'}
                    />
                    <StatTile
                      label="Average odds"
                      value={historySummary.averageOdds.toFixed(2)}
                      title="Mean listed odds across settled history picks."
                    />
                    <StatTile
                      label="Total return (1u)"
                      value={`${historySummary.totalReturn.toFixed(2)}u`}
                      title="Gross returns on 1-unit stakes, including stakes returned for winning picks."
                    />
                  </div>
                  <p className="mt-2 text-[10px] leading-4 text-white/45">
                    History metrics use a flat 1-unit stake per settled pick; no currency or personal stake is assumed.
                  </p>
                </>
              ) : (
                // No settled history yet: one quiet line instead of four dash
                // placeholders that read as broken tiles.
                <p className="text-xs leading-5 text-white/60">
                  History metrics appear once picks settle — wins, net profit and average odds at flat 1-unit stakes.
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}

export default PredictionsHero;
