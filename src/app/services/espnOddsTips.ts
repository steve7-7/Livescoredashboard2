// A tips source for the `/sure-bets` board that costs no extra subscription:
// ESPN's own pre-match odds board (`/api/matches/odds`).
//
// Why this exists. Every pick on that board used to come from one RapidAPI
// reseller (`today-football-prediction`), with a second reseller as backup.
// Both are metered per month on this project's plan, and when they run dry the
// board goes blank — no picks, and therefore no leagues either, because the
// league filter is derived from the tips on screen.
//
// ESPN's *forecast* endpoints are no help: `…/predictor` and `…/probabilities`
// answer 400 "not supported for sport: soccer" for every league tested. Its
// *odds* board, though, is keyless, already proxied by this app, and returns
// real prices for twelve soccer competitions in one call. A price is not a
// probability, so the three prices are normalised — margin-free — and the
// shortest one names the pick. Every number on the resulting card therefore
// comes from a real quote; nothing is modelled or filled in here.
//
// Two rules keep it honest:
//
//   • **No pick without a full three-way market.** A fixture with a missing
//     side, a level market, or no kickoff time is skipped rather than given a
//     default.
//   • **The price is the bookmaker's, the probability is derived.** The card's
//     analysis line says the chance is the quote with the margin removed, so a
//     reader can tell a consensus price from a model forecast.

import type { EspnFixtureRef, FormResult, Tip } from '@/types/goaledge';
import { boardRefFor } from './espnBoardQuotes';
import type { EspnMatchOdds } from './espnOdds';
import { fetchEspnOdds } from './espnOdds';
import { confidenceLabelFor, toMatchTimeLabel } from './predictionTips';
import { getLeagueMeta, leagueFlagEmoji } from './leagueMeta';

/**
 * Soccer boards the tips board reads. These are the same paths `/api/matches/odds`
 * serves elsewhere in the app, so nothing new is exposed upstream — only the
 * secondary boards are added, because the point of this source is *more*
 * leagues on the filter than the resellers can supply.
 */
export const SOCCER_TIP_LEAGUES: string[] = [
  'soccer/eng.1',
  'soccer/esp.1',
  'soccer/ita.1',
  'soccer/ger.1',
  'soccer/fra.1',
  'soccer/uefa.champions',
  'soccer/uefa.europa',
  'soccer/usa.1',
  'soccer/ned.1',
  'soccer/por.1',
  'soccer/mex.1',
  'soccer/bra.1',
];

export type TipOutcome = 'home' | 'draw' | 'away';

/** A three-way split that sums to one after the bookmaker margin is removed. */
export interface MarginFreeSplit {
  home: number;
  draw: number;
  away: number;
}

const OUTCOMES: TipOutcome[] = ['home', 'draw', 'away'];

function usablePrice(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 1 ? value : null;
}

function pricesOf(row: Pick<EspnMatchOdds, 'homeOdds' | 'drawOdds' | 'awayOdds'>): Record<TipOutcome, number> | null {
  const home = usablePrice(row.homeOdds);
  const draw = usablePrice(row.drawOdds);
  const away = usablePrice(row.awayOdds);
  if (home == null || draw == null || away == null) return null;
  return { home, draw, away };
}

/**
 * The three quoted prices turned into probabilities that sum to one.
 *
 * Decimal 1X2 prices always imply more than 100% — that excess is the
 * bookmaker's margin, not a belief about the match. Dividing each `1 / price`
 * by their total removes it, which is the standard way to read a market as a
 * forecast. Returns null when any side is unpriced (a partial market cannot be
 * normalised).
 */
export function marginFreeSplit(
  row: Pick<EspnMatchOdds, 'homeOdds' | 'drawOdds' | 'awayOdds'>,
): MarginFreeSplit | null {
  const prices = pricesOf(row);
  if (!prices) return null;
  const raw = {
    home: 1 / prices.home,
    draw: 1 / prices.draw,
    away: 1 / prices.away,
  };
  const total = raw.home + raw.draw + raw.away;
  if (!Number.isFinite(total) || total <= 0) return null;
  return { home: raw.home / total, draw: raw.draw / total, away: raw.away / total };
}

