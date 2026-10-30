// Betigolo Predictions API - Previous Results endpoint
// Routed through CORS proxy for browser compatibility

import { fetchSupabaseApi } from './supabaseApi';
import { formatOdds, parseOddsNumber } from '../utils/formatOdds';


export interface BetigoloResult {
  id?: string | number;
  home_team?: string;
  away_team?: string;
  home_team_name?: string;
  away_team_name?: string;
  home?: string;
  away?: string;
  home_score?: number;
  away_score?: number;
  score_home?: number;
  score_away?: number;
  result?: string;
  prediction?: string;
  pick?: string;
  tip?: string;
  date?: string;
  match_date?: string;
  match_dat?: string;
  league?: string;
  competition?: string;
  country?: string;
  country_name?: string;
  nation?: string;
  odds?: number | string;
  tip_odd?: number | string;
  fair_odd?: number | string;
  confidence?: number | string;
  tip_successful?: boolean;
  tip_profit?: number;
  status?: string;
  [key: string]: any;
}

/**
 * One row of Betigolo "history"/tips data.
 *
 * Shaped like {@link BetigoloResult}, but the live endpoint is not consistent:
 * it may return camelCase (`homeTeam`) as well as snake_case (`home_team`).
 * Exported so consumers (e.g. LiveTickerStrip) can type the rows they map over
 * instead of importing a name that does not exist.
 */
export type BetigoloHistory = BetigoloResult;

const demoHistory: BetigoloResult[] = [
  { id: 'demo-1', home_team: 'Manchester City', away_team: 'Liverpool', home_score: 2, away_score: 1, prediction: 'Home Win', result: 'home', league: 'Premier League', country: 'England', odds: '1.72', date: '2026-03-18' },
  { id: 'demo-2', home_team: 'Arsenal', away_team: 'Chelsea', home_score: 2, away_score: 0, prediction: 'Home Win', result: 'home', league: 'Premier League', country: 'England', odds: '1.65', date: '2026-03-17' },
  { id: 'demo-3', home_team: 'Barcelona', away_team: 'Atletico Madrid', home_score: 1, away_score: 1, prediction: 'Draw', result: 'draw', league: 'La Liga', country: 'Spain', odds: '3.20', date: '2026-03-16' },
  { id: 'demo-4', home_team: 'Bayern Munich', away_team: 'Dortmund', home_score: 3, away_score: 1, prediction: 'Home Win', result: 'home', league: 'Bundesliga', country: 'Germany', odds: '1.58', date: '2026-03-15' },
  { id: 'demo-5', home_team: 'Inter Milan', away_team: 'AC Milan', home_score: 0, away_score: 1, prediction: 'Away Win', result: 'away', league: 'Serie A', country: 'Italy', odds: '2.35', date: '2026-03-14' },
  { id: 'demo-6', home_team: 'PSG', away_team: 'Marseille', home_score: 2, away_score: 0, prediction: 'Home Win', result: 'home', league: 'Ligue 1', country: 'France', odds: '1.45', date: '2026-03-13' },
];

/**
 * Envelope keys this provider has been seen (or is plausibly able) to wrap its
 * rows in. RapidAPI resellers rewrite their response shape without notice, so
 * this list is deliberately wider than the three keys the first version probed.
 */
const ROW_KEYS = ['data', 'history', 'predictions', 'results', 'matches', 'sample', 'tips', 'items', 'records', 'rows'];

/**
 * Pulls the row array out of whatever envelope the feed replied with.
 *
 * This is the bug behind "Prediction history is currently unavailable": the
 * helper used to probe only `data` / `history` / `predictions`, so a perfectly
 * successful 200 whose rows arrived under `results`, `tips` or a nested
 * `{ data: { results: [] } }` was read as "no history". The caller could not
 * tell that apart from an outage, because both produced a non-empty `error`.
 * `getPreviousResults` next door already probed permissively for this exact
 * reason; both readers now share one implementation.
 */
export function extractBetigoloRows(payload: unknown, depth = 0): BetigoloResult[] {
  if (Array.isArray(payload)) return payload as BetigoloResult[];
  if (!payload || typeof payload !== 'object' || depth > 2) return [];

  const record = payload as Record<string, unknown>;

  for (const key of ROW_KEYS) {
    const value = record[key];
    if (Array.isArray(value) && value.length > 0) return value as BetigoloResult[];
  }

  // Wrappers like `{ data: { results: [...] } }`. Bounded by `depth` so a
  // self-referencing body cannot spin here.
  for (const key of ROW_KEYS) {
    const value = record[key];
    if (value && typeof value === 'object') {
      const found = extractBetigoloRows(value, depth + 1);
      if (found.length > 0) return found;
    }
  }

  // Last resort: an envelope key nobody has seen yet. Returning the first array
  // of objects beats reporting "no history" for a reply that plainly has rows.
  for (const value of Object.values(record)) {
    if (Array.isArray(value) && value.length > 0) return value as BetigoloResult[];
  }

  return [];
}

