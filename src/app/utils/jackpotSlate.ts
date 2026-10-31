/**
 * The jackpot slate.
 *
 * A football jackpot is a fixed list of fixtures — thirteen in the classic
 * format, more in the mega versions — where a punter has to call the result of
 * every single match. The pools are a big search term in Kenya, Nigeria,
 * Tanzania and Ghana ("jackpot predictions", "mega jackpot tips"), and the two
 * prediction pages had nothing on them that answered it.
 *
 * There is no jackpot feed wired into this app: no bookmaker publishes the
 * official list through any of the providers ScoreHub reads. So this module
 * does the only honest thing available — it builds the *shape* of a jackpot
 * from data the site already has, real published 1X2 prices, and the page says
 * exactly that. What it never does:
 *
 *   • invent a leg the odds feed does not have a price for;
 *   • call its list "the SportPesa jackpot" or any other bookmaker's;
 *   • pick an outcome itself — the highlighted side is the shortest price on
 *     that fixture, which is a fact about the market, not a tip.
 *
 * If an official jackpot list is ever wired in, it replaces this builder: the
 * page already renders a numbered, priced slip, so the change is the source of
 * the rows and nothing else.
 */
import type { EspnMatchOdds } from '@/app/services/espnOdds';

/** Classic jackpot size — the number of legs a punter has to call. */
export const JACKPOT_LEGS = 13;
/**
 * Legs one competition may contribute.
 *
 * A slate built strictly by kickoff order is one Saturday's Premier League
 * card; a real jackpot spreads across competitions. Capping each league keeps
 * the slip varied, and the leftovers backfill it when the board is thin.
 */
export const JACKPOT_MAX_PER_LEAGUE = 2;
/**
 * Below this the section is not a jackpot, it is a handful of fixtures with a
 * misleading heading — so the board renders nothing instead.
 */
export const JACKPOT_MIN_LEGS = 6;

export type JackpotOutcome = 'home' | 'draw' | 'away';

export interface JackpotLeg {
  /** Provider event id — the slip's row identity, and the match-centre link. */
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  /** ISO kickoff instant. Every leg has one: a slip cannot be ordered without. */
  kickoffAt: string;
  prices: { home: number; draw: number; away: number };
  /** Shortest price on this fixture — the market's own favourite. */
  favourite: JackpotOutcome;
  favouritePrice: number;
}

export interface JackpotOptions {
  /** Clock for "is this fixture still ahead of us". Default: now. */
  now?: Date;
  /** How many legs the slip asks for. Default: `JACKPOT_LEGS`. */
  legs?: number;
}

/** A price a punter could actually take: finite and above evens-return (1.0). */
function usablePrice(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 1;
}

function kickoffMs(row: EspnMatchOdds): number | null {
  if (!row.kickoffAt) return null;
  const ms = Date.parse(row.kickoffAt);
  return Number.isFinite(ms) ? ms : null;
}

const teamKey = (row: { homeTeam: string; awayTeam: string }) =>
  `${(row.homeTeam || '').trim().toLowerCase()}|${(row.awayTeam || '').trim().toLowerCase()}`;

/**
 * The priced 3-way fixtures that could stand as jackpot legs, soonest first.
 *
 * Exported so the board can say how many fixtures it had to choose from — a
 * three-leg answer to "why is the slip short" is better than a bare empty
 * state.
 */
export function jackpotCandidates(rows: readonly EspnMatchOdds[], now: Date = new Date()): EspnMatchOdds[] {
  const cutoff = now.getTime();
  const seen = new Set<string>();
  const out: EspnMatchOdds[] = [];

  for (const row of rows) {
    // Jackpots are football, three-way, and always pre-match. A two-way market
    // has no draw to call, and a fixture already under way cannot be backed.
    if (row.sport !== 'soccer') continue;
    if (!usablePrice(row.homeOdds) || !usablePrice(row.drawOdds) || !usablePrice(row.awayOdds)) continue;
    const kickoff = kickoffMs(row);
    if (kickoff == null || kickoff <= cutoff) continue;
    const key = teamKey(row);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }

  return out.sort((a, b) => (kickoffMs(a) ?? 0) - (kickoffMs(b) ?? 0));
}

/** The shortest-priced side of a fixture, and its price. */
function favouriteOf(row: EspnMatchOdds): { favourite: JackpotOutcome; price: number } {
  const sides: Array<{ favourite: JackpotOutcome; price: number }> = [
    { favourite: 'home', price: row.homeOdds as number },
    { favourite: 'draw', price: row.drawOdds as number },
    { favourite: 'away', price: row.awayOdds as number },
  ];
  return sides.reduce((best, side) => (side.price < best.price ? side : best));
}

function toLeg(row: EspnMatchOdds): JackpotLeg {
  const { favourite, price } = favouriteOf(row);
  return {
    id: row.id,
    homeTeam: row.homeTeam,
    awayTeam: row.awayTeam,
    league: row.league,
    kickoffAt: row.kickoffAt as string,
    prices: { home: row.homeOdds as number, draw: row.drawOdds as number, away: row.awayOdds as number },
    favourite,
    favouritePrice: price,
  };
}

/**
 * Build a jackpot-shaped slip out of priced fixtures.
 *
 * Two passes: fill the slip spread across competitions (`JACKPOT_MAX_PER_LEAGUE`
 * apiece, soonest kickoff first), then backfill any unfilled legs from the
 * fixtures that lost their place to the cap — so a board with two competitions
 * on it still produces a full slip rather than an eight-leg stub. The final
 * list is in kickoff order, which is how a slip is read.
 */
export function buildJackpotSlate(
  rows: readonly EspnMatchOdds[],
  options: JackpotOptions = {},
): JackpotLeg[] {
  const legs = Math.max(1, options.legs ?? JACKPOT_LEGS);
  const candidates = jackpotCandidates(rows, options.now ?? new Date());

  const perLeague = new Map<string, number>();
  const chosen: EspnMatchOdds[] = [];
  const capped: EspnMatchOdds[] = [];

  for (const row of candidates) {
    if (chosen.length >= legs) break;
    const used = perLeague.get(row.league) ?? 0;
    if (used >= JACKPOT_MAX_PER_LEAGUE) {
      capped.push(row);
      continue;
    }
    perLeague.set(row.league, used + 1);
    chosen.push(row);
  }

  if (chosen.length < legs) {
    for (const row of capped) {
      if (chosen.length >= legs) break;
      chosen.push(row);
    }
  }

  return chosen
    .sort((a, b) => (kickoffMs(a) ?? 0) - (kickoffMs(b) ?? 0))
    .map(toLeg);
}

/** Whether a built slate is long enough to publish under a jackpot heading. */
export function isPublishableSlip(legs: readonly JackpotLeg[]): boolean {
  return legs.length >= JACKPOT_MIN_LEGS;
}

/** "1", "X", "2" — the way a jackpot slip marks each leg. */
export function outcomeMark(outcome: JackpotOutcome): '1' | 'X' | '2' {
  return outcome === 'home' ? '1' : outcome === 'draw' ? 'X' : '2';
}
