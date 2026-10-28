/**
 * What a set of prices actually says.
 *
 * Every number here is arithmetic on prices the feed published — no model, no
 * estimate, nothing that can drift from the board. The point is to make an
 * odds card readable: a price alone ("2.10") is a label, while the implied
 * chance ("47.6% — and the book is charging 4.3 points of margin") is a fact
 * the reader can compare against another book.
 *
 * Three conventions worth knowing before reading the code:
 *
 *   • **Implied probability is not a forecast.** `100 / decimal odds` includes
 *     the bookmaker's margin, so three sides of a 1X2 market sum to more than
 *     100%. That surplus is reported, not hidden.
 *   • **No-vig is a renormalisation, not a model.** Dividing each implied
 *     chance by their sum removes the margin proportionally. It is the
 *     fair-price estimate implied by a single book's own prices — a different
 *     book gives a different answer, which is why the best price is used.
 *   • **Movement needs an open price.** When ESPN publishes one, the drift is
 *     real; when it does not, this returns null rather than zero.
 */

import type { ProviderQuote } from '../../../shared/espnOdds';

export type Side = 'home' | 'draw' | 'away';

export interface Prices {
  home: number | null;
  draw: number | null;
  away: number | null;
}

/** A named price, for "best available" callouts. */
export interface BestPrice {
  price: number;
  provider: string;
  side: Side;
}

/**
 * The chance a decimal price claims, in whole percent. Rejects anything that
 * cannot be a decimal match price (1.00 or below, above 50, NaN) — a
 * fabricated 0% is worse than a blank.
 */
export function impliedPct(price: number | null | undefined): number | null {
  if (price == null || !Number.isFinite(price) || price <= 1 || price > 50) return null;
  return Math.round(100 / price);
}

/**
 * Implied chances for the sides present, with the bookmaker's margin.
 *
 * `overround` is the surplus over 100: 0 means the book is pricing a fair
 * market exactly, 8 means it is charging eight points across the outcomes.
 * Null when fewer than two priced sides exist — a one-sided "market" has no
 * margin to measure.
 */
export function marketVig(prices: Prices): { implied: Prices; overround: number } | null {
  const sides: Side[] = ['home', 'draw', 'away'];
  const raw: Prices = { home: null, draw: null, away: null };
  let sum = 0;
  let count = 0;
  for (const side of sides) {
    const price = prices[side];
    if (price == null || !Number.isFinite(price) || price <= 1) continue;
    const share = 1 / price;
    raw[side] = share;
    sum += share;
    count += 1;
  }
  if (count < 2 || sum <= 0) return null;

  const pct = (share: number | null) =>
    share == null ? null : Math.round((share / sum) * 1000) / 10;
  return {
    implied: { home: pct(raw.home), draw: pct(raw.draw), away: pct(raw.away) },
    overround: Math.round((sum - 1) * 1000) / 10,
  };
}

/**
 * No-vig (fair) price per side: the implied chance with the margin divided
 * out, expressed back as a decimal price.
 *
 * Reported to two decimals and never below 1.01, so it can sit beside a real
 * price without a reader mistaking it for one this app offers.
 */
export function fairPrices(prices: Prices): Prices {
  const vig = marketVig(prices);
  if (!vig) return { home: null, draw: null, away: null };
  const fair = (pct: number | null) =>
    pct == null || pct <= 0 ? null : Math.max(1.01, Math.round((100 / pct) * 100) / 100);
  return {
    home: fair(vig.implied.home),
    draw: fair(vig.implied.draw),
    away: fair(vig.implied.away),
  };
}

/**
 * The best price for one side across every book that priced it, with the book
 * that published it. Ties keep the first quote — the list arrives in ESPN's
 * preference order, so "first" is a stable, meaningful choice.
 */
export function bestPrice(quotes: ProviderQuote[], side: Side): BestPrice | null {
  let best: BestPrice | null = null;
  for (const quote of quotes) {
    const price = quote[side];
    if (price == null || !Number.isFinite(price) || price <= 1) continue;
    if (!best || price > best.price) best = { price, provider: quote.provider, side };
  }
  return best;
}

/** Best minus worst price for one side; null unless at least two books priced it. */
export function priceSpread(quotes: ProviderQuote[], side: Side): number | null {
  const prices = quotes
    .map((quote) => quote[side])
    .filter((price): price is number => price != null && Number.isFinite(price) && price > 1);
  if (prices.length < 2) return null;
  const spread = Math.max(...prices) - Math.min(...prices);
  return Math.round(spread * 100) / 100;
}

export type MoveDirection = 'up' | 'down' | 'flat';

export interface PriceMove {
  direction: MoveDirection;
  /** Absolute change in decimal price, 2dp. */
  delta: number;
  /** Share of the opening price the drift represents, in percent. */
  pct: number;
  text: string;
}

/**
 * Drift from an opening price to the current one.
 *
 * A price going *up* means the book now thinks the outcome is *less* likely —
 * which is why the card labels the number, not an opinion: "1.64 → 1.76" is a
 * fact, "steam" is not. Movements below a cent are reported as flat, because
 * rounding noise is not a signal.
 */
export function priceMove(open: number | null | undefined, current: number | null | undefined): PriceMove | null {
  if (open == null || current == null) return null;
  if (!Number.isFinite(open) || !Number.isFinite(current) || open <= 1 || current <= 1) return null;
  const delta = Math.round((current - open) * 100) / 100;
  if (Math.abs(delta) < 0.01) return { direction: 'flat', delta: 0, pct: 0, text: 'Unchanged' };
  const pct = Math.round((delta / open) * 1000) / 10;
  return {
    direction: delta > 0 ? 'up' : 'down',
    delta,
    pct,
    text: `${delta > 0 ? '+' : ''}${delta.toFixed(2)} since open`,
  };
}

/**
 * Whether a comparison is worth showing. One book is a price, not a
 * comparison — the dialog says so instead of rendering a table with one row.
 */
export function comparableBooks(quotes: ProviderQuote[]): boolean {
  const named = new Set(quotes.filter((quote) => quote.home ?? quote.draw ?? quote.away).map((q) => q.provider));
  return named.size > 1;
}