/**
 * The outcome the market favours most.
 *
 * Null on a tie: two equally priced sides is a coin toss, not a tip, and the
 * caller should skip the fixture rather than let array order decide.
 */
export function favouriteOf(split: MarginFreeSplit): TipOutcome | null {
  let best: TipOutcome | null = null;
  for (const outcome of OUTCOMES) {
    if (best == null || split[outcome] > split[best]) best = outcome;
  }
  if (!best) return null;
  const tied = OUTCOMES.filter((outcome) => Math.abs(split[outcome] - split[best as TipOutcome]) < 1e-9);
  return tied.length > 1 ? null : best;
}

/** The card's selection, spelled out: `"Arsenal to win"` or `"Draw"`. */
export function selectionFor(outcome: TipOutcome, homeTeam: string, awayTeam: string): string {
  if (outcome === 'draw') return 'Draw';
  return `${outcome === 'home' ? homeTeam : awayTeam} to win`;
}

/** Two-decimal decimal price, or null when the price cannot be shown as one. */
export function priceLabel(value: unknown): string | null {
  const price = usablePrice(value);
  if (price == null) return null;
  return price.toFixed(2);
}

function formOf(list: unknown): FormResult[] {
  if (!Array.isArray(list)) return [];
  return list.filter((letter): letter is FormResult => letter === 'W' || letter === 'D' || letter === 'L');
}

/** `W W D L W` → `"WWDLW"`, or null when ESPN published no results. */
function formLabel(form: FormResult[]): string | null {
  return form.length ? form.join('') : null;
}

