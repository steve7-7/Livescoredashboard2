// Team-name joining for odds and prediction feeds.
//
// Odds rows are published with the book's own spelling ("SEA Seahawks",
// "WAS Wizards", "Man City") while the fixtures this app renders come from
// ESPN and the seed data ("Seattle Seahawks", "Washington Wizards",
// "Manchester City"). Exact key equality therefore misses a lot of fixtures,
// so the odds surfaces fall back to this fuzzy comparison.
//
// Deliberately conservative: a missing price is recoverable, a price attached
// to the wrong fixture is not.

import type { MatchOdds } from './matchOdds';

const norm = (s: string) =>
  (s || '').toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s: string) => norm(s).split(' ').filter((t) => t.length >= 4);

/**
 * Fuzzy side-name equality.
 *
 * True when the normalized names are equal, one contains the other, or they
 * share enough significant words. Callers must check BOTH sides before
 * accepting a row.
 */
export function teamFuzzyMatch(a?: string | null, b?: string | null): boolean {
  const na = norm(a ?? '');
  const nb = norm(b ?? '');
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const ta = words(na);
  const tb = words(nb);
  if (!ta.length || !tb.length) return false;
  const shared = ta.filter((t) => tb.includes(t)).length;
  return shared > 0 && shared >= Math.min(ta.length, tb.length) * 0.6;
}

/**
 * Find the remote odds row for a fixture when the exact key missed.
 *
 * Only returns a row when *both* sides match and exactly one candidate
 * qualifies. Two candidates (e.g. a double-header between the same clubs)
 * resolves to nothing rather than guessing.
 */
export function fuzzyFindOdds<T extends MatchOdds>(
  rows: T[],
  homeTeam: string,
  awayTeam: string,
): T | null {
  const hits = rows.filter(
    (row) => teamFuzzyMatch(row.homeTeam, homeTeam) && teamFuzzyMatch(row.awayTeam, awayTeam),
  );
  return hits.length === 1 ? hits[0] : null;
}