/** True only when a value is a real score, not a missing field or a null. */
function isScore(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return false;
  return Number.isFinite(Number(value));
}

/**
 * Whether a raw row records a settled outcome.
 *
 * `normalizeBetigoloResult` has to return *some* verdict, and its last resort is
 * `homeScore >= awayScore ? 'win' : 'loss'`. For a row carrying no scores and no
 * verdict — exactly what an un-settled or differently-shaped row looks like —
 * every score reads as 0-0 and every row becomes a **win**. That silently turns
 * a partial feed into a 100% strike rate on a page that publishes one, so
 * surfaces that show a record must filter on this rather than trusting the
 * normalizer's fallback.
 */
export function isSettledBetigoloRow(r: BetigoloResult): boolean {
  if (typeof r.tip_successful === 'boolean' || typeof r.tipSuccessful === 'boolean') return true;
  if (typeof r.tip_profit === 'number' || typeof r.tipProfit === 'number') return true;

  const hasScore =
    (isScore(r.home_score) && isScore(r.away_score)) ||
    (isScore(r.homeScore) && isScore(r.awayScore)) ||
    (isScore(r.score_home) && isScore(r.score_away));
  if (hasScore) return true;

  const raw = typeof r.result === 'string' ? r.result.trim().toLowerCase() : '';
  if (!raw) return false;
  // The live feed sends `result` as "0-0 (0-0)" — full time, then half time in
  // parentheses — so this has to match the score at the start of the string
  // rather than require the whole of it to be a scoreline.
  if (/^\d+\s*[-:]\s*\d+/.test(raw)) return true;
  return ['win', 'won', 'loss', 'lost', 'home', 'away', 'draw', 'push', 'void', '1', '2', 'x'].includes(raw);
}

/**
 * Fetches history/tips from Betigolo history endpoint
 * For use in LiveTickerStrip and other components
 */
export interface BetigoloHistoryOptions {
  /**
   * Whether an unavailable feed falls back to `demoHistory`.
   *
   * Defaults to true, which is what the ticker and hero surfaces want: a demo
   * row is better than an empty strip there. The *results* table passes false —
   * a settled track record must never be padded with invented fixtures, because
   * those rows feed a published win rate.
   */
  fallbackToDemo?: boolean;
}