function kickoffOf(row: Pick<EspnMatchOdds, 'kickoffAt'>): number | null {
  if (!row.kickoffAt) return null;
  const ms = Date.parse(row.kickoffAt);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * One odds row → one card, or null when the row cannot be an honest tip.
 *
 * Skipped: a row that is not soccer, a missing team name, an incomplete or
 * level three-way market, or no usable kickoff (more than three hours past —
 * a fixture already under way is not a tip — or unparseable).
 */
/** The row's ESPN coordinates as plain strings, or null when any is missing. */
function fixtureRefOf(row: EspnMatchOdds): EspnFixtureRef | null {
  const ref = boardRefFor(row);
  if (!ref) return null;
  return {
    sport: String(ref.sport),
    league: String(ref.league),
    eventId: String(ref.eventId),
    competitionId: String(ref.competitionId),
  };
}

export function tipFromOddsRow(row: EspnMatchOdds, now: number = Date.now()): Tip | null {
  if (!row || typeof row !== 'object') return null;
  if (row.sport && row.sport !== 'soccer') return null;

  const homeTeam = typeof row.homeTeam === 'string' ? row.homeTeam.trim() : '';
  const awayTeam = typeof row.awayTeam === 'string' ? row.awayTeam.trim() : '';
  if (!homeTeam || !awayTeam) return null;

  const split = marginFreeSplit(row);
  if (!split) return null;
  const favourite = favouriteOf(split);
  if (!favourite) return null;

  const priceOf: Record<TipOutcome, number | null> = {
    home: row.homeOdds,
    draw: row.drawOdds,
    away: row.awayOdds,
  };
  const odds = priceLabel(priceOf[favourite]);
  if (!odds) return null;

  const kickoff = kickoffOf(row);
  if (kickoff == null) return null;
  // Kickoff more than three hours past means the match is over or nearly so.
  if (kickoff < now - 3 * 60 * 60_000) return null;

  const matchTime = toMatchTimeLabel(row.kickoffAt);
  if (!matchTime) return null;

  const league = (typeof row.league === 'string' && row.league.trim()) || 'Football';
  const confidence = Math.max(1, Math.min(99, Math.round(split[favourite] * 100)));
  const selection = selectionFor(favourite, homeTeam, awayTeam);
  const homeForm = formOf(row.homeForm);
  const awayForm = formOf(row.awayForm);
  const homeFormLabel = formLabel(homeForm);
  const awayFormLabel = formLabel(awayForm);

  const formLine =
    homeFormLabel || awayFormLabel
      ? ` Current form — ${homeTeam} ${homeFormLabel ?? 'unpublished'}, ${awayTeam} ${awayFormLabel ?? 'unpublished'}.`
      : '';

  const eventId = row.eventId || row.id || `${homeTeam}-${awayTeam}`;

  return {
    id: `espn-tip-${eventId}`,
    homeTeam,
    awayTeam,
    league,
    country: getLeagueMeta(league).country || undefined,
    flag: leagueFlagEmoji(league),
    matchTime,
    odds,
    confidence,
    confidenceLabel: confidenceLabelFor(confidence),
    prediction: selection,
    predictionType: '1X2',
    status: 'upcoming',
    isPremium: false,
    // Named, because this pick is the market's consensus, not a model's.
    tipster: 'Market consensus',
    homeForm: homeForm.length ? homeForm : undefined,
    awayForm: awayForm.length ? awayForm : undefined,
    homeTeamCrest: row.homeLogo ?? undefined,
    awayTeamCrest: row.awayLogo ?? undefined,
    analysis:
      `ESPN's bookmakers price ${selection.toLowerCase()} at ${odds}. With the margin ` +
      `removed that reads as a ${confidence}% chance (home ${Math.round(split.home * 100)}%, ` +
      `draw ${Math.round(split.draw * 100)}%, away ${Math.round(split.away * 100)}%).` +
      `${formLine} The price is a real quote; the percentage is that quote normalised, not a forecast.`,
    headToHead: undefined,
    // The board row carries the ids, so the detail panel's price comparison
    // reads this exact fixture instead of scanning a scoreboard and fuzzy
    // matching two club names — a wrong match would show another match's odds.
    // `boardRefFor` returns nil unless all four are present, and types them
    // `unknown` because the API validator downstream accepts anything; here
    // they are strings by construction.
    espnRef: fixtureRefOf(row),
    kickoffAt: row.kickoffAt ?? null,
  };
}

export interface EspnOddsTipsOptions {
  /** Board paths to read; defaults to every soccer board the app serves. */
  leagues?: string[];
  /** Cap rows per board (1–12), which also enables the multi-day scan. */
  perLeague?: number;
  /** Day offsets to scan (1–10); defaults to three, so a quiet Monday still fills. */
  days?: number;
  /** Cap total tips after filtering. */
  limit?: number;
  /** Reference instant for the "already kicked off" guard. */
  now?: number;
  /** Abort the board request after this long; the server fans out. */
  timeoutMs?: number;
}

/**
 * Tips for the board, soonest kickoff first.
 *
 * Never throws: an unreachable endpoint, a reshaped payload or an empty slate
 * all resolve to `[]`, so the caller can distinguish "no tips" from "a crash"
 * without a try/catch of its own.
 */
export async function fetchEspnOddsTips(opts: EspnOddsTipsOptions = {}): Promise<Tip[]> {
  let matches: EspnMatchOdds[] = [];
  try {
    const response = await fetchEspnOdds({
      leagues: opts.leagues ?? SOCCER_TIP_LEAGUES,
      // A multi-day scan is only enabled when `perLeague` is set; without it
      // the server reads today's board alone, which is often already played.
      perLeague: opts.perLeague ?? 5,
      days: opts.days ?? 3,
      limit: opts.limit ?? 48,
      timeoutMs: opts.timeoutMs ?? 20000,
    });
    matches = Array.isArray(response?.matches) ? response.matches : [];
  } catch {
    return [];
  }

  const now = opts.now ?? Date.now();
  // Sorted on the kickoff instant *before* mapping: `Tip.matchTime` is a
  // display label (no year), so it cannot order a slate on its own.
  const ordered = [...matches].sort((a, b) => {
    const left = kickoffOf(a) ?? Number.MAX_SAFE_INTEGER;
    const right = kickoffOf(b) ?? Number.MAX_SAFE_INTEGER;
    return left - right;
  });

  const seen = new Set<string>();
  const tips: Tip[] = [];
  for (const row of ordered) {
    const tip = tipFromOddsRow(row, now);
    if (!tip) continue;
    // The server already de-dupes by event, but a caller may pass a board list
    // with overlapping paths; one card per fixture either way.
    if (seen.has(tip.id)) continue;
    seen.add(tip.id);
    tips.push(tip);
  }

  return opts.limit != null ? tips.slice(0, opts.limit) : tips;
}
