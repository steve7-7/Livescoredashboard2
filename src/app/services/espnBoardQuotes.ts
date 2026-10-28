/**
 * Per-fixture ESPN reads for the odds board.
 *
 * The board's own payload (`/api/matches/odds`) carries one price per side —
 * whatever book ESPN ranked first. Two things a tip card wants are not in it:
 * how the other books price the same fixture, and what ESPN's model thinks.
 * Both live on the core API behind `/api/espn`, one request per fixture.
 *
 * Two rules shape this module:
 *
 *   • **Bounded concurrency.** A full board is ~18 fixtures; firing 36 reads at
 *     once would queue behind the browser's per-origin limit and delay the
 *     visible content. Every read goes through a four-slot queue instead, so
 *     the cards above it render first and the detail arrives progressively.
 *   • **Cached by fixture, misses included.** A fixture ESPN has no data for is
 *     remembered for the same TTL as one it does — otherwise every re-render
 *     would retry a read that is known to be empty.
 */

import {
  coreEventOddsPath,
  corePredictorPath,
  listProviderQuotes,
  type CoreEventRef,
  type ProviderQuote,
} from '../../../shared/espnOdds';
import { fetchCoreBetting } from './espnOdds';
import { fetchOpinionForEvent, type EspnSecondOpinion } from './espnSecondOpinion';

export type { ProviderQuote, EspnSecondOpinion };

/** Longer than the proxy's 30 s edge cache, so a repeat read stays local. */
const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 120;
const MAX_PARALLEL = 4;
const DEFAULT_TIMEOUT_MS = 8_000;

interface CacheEntry<T> {
  ts: number;
  value: T;
}

const quoteCache = new Map<string, CacheEntry<ProviderQuote[] | null>>();
const quoteInflight = new Map<string, Promise<ProviderQuote[] | null>>();

let active = 0;
const waiting: Array<() => void> = [];

/** Acquire one of `MAX_PARALLEL` slots, run, always release. */
async function withSlot<T>(run: () => Promise<T>): Promise<T> {
  if (active >= MAX_PARALLEL) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  active += 1;
  try {
    return await run();
  } finally {
    active -= 1;
    const next = waiting.shift();
    if (next) next();
  }
}

function prune<T>(cache: Map<string, CacheEntry<T>>): void {
  if (cache.size <= MAX_CACHE_ENTRIES) return;
  const oldest = [...cache.entries()].sort((a, b) => a[1].ts - b[1].ts);
  for (const [key] of oldest.slice(0, cache.size - MAX_CACHE_ENTRIES)) cache.delete(key);
}

/** Test hook — the board tests need a clean slate between cases. */
export function clearBoardQuoteCaches(): void {
  quoteCache.clear();
  quoteInflight.clear();
}

/**
 * Core-API reference for an aggregator row, or null when the row cannot name
 * one. `leaguePath` is authoritative (`soccer/eng.1` splits into a sport
 * segment and a league slug); a row without it is not guessable here, because
 * this reader has only the board's own ids to work from.
 */
export function boardRefFor(row: {
  sport?: string | null;
  leaguePath?: string | null;
  eventId?: string | null;
  competitionId?: string | null;
}): CoreEventRef | null {
  const path = (row.leaguePath ?? '').trim();
  const segments = path.split('/');
  const sport = (segments[0] || row.sport || '').trim();
  const league = (segments[1] || '').trim();
  const eventId = (row.eventId ?? '').trim();
  const competitionId = (row.competitionId ?? '').trim();
  if (!sport || !league || !eventId || !competitionId) return null;
  return { sport, league, eventId, competitionId };
}

function refKey(ref: CoreEventRef): string {
  return `${ref.sport}/${ref.league}:${ref.eventId}:${ref.competitionId}`;
}

/**
 * Every book's prices for one fixture. Null when the ref is unusable, the read
 * failed, or ESPN published no per-book odds — the caller then shows the
 * board's single price instead of an empty table.
 */
export async function fetchBoardQuotes(
  ref: CoreEventRef | null,
  options: { timeoutMs?: number } = {},
): Promise<ProviderQuote[] | null> {
  if (!ref) return null;
  const path = coreEventOddsPath(ref);
  if (!path) return null;

  const key = refKey(ref);
  const hit = quoteCache.get(key);
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS) return hit.value;
  const pending = quoteInflight.get(key);
  if (pending) return pending;

  const run = withSlot(async () => {
    const quotes = listProviderQuotes(
      await fetchCoreBetting(path, options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    );
    const value = quotes.length ? quotes : null;
    quoteCache.set(key, { ts: Date.now(), value });
    prune(quoteCache);
    return value;
  })
    .catch(() => null)
    .finally(() => {
      quoteInflight.delete(key);
    });

  quoteInflight.set(key, run);
  return run;
}

/**
 * ESPN's model reading for one fixture — Matchup Predictor first, win
 * probabilities as the fallback. The opinion service owns the parsing, its
 * in-flight de-duplication and its own cache; this only adds the queue slot.
 */
export async function fetchBoardOpinion(
  ref: CoreEventRef | null,
  options: { timeoutMs?: number } = {},
): Promise<EspnSecondOpinion | null> {
  if (!ref) return null;
  // A ref that cannot build a predictor path cannot build a probabilities one.
  if (!corePredictorPath(ref)) return null;
  void options;
  // `boardRefFor` always fills the four ids, so the cast is to the string shape
  // the opinion service declares rather than a widening of what it accepts.
  const event = {
    sport: String(ref.sport),
    league: String(ref.league),
    eventId: String(ref.eventId),
    competitionId: String(ref.competitionId),
  };
  return withSlot(() => fetchOpinionForEvent(event)).catch(() => null);
}
