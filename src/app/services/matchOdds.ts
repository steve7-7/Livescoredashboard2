// Odds facade for the app.
//
// ESPN BET is the only odds source: prices come from ESPN's keyless,
// scoreboard-embedded feed aggregated server-side by `/api/matches/odds`
// (see ESPN_ODDS.md). The browser never calls a sportsbook directly, and
// there is no bookmaker-specific integration to enable or disable.
//
// The types and helpers below stay provider-agnostic on purpose so every
// consumer (the match-centre panel and the sport-page list rows) talks to one
// shape and does not care which book produced the numbers.

import { fetchEspnOdds, type EspnOddsOptions } from './espnOdds';

export interface MatchOdds {
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  kickoffAt?: string;
  homeOdds: number | null;
  drawOdds: number | null;
  awayOdds: number | null;
}

/**
 * Point-market detail on top of the moneyline. Rows from the ESPN feed carry
 * spread and over/under markets, which `MatchOdds` itself does not declare;
 * narrow a row to this when rendering them.
 */
export interface OddsPointMarkets {
  american?: { home: string | null; draw: string | null; away: string | null } | null;
  spread?: {
    line: number | null;
    homeOdds: number | null;
    awayOdds: number | null;
    homeAmerican?: string | null;
    awayAmerican?: string | null;
  } | null;
  total?: {
    line: number | null;
    overOdds: number | null;
    underOdds: number | null;
    overAmerican?: string | null;
    underAmerican?: string | null;
    /**
     * Opening snapshot, when the feed published one. Used only to report
     * movement ("opened 3.5 → now 2.5"); absent fields render nothing.
     */
    openLine?: number | null;
    openOverOdds?: number | null;
    openUnderOdds?: number | null;
  } | null;
}

export interface OddsResponse {
  success: boolean;
  bookmaker: string;
  oddsType: string;
  matches: MatchOdds[];
  error?: string;
  /** Non-fatal upstream notes (e.g. a board that failed but others answered). */
  warnings?: string[];
}

export interface OddsOptions {
  limit?: number;
  oddsType?: 'prematch' | 'live';
  /** Abort the request after this many ms. */
  timeoutMs?: number;
  /** App `Sport` value, used to narrow the slate. */
  sport?: string;
  /** League keys (`nfl`, `epl`, …) or ESPN board paths (`football/nfl`). */
  leagues?: string[];
  /** Cap rows per board (1-12), enabling multi-day backfill. */
  perLeague?: number;
  /** Day offsets to scan when `perLeague` is set (1-10). */
  days?: number;
}

/** Query the odds feed. Resolves to an unsuccessful response rather than throwing. */
export async function fetchOdds(opts: OddsOptions = {}): Promise<OddsResponse> {
  const espnOptions: EspnOddsOptions = {
    leagues: opts.leagues,
    sport: opts.sport,
    limit: opts.limit,
    oddsType: opts.oddsType,
    timeoutMs: opts.timeoutMs,
    perLeague: opts.perLeague,
    days: opts.days,
  };
  return fetchEspnOdds(espnOptions);
}

/**
 * Normalized "home|away" key used to de-duplicate and join odds rows.
 *
 * Must mirror `matchJoinKey` in hooks/useSportPageMatches.ts — that one keys the
 * fixture side of the join, this one keys the odds side, and a drift between
 * them silently drops every remote price.
 *
 * Exact equality alone is not always sufficient (a book may abbreviate a
 * side), so callers pair this with `fuzzyFindOdds` from services/teamMatch.
 */
export function teamPairKey(homeTeam: string, awayTeam: string): string {
  const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${norm(homeTeam)}|${norm(awayTeam)}`;
}

/** Decimal odds → implied probability percent, rounded to whole. */
export function impliedProbability(odds: number | null): number | null {
  if (odds == null || odds <= 1) return null;
  return Math.round((1 / odds) * 100);
}

/** Pick the favourite's label (home/draw/away). */
export function favouriteLabel(m: MatchOdds): 'home' | 'draw' | 'away' | null {
  const pairs: Array<['home' | 'draw' | 'away', number | null]> = [
    ['home', m.homeOdds],
    ['draw', m.drawOdds],
    ['away', m.awayOdds],
  ];
  let best: ['home' | 'draw' | 'away', number] | null = null;
  for (const [label, v] of pairs) {
    if (v == null) continue;
    if (!best || v < best[1]) best = [label, v];
  }
  return best ? best[0] : null;
}

export function formatOdds(odds: number | null): string {
  if (odds == null) return '—';
  return odds % 1 === 0 ? String(odds) : odds.toFixed(2);
}
