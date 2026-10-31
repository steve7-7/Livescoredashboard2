/**
 * The `Tip` model the ported prediction components were written against.
 *
 * These components arrived in `src/predictions/` without the module they import
 * their types from, so `tsc` could not compile them and CI went red on `main`.
 * This file reconstructs that contract from the components' own usage — every
 * field below is read somewhere in `src/predictions/`, and nothing is invented
 * beyond what they need. Keeping it a *type-only* module means it disappears at
 * build time.
 *
 * The mapping from this app's real prediction data onto `Tip` lives in
 * `src/app/services/predictionTips.ts`; nothing here holds mock data.
 */

/** Lifecycle of a published pick. `upcoming` is the only unsettled state they render. */
export type ApiStatus = 'live' | 'offline' | 'loading';

/** Result of a settled pick. */
export type TipStatus = 'upcoming' | 'won' | 'lost' | 'void';

/** One team's last-five form, newest last, as used by the form pills. */
export type FormResult = 'W' | 'D' | 'L';

/** Totals over the same finished games the form pills show. */
export interface FormStats {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  cleanSheets: number;
}

/** Mutual record between the two sides in a tip. */
export interface HeadToHeadRecord {
  /** Games counted — the tally is always out of this number. */
  games: number;
  homeWins: number;
  draws: number;
  awayWins: number;
}

export interface Tip {
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  /** League country, shown beside the flag. */
  country?: string;
  /** Flag image URL for the competition. */
  flag?: string;
  /**
   * Kick-off in the display format `MatchCountdown` parses, e.g.
   * "16 Jul, 01:08". Not ISO — the countdown regex expects this shape.
   */
  matchTime: string;
  /**
   * Decimal odds as a string. Kept as a string because it is rendered verbatim
   * and re-parsed for the stake calculator; the source feed returns it either
   * way round.
   */
  odds: string;
  /** 0–100. */
  confidence: number;
  /** Short word for the confidence band, e.g. "High". */
  confidenceLabel: string;
  /** The actual selection, e.g. "Arsenal to win". */
  prediction: string;
  /** Market label, e.g. "1X2" or "Both teams to score". */
  predictionType: string;
  status: TipStatus;
  isPremium?: boolean;
  tipster?: string;
  /** Last five results, oldest first. */
  homeForm?: FormResult[];
  awayForm?: FormResult[];
  homeTeamCrest?: string;
  awayTeamCrest?: string;
  analysis?: string | null;
  /** Free-text head-to-head summary shown in the detail panel. */
  headToHead?: string | null;
  /**
   * Mutual-record tally behind `headToHead`. Absent when ESPN has no completed
   * meeting between the sides — the panel hides the block rather than printing
   * a standing 3/2/1.
   */
  headToHeadRecord?: HeadToHeadRecord | null;
  /** Totals over the same games the form pills show. */
  homeFormStats?: FormStats | null;
  awayFormStats?: FormStats | null;
  /**
   * ESPN coordinates for this fixture's odds, when the source knew them.
   *
   * Present means the comparison table can read per-book prices with no
   * lookup; absent is not an error — the fixture is resolved from the league,
   * the two sides and the kickoff first.
   */
  espnRef?: EspnFixtureRef | null;
  /**
   * Kickoff as an ISO 8601 instant.
   *
   * `matchTime` is the *display* label ("16 Jul, 01:08") and is lossy — no
   * year, no zone — so anything that has to find the fixture upstream uses
   * this instead and treats a missing value as "cannot resolve".
   */
  kickoffAt?: string | null;
}

/** A fixture ESPN publishes: board segment, league slug and the two ids. */
export interface EspnFixtureRef {
  /** e.g. `soccer`. */
  sport: string;
  /** e.g. `eng.1`. */
  league: string;
  eventId: string;
  competitionId: string;
}

/** One bookmaker's price for a tip's selection. */
export interface BookmakerOdds {
  bookmaker: string;
  odds: number;
  /** Best price across the market — highlighted by the card. */
  isBest?: boolean;
  /** Deep link to the bookmaker's market, opened from the compare modal. */
  url?: string;
}

/**
 * Per-bookmaker prices for one tip.
 *
 * `tipId` is required because the listing maps the array into a
 * `Record<tipId, OddsComparison>` before passing it down to the cards.
 */
export interface OddsComparison {
  tipId: string;
  bookmakers: BookmakerOdds[];
  /** The single best row, hoisted so the modal need not sort. */
  best: BookmakerOdds;
  /** The price this app publishes for the tip, used for the "+x vs base" line. */
  baseOdds: number;
}

/** A live price move for one tip, shown as a trending arrow on the card. */
export interface LiveOddsData {
  odds: number;
  direction: 'up' | 'down' | 'flat';
}

/** One row of the odds-movement ticker. */
export interface OddsFeedItem {
  matchId: string;
  /** Epoch milliseconds; part of the React key. */
  timestamp: number;
  direction: 'up' | 'down';
  homeTeam: string;
  awayTeam?: string;
  oldOdds: number;
  newOdds: number;
  bookmaker: string;
}

/** Filter on the settled-results table. */
export type HistoryFilter = 'all' | 'won' | 'lost' | 'void';
