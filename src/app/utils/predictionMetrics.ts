/**
 * The two numbers a prediction card can *derive* rather than store.
 *
 * A tip card shows a confidence percentage and a price. Those describe the
 * same event from two directions — the model's view and the market's — and
 * putting them side by side is the difference between a card that asserts
 * something and a card that shows its work:
 *
 *   • **Implied probability** is what the price says the chance is:
 *     `100 / decimal odds`. At 1.85 that is 54%. It is not a prediction and it
 *     is not de-vigged (the bookmaker's margin is still inside it), which is
 *     why it is labelled "implies" and never "chance".
 *   • **Edge** is the gap between the model and the market, in percentage
 *     points. A model at 74% against a 54% implied price is a 20-point edge —
 *     the pick is priced as an underdog relative to how confident the model is.
 *     A *negative* edge is just as informative: the model likes the pick less
 *     than the market does, and the card should say so rather than bury it.
 *
 * Both are pure functions of values already on the card, so nothing here can
 * go stale, drift from a feed, or need a network call. They are also the only
 * two places a "value" claim could be invented, which is why they live in a
 * tested module with an explicit minimum: below `VALUE_EDGE_MIN` points the gap
 * is noise, and the card stays silent.
 */

/** Gap in points below which model-vs-market is noise, not a signal. */
export const VALUE_EDGE_MIN = 5;

export type ConfidenceBand = 'strong' | 'fair' | 'cautious';

/**
 * What the decimal price says the chance is, as a whole percentage.
 *
 * Returns null — never a guess — for anything that is not a usable decimal
 * price: missing, zero, negative, or outside the range a match market can
 * plausibly occupy. American prices ("-185", "+154") are rejected rather than
 * parsed, because `parseFloat('-185')` is a valid number that would silently
 * become a negative probability.
 */
export function impliedProbability(odds: unknown): number | null {
  const value =
    typeof odds === 'number'
      ? odds
      : typeof odds === 'string' && odds.trim() !== ''
        ? Number(odds.trim())
        : Number.NaN;
  if (!Number.isFinite(value)) return null;
  // Decimal odds: 1.01 (99% implied) to 50 (2% implied). Anything outside is
  // either not decimal, not a match market, or a parse accident.
  if (value <= 1 || value > 50) return null;
  const pct = Math.round(100 / value);
  return pct >= 1 && pct <= 99 ? pct : null;
}

/**
 * Model confidence minus market-implied probability, in points.
 *
 * Positive means the model is more confident than the price; negative means
 * less. Null when either side is unknown — an edge against nothing is not an
 * edge.
 */
export function valueEdgePoints(confidence: unknown, implied: number | null): number | null {
  if (implied == null) return null;
  const model = typeof confidence === 'number' ? confidence : Number(confidence);
  if (!Number.isFinite(model)) return null;
  return Math.round(model - implied);
}

/**
 * Band for the confidence meter. Thresholds are the ones the card renders:
 * 70+ reads as a strong pick, 55–69 as fair, below that as cautious. They are
 * presentation only — nothing else in the app branches on them.
 */
export function confidenceBand(confidence: unknown): ConfidenceBand {
  const value = typeof confidence === 'number' ? confidence : Number(confidence);
  if (!Number.isFinite(value)) return 'cautious';
  if (value >= 70) return 'strong';
  if (value >= 55) return 'fair';
  return 'cautious';
}

/** Human label for a band, shown beside the meter. */
export function confidenceBandLabel(band: ConfidenceBand): string {
  return band === 'strong' ? 'Strong' : band === 'fair' ? 'Fair' : 'Cautious';
}

/**
 * The market a pick belongs to, phrased for the card's pick heading.
 *
 * `Prediction` carries a market slug only on some rows (`market: 'gg'` from the
 * provider, or a `pickCode` like `1X`), so this reads both and answers with
 * plain English. Undefined means "no idea" — the card then falls back to its
 * neutral "Pick" label rather than guessing at a market it cannot see.
 */
export function marketLabel(pickCode?: string | null, prediction?: string | null): string | undefined {
  // Slugs arrive as `over_25` / `btts-gg`; turn separators into spaces so the
  // word boundaries below actually see the words.
  const raw = `${pickCode ?? ''} ${prediction ?? ''}`.toLowerCase().replace(/[_-]+/g, ' ').trim();
  if (!raw) return undefined;
  const code = (pickCode ?? '').trim().toUpperCase();

  if (code === '1' || code === 'X' || code === '2') return 'Match result';
  if (code === '1X' || code === 'X2' || code === '12') return 'Double chance';

  if (/\b(over|under)\b|total goals|\bo\d(\.\d)?\b|\bu\d(\.\d)?\b/.test(raw)) return 'Total goals';
  if (/\bbtts\b|both teams to score|\bgg\b|\bng\b/.test(raw)) return 'Both teams to score';
  if (/\bdraw\b/.test(raw) && code === '') return 'Match result';
  if (/\b(home|away)\b/.test(raw)) return 'Match result';
  return undefined;
}

/**
 * Whether the model's read is far enough from the price to be worth printing.
 * Positive: model above the market. Negative: below. Noise returns null.
 */
export function valueEdgeLabel(edge: number | null): { text: string; above: boolean } | null {
  if (edge == null || Math.abs(edge) < VALUE_EDGE_MIN) return null;
  return {
    text: edge > 0 ? `+${edge} pts vs market` : `${edge} pts vs market`,
    above: edge > 0,
  };
}
