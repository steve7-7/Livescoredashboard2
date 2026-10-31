/**
 * Adapter: this app's prediction data → the `Tip` model the ported components
 * expect.
 *
 * The components in `src/predictions/` were written for another product, so
 * they do not know about `ApiPrediction`, ESPN artwork, or this app's status
 * strings. Rather than reshape the live feed — which dozens of other screens
 * read — everything is mapped here, in one place, from real data only.
 *
 * Two rules govern the mapping:
 *
 *   1. **Nothing is invented.** A field the feed cannot supply stays undefined,
 *      and the component that would have rendered it degrades. The alternative
 *      — filling gaps with the other project's sample values — is how a betting
 *      page ends up advertising a record it does not have.
 *   2. **Every derived figure is computed from the feed**, and returns an em
 *      dash when the inputs are missing rather than a plausible-looking number.
 */
import type { ApiPrediction } from './footballApi';
import { normalizeBetigoloResult, type BetigoloResult } from './betigoloApi';
import type { TipFormPatch } from './espnTipForm';
import type { PredictionAssets } from './espnPredictionAssets';
import type { HistoryTip, PerformanceData } from '@/predictions/TipResults';
import type { DailyPerformance } from '@/predictions/WeeklyPerformance';
import type { StatsTickerValues } from '@/predictions/StatsTicker';
import type { FormResult, Tip, TipStatus } from '@/types/goaledge';

/** Flat stake assumed by the performance figures, in Ksh. */
export const FLAT_STAKE = 100;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * `MatchCountdown` parses `"16 Jul, 01:08"` with a regex, so the adapter has to
 * emit exactly that shape — feeding it ISO would render an empty badge.
 */