export async function getBetigoloHistory(
  options: BetigoloHistoryOptions = {},
): Promise<{
  data: BetigoloResult[] | null;
  error: string | null;
  rawResponse: any;
}> {
  const { fallbackToDemo = true } = options;
  /** Empty when the caller forbids demo rows, so the fallbacks below are inert. */
  const fallback = fallbackToDemo ? demoHistory : [];

  try {
    const response = await fetchSupabaseApi<any>('betigoloHistory');

    // An empty upstream body resolves to null; without this guard the
    // `res.data.data` probe below throws and the catch reports
    // "Cannot read properties of null" as if it were an API error.
    if (!response) {
      return {
        data: fallback,
        error: fallbackToDemo
          ? 'History feed returned an empty response; showing demo history.'
          : 'History feed returned an empty response.',
        rawResponse: null,
      };
    }

    const res = { data: response, error: null as string | null };

    const historyData = extractBetigoloRows(res.data);

    return {
      data: historyData.length > 0 ? historyData : fallback,
      error:
        historyData.length > 0
          ? null
          : fallbackToDemo
            ? 'No prediction history found; showing demo history.'
            : 'No prediction history found.',
      rawResponse: res.data,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    return { data: fallback, error: errorMsg, rawResponse: null };
  }
}

/**
 * Fetches previous results from Betigolo sample endpoint
 * Returns raw response body for debugging / inspection UI
 */
export async function getPreviousResults(): Promise<{
  data: BetigoloResult[] | null;
  rawResponse: any;
  rawText?: string;
  usedProxy?: string;
  error: string | null;
  status?: number;
  endpoint: string;
  debug?: any;
}> {
  const endpoint = 'supabase://rapidapi?service=betigoloSample';
  let response: any;
  try {
    response = await fetchSupabaseApi<any>('betigoloSample');
  } catch (error) {
    return {
      data: demoHistory,
      rawResponse: null,
      error: error instanceof Error ? error.message : 'Supabase API request failed',
      endpoint,
      usedProxy: 'supabase',
    };
  }

  const res = { data: response, proxy: 'supabase' as const, error: null as string | null };

  const rawText = undefined;
  const debug = { proxy: res.proxy };

  if (!res.data) {
    return { 
      data: null, 
      rawResponse: rawText || null,
      rawText,
      usedProxy: res.proxy,
      error: res.error || 'No data received',
      status: undefined,
      endpoint,
      debug
    };
  }

  // Try multiple shapes - be very permissive
  const arr = extractBetigoloRows(res.data);

  return { 
    data: arr, 
    rawResponse: res.data,
    rawText,
    usedProxy: res.proxy,
    error: arr.length === 0 ? 'API returned valid JSON but no prediction array was found. Showing raw response instead.' : null,
    status: undefined,
    endpoint,
    debug,
  };
}

export function normalizeBetigoloResult(r: BetigoloResult, index: number) {
  // The live endpoint is not consistent about casing — `BetigoloResult`'s own
  // docstring notes it can return `homeTeam` as well as `home_team`. Reading
  // only the snake_case names silently produced "Home Team vs Away Team".
  const homeTeam = r.home_team_name || r.homeTeamName || r.home_team || r.homeTeam || r.home || 'Home Team';
  const awayTeam = r.away_team_name || r.awayTeamName || r.away_team || r.awayTeam || r.away || 'Away Team';

  const scoreMatch = typeof r.result === 'string'
    ? r.result.match(/^(\d+)\s*-\s*(\d+)/)
    : null;
  const homeScore = Number(r.home_score ?? r.homeScore ?? r.score_home ?? scoreMatch?.[1] ?? 0);
  const awayScore = Number(r.away_score ?? r.awayScore ?? r.score_away ?? scoreMatch?.[2] ?? 0);

  const prediction = r.prediction || r.pick || r.tip || 'Match Result';
  const odds = formatOdds(r.odds ?? r.tip_odd ?? r.tipOdd ?? r.fair_odd ?? r.fairOdd, prediction);
  const confidence = typeof r.confidence === 'number'
    ? r.confidence
    : Math.round(70 + (index % 5) * 3);

  let outcome: 'win' | 'loss' | 'push' = 'push';
  const rawResult = (r.result || '').toString().toLowerCase();

  if (r.tip_successful === true || r.tipSuccessful === true || (typeof r.tip_profit === 'number' && r.tip_profit > 0) || (typeof r.tipProfit === 'number' && r.tipProfit > 0) || rawResult.includes('win') || rawResult === '1' || rawResult === 'home') {
    outcome = 'win';
  } else if (r.tip_successful === false || r.tipSuccessful === false || (typeof r.tip_profit === 'number' && r.tip_profit < 0) || (typeof r.tipProfit === 'number' && r.tipProfit < 0) || rawResult.includes('loss') || rawResult === '2' || rawResult === 'away') {
    outcome = 'loss';
  } else if (homeScore > awayScore && (prediction.toLowerCase().includes('home') || prediction.toLowerCase().includes('win'))) {
    outcome = 'win';
  } else if (awayScore > homeScore && (prediction.toLowerCase().includes('away') || prediction.toLowerCase().includes('win'))) {
    outcome = 'win';
  } else if (homeScore === awayScore && prediction.toLowerCase().includes('draw')) {
    outcome = 'win';
  } else {
    outcome = homeScore >= awayScore ? 'win' : 'loss';
  }

  // A row with no published price used to be priced at a made-up 1.80, which
  // printed `Tip odds —` next to `+0.80u` and fed that figure into the win
  // record. A price the feed did not publish is not a price: `priced` is false,
  // the profit is `—` and the row is excluded from every money total (it still
  // counts as a win or a loss, because the outcome itself is real).
  const publishedOdds = parseOddsNumber(odds);
  const priced = Number.isFinite(publishedOdds) && publishedOdds > 1;
  const profit = !priced
    ? '—'
    : outcome === 'win'
      ? `+${(publishedOdds - 1).toFixed(2)}`
      : '-1.00';

  const country = r.country || r.country_name || r.nation || 'International';
  const league = r.league || r.competition || r.competitionName || 'Previous Matches';
  const date = r.date || r.match_date || r.matchDat || r.match_date_iso || r.match_dat || new Date(Date.now() - (index + 1) * 86400000 * 2).toISOString();

  const goalDiff = homeScore - awayScore;
  const goalDiffStr = goalDiff > 0 ? `+${goalDiff}` : String(goalDiff);

  let resultType: 'H' | 'D' | 'A' = 'D';
  if (homeScore > awayScore) resultType = 'H';
  else if (awayScore > homeScore) resultType = 'A';

  // `null`, not `0`: zero would silently mean "no profit" and inflate ROI by
  // padding the denominator. Every aggregate skips unpriced rows instead.
  const profitNum = !priced
    ? null
    : outcome === 'win'
      ? parseFloat((publishedOdds - 1).toFixed(2))
      : -1.00;

  return {
    id: `betigolo-${r.id || index}`,
    homeTeam,
    awayTeam,
    homeLogo: `https://ui-avatars.com/api/?name=${encodeURIComponent(homeTeam)}&bold=true&background=334155&color=fff&size=64`,
    awayLogo: `https://ui-avatars.com/api/?name=${encodeURIComponent(awayTeam)}&bold=true&background=475569&color=fff&size=64`,
    country,
    league,
    date,
    prediction,
    odds,
    confidence: Math.max(55, Math.min(95, confidence)),
    isPremium: true,
    homeScore,
    awayScore,
    outcome,
    /**
     * Whether the feed actually settled this row. `outcome` above is always
     * populated, but for an unscored, unverdicted row it is the normalizer's
     * fallback rather than a result — `outcome` alone must never be counted.
     */
    settled: isSettledBetigoloRow(r),
    profit,
    /**
     * False when the feed published no usable price: `profit` is then `—` and
     * this row is excluded from ROI, net profit and total return.
     */
    priced,
    goalDiff,
    goalDiffStr,
    resultType,
    profitNum,
    source: 'betigolo-api' as const,
  };
}

/** Normalized settled-history row shared by the history table and hero summary. */
export type NormalizedBetigoloResult = ReturnType<typeof normalizeBetigoloResult>;

export interface BetigoloHistorySummary {
  wins: number;
  losses: number;
  settled: number;
  /** Wins / (wins + losses), 0–100. Void rows are not in the feed. */
  winRate: number;
  /**
   * Return on investment over the *priced* rows only, 0–100. Unpriced rows are
   * excluded from both the profit and the stake, so a price-less pick cannot
   * dilute the record with a stake it never returned on.
   */
  roi: number;
  netProfit: number;
  /** Mean published price across priced rows; 0 when none carry a price. */
  averageOdds: number;
  /** Gross return over priced rows (profit + returned stake). */
  totalReturn: number;
  /** Units staked on priced rows — the ROI denominator. */
  staked: number;
  /** Rows whose feed row carried no price; withheld from the money figures. */
  unpriced: number;
  /**
   * Current run, most recent result first. Derived from `date` order, never
   * from feed order: the API does not guarantee it is sorted, so reading the
   * tail of the array could report the streak at some arbitrary position.
   */
  streak: { result: 'won' | 'lost'; length: number } | null;
}

/** Newest first, by `date`. Unparseable dates sort last. */
function newestFirst(rows: readonly NormalizedBetigoloResult[]): NormalizedBetigoloResult[] {
  const when = (row: NormalizedBetigoloResult) => {
    const ms = new Date(row.date).getTime();
    return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
  };
  return [...rows].sort((a, b) => when(b) - when(a));
}

/** Leading run of identical outcomes in newest-first order. */
function streakOf(
  rows: readonly NormalizedBetigoloResult[],
): { result: 'won' | 'lost'; length: number } | null {
  if (rows.length === 0) return null;
  const result = rows[0].outcome === 'win' ? 'won' : 'lost';
  let length = 0;
  for (const row of rows) {
    if ((row.outcome === 'win' ? 'won' : 'lost') !== result) break;
    length += 1;
  }
  return { result, length };
}

/**
 * One-unit flat-stake history metrics.
 *
 * Two rules keep the record honest:
 *
 *   • **Unpriced rows are withheld from every money figure** (`netProfit`,
 *     `totalReturn`, `roi`, `averageOdds`) but still counted in `wins` /
 *     `losses`, because the outcome is real even when the price is missing.
 *   • **`roi` divides by stakes actually placed** (`staked`), not by every row,
 *     so a row with no price cannot inflate it.
 */
export function summarizeBetigoloHistory(rows: readonly NormalizedBetigoloResult[]): BetigoloHistorySummary {
  const wins = rows.filter((row) => row.outcome === 'win').length;
  const losses = rows.filter((row) => row.outcome === 'loss').length;
  const decided = wins + losses;

  const pricedRows = rows.filter((row) => row.profitNum != null);
  const profitOf = (row: NormalizedBetigoloResult) => row.profitNum ?? 0;
  const netProfit = pricedRows.reduce((total, row) => total + profitOf(row), 0);
  const staked = pricedRows.length;
  const prices = pricedRows
    .map((row) => parseFloat(row.odds))
    .filter((price) => Number.isFinite(price) && price > 1);

  return {
    wins,
    losses,
    settled: rows.length,
    winRate: decided > 0 ? (wins / decided) * 100 : 0,
    roi: staked > 0 ? (netProfit / staked) * 100 : 0,
    netProfit,
    averageOdds: prices.length ? prices.reduce((total, price) => total + price, 0) / prices.length : 0,
    totalReturn: netProfit + staked,
    staked,
    unpriced: rows.length - pricedRows.length,
    streak: streakOf(newestFirst(rows)),
  };
}