export function toMatchTimeLabel(input: string | undefined): string {
  if (!input) return '';
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.getDate();
  const month = MONTHS[date.getMonth()];
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month}, ${hh}:${mm}`;
}

/** Confidence band label for a 0–100 score. */
export function confidenceLabelFor(confidence: number): string {
  if (confidence >= 85) return 'Very high';
  if (confidence >= 70) return 'High';
  if (confidence >= 55) return 'Medium';
  return 'Low';
}

/**
 * Map the feed's status onto the three settled states plus `upcoming`.
 *
 * The feed uses `won`/`lost`/`void` for settled picks and a mix of
 * `expired`/`finished`/`pending`/absent otherwise; everything that is not
 * explicitly settled stays `upcoming`, which is what the cards already treat as
 * "not yet decided".
 */
export function toTipStatus(status: string | undefined, result?: unknown): TipStatus {
  const value = (status ?? '').toLowerCase();
  if (value === 'won' || value === 'win') return 'won';
  if (value === 'lost' || value === 'loss') return 'lost';
  if (value === 'void') return 'void';
  // A recorded full-time score means the match happened, but the feed only
  // says so via `result`; without a win/loss verdict it is not a settled pick.
  if (result && (value === 'expired' || value === 'finished')) return 'upcoming';
  return 'upcoming';
}

/** Shape of one row after `normalizeApiPrediction` has run. */
export interface NormalizedPrediction {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string;
  awayLogo: string;
  league: string;
  date: string;
  prediction: string;
  confidence: number;
  odds: string;
  isPremium?: boolean;
  rationale?: string;
  federation?: string;
  market?: string;
  status?: string;
  result?: unknown;
}

/**
 * Build a `Tip` from one normalised prediction, plus optionally-fetched
 * artwork (ESPN crests) and form ({@link TipFormPatch}: recent results,
 * head-to-head record and the totals behind the stat blocks).
 *
 * The form patch is a separate argument because it costs a team-schedule
 * request per team while artwork comes from the league directory — the board
 * applies them at their own pace so crests are not held up by form.
 */
export function toTip(
  pred: NormalizedPrediction,
  assets?: PredictionAssets,
  form?: TipFormPatch,
): Tip {
  return {
    id: pred.id,
    homeTeam: pred.homeTeam,
    awayTeam: pred.awayTeam,
    league: pred.league,
    // `federation` is the closest thing the feed carries to a country.
    country: pred.federation,
    flag: assets?.leagueFlag,
    matchTime: toMatchTimeLabel(pred.date),
    odds: pred.odds,
    confidence: pred.confidence,
    confidenceLabel: confidenceLabelFor(pred.confidence),
    prediction: pred.prediction,
    predictionType: pred.market ?? '1X2',
    status: toTipStatus(pred.status, pred.result),
    isPremium: pred.isPremium,
    // Crests come from ESPN via `attachPredictionAssets`; the avatars from
    // `normalizeApiPrediction` are the honest fallback when ESPN is down.
    homeTeamCrest: assets?.homeLogo || pred.homeLogo,
    awayTeamCrest: assets?.awayLogo || pred.awayLogo,
    analysis: pred.rationale,
    // This feed carries no form guide — ESPN's schedule endpoint does, and the
    // board passes it in. An empty patch leaves these undefined and the panels
    // omit the blocks rather than printing a default run.
    homeForm: form?.homeForm.length ? form.homeForm : undefined,
    awayForm: form?.awayForm.length ? form.awayForm : undefined,
    homeFormStats: form?.homeFormStats ?? undefined,
    awayFormStats: form?.awayFormStats ?? undefined,
    headToHead: form?.headToHead ?? undefined,
    headToHeadRecord: form?.headToHeadRecord ?? undefined,
    // `matchTime` is the display label and drops the year and the zone, so the
    // fixture resolver gets the instant the feed actually published. A feed
    // date that will not parse is stored as null rather than as a lie.
    kickoffAt: Number.isNaN(new Date(pred.date).getTime()) ? null : pred.date,
  };
}

/** Convenience for callers holding raw `ApiPrediction` rows. */
export function normalizeHint(_p: ApiPrediction): void {
  /* Present so the module stays the single import surface for callers; the
     actual normalisation is `normalizeApiPrediction` in footballApi. */
}

const FORM_RESULTS: FormResult[] = ['W', 'D', 'L'];

/** Whether a form string is one the pills can render. */
export function isFormResult(value: string): value is FormResult {
  return (FORM_RESULTS as string[]).includes(value);
}

/* ────────────────────────────── derived stats ────────────────────────────── */

/** Rows carrying a settled verdict — the input both stat helpers work from. */
export interface SettledRow {
  status: TipStatus;
  odds: string;
}

function settledTips<T extends { status: TipStatus }>(tips: readonly T[]): T[] {
  return tips.filter((t) => t.status === 'won' || t.status === 'lost' || t.status === 'void');
}

function withinDays(tip: Tip, days: number): boolean {
  const when = new Date(tip.matchTime).getTime();
  if (Number.isNaN(when)) return true;
  return Date.now() - when <= days * 86400000;
}

/**
 * The four headline figures.
 *
 * Averaging and rate calculations exclude void selections, since a void is
 * neither a win nor a loss.
 */
export function computeStats(tips: Tip[]): StatsTickerValues {
  const settled = settledTips(tips);
  const decided = settled.filter((t) => t.status !== 'void');
  const won = decided.filter((t) => t.status === 'won');

  const leagues = new Set(tips.map((t) => t.league).filter(Boolean));

  const thirtyDay = decided.filter((t) => withinDays(t, 30));
  const thirtyDayWon = thirtyDay.filter((t) => t.status === 'won');

  const winningOdds = won
    .map((t) => Number(t.odds))
    .filter((n) => Number.isFinite(n) && n > 1);

  const dash = '—';

  return {
    totalPredictions: tips.length > 0 ? tips.length.toLocaleString() : '0',
    winRate30d:
      thirtyDay.length > 0
        ? `${Math.round((thirtyDayWon.length / thirtyDay.length) * 100)}%`
        : dash,
    leaguesCovered: leagues.size > 0 ? String(leagues.size) : dash,
    avgOdds:
      winningOdds.length > 0
        ? (winningOdds.reduce((a, b) => a + b, 0) / winningOdds.length).toFixed(2)
        : dash,
  };
}

/** Settled history rows for the results table. */
export function toHistoryTips(tips: Tip[], createdAtOf: (tip: Tip) => string): HistoryTip[] {
  return settledTips(tips).map((tip) => ({
    id: tip.id,
    homeTeam: tip.homeTeam,
    awayTeam: tip.awayTeam,
    league: tip.league,
    prediction: tip.prediction,
    predictionType: tip.predictionType,
    odds: tip.odds,
    status: tip.status,
    analysis: tip.analysis ?? null,
    matchTime: tip.matchTime,
    createdAt: createdAtOf(tip),
  }));
}

/**
 * Stake/return totals at a flat stake.
 *
 * A won selection returns stake × odds; a lost one returns nothing; a void one
 * returns the stake. That is the standard settlement, and it is the only
 * profit model this app can justify without inventing a stake history.
 */
export function computePerformance(
  tips: readonly SettledRow[],
): NonNullable<PerformanceData['performance']> {
  const settled = settledTips(tips);
  let totalStaked = 0;
  let totalReturns = 0;
  let won = 0;
  let lost = 0;
  let voidCount = 0;

  for (const tip of settled) {
    totalStaked += FLAT_STAKE;
    if (tip.status === 'won') {
      won += 1;
      const price = Number(tip.odds);
      totalReturns += Number.isFinite(price) ? FLAT_STAKE * price : FLAT_STAKE;
    } else if (tip.status === 'void') {
      voidCount += 1;
      totalReturns += FLAT_STAKE;
    } else {
      lost += 1;
    }
  }

  const netPL = totalReturns - totalStaked;
  return {
    totalStaked,
    totalReturns,
    netPL,
    roi: totalStaked > 0 ? (netPL / totalStaked) * 100 : 0,
    won,
    lost,
    void: voidCount,
    totalTips: tips.length,
    pending: tips.length - settled.length,
  };
}

/**
 * The last seven days, oldest first, for the accuracy chart.
 *
 * Days with no settled picks keep `total: 0` and `profit: null` so the chart can
 * show a gap instead of drawing a zero that reads like a losing day.
 */
export function computeWeek(tips: Tip[]): DailyPerformance[] {
  const settled = settledTips(tips);
  const today = new Date();
  const out: DailyPerformance[] = [];

  for (let back = 6; back >= 0; back -= 1) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
    const key = day.toDateString();
    const rows = settled.filter((tip) => {
      const when = new Date(tip.matchTime);
      return !Number.isNaN(when.getTime()) && when.toDateString() === key;
    });

    if (rows.length === 0) {
      out.push({
        day: day.toLocaleDateString('en-GB', { weekday: 'short' }),
        won: 0,
        total: 0,
        profit: null,
      });
      continue;
    }

    let profit = 0;
    for (const tip of rows) {
      if (tip.status === 'won') {
        const price = Number(tip.odds);
        profit += Number.isFinite(price) ? FLAT_STAKE * (price - 1) : 0;
      } else if (tip.status === 'lost') {
        profit -= FLAT_STAKE;
      }
    }

    out.push({
      day: day.toLocaleDateString('en-GB', { weekday: 'short' }),
      won: rows.filter((t) => t.status === 'won').length,
      total: rows.filter((t) => t.status !== 'void').length,
      profit,
    });
  }

  return out;
}

/* ───────────────────────────── betigolo history ──────────────────────────── */

/**
 * Betigolo's settled tips, as rows for the results table.
 *
 * This is the second source behind "Recent tip results". The Betigolo tips feed
 * carries results this app's own prediction feed does not: `tip_successful`,
 * `tip_profit` and a final score per row, which is exactly what a track record
 * needs.
 *
 * It reuses `normalizeBetigoloResult` rather than re-deriving the win/loss
 * verdict, so the table and every other Betigolo surface in the app agree about
 * the same fixture — but the verdict is only trusted for rows the feed actually
 * settled. That normalizer has to return *some* outcome, and its last resort is
 * `homeScore >= awayScore ? 'win' : 'loss'`: a row carrying neither a score nor
 * a result therefore reads as 0-0 and lands as a **win**. Counting those would
 * inflate a published strike rate, so undecided rows are dropped.
 */
export function betigoloHistoryToHistoryTips(rows: readonly BetigoloResult[]): HistoryTip[] {
  return rows.flatMap((row, index) => {
    const n = normalizeBetigoloResult(row, index);
    if (!n.settled) return [];

    const status: 'won' | 'lost' = n.outcome === 'win' ? 'won' : 'lost';

    // `createdAt` drives the period filter and the "3 days ago" label, so it has
    // to be a real ISO instant. A row whose date will not parse is dropped
    // rather than dated to *now*, which would park it at the top of the list.
    const when = new Date(n.date);
    if (Number.isNaN(when.getTime())) return [];

    return [
      {
        id: n.id,
        homeTeam: n.homeTeam,
        awayTeam: n.awayTeam,
        league: n.league,
        prediction: n.prediction,
        // The feed does not label its market; these are result picks.
        predictionType: 'Match result',
        odds: n.odds,
        status,
        analysis: null,
        matchTime: toMatchTimeLabel(when.toISOString()),
        createdAt: when.toISOString(),
      },
    ];
  });
}
