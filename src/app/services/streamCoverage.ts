// Stream coverage probe — does the provider have playable video right now?
//
// Why this exists
// ---------------
// The stream listing can be perfectly healthy (200, dozens of live football
// events with ids, scores and clocks) while `/stream/:id` returns no URL for
// every single match: a lapsed RapidAPI plan, an exhausted quota, or an
// upstream 500 all look like that. Without a probe the Watch page labels every
// card "Watch", the hero CTA says "Watch Live Now", and every click lands on
// the "Stream not live yet" panel. That is a promise the app cannot keep.
//
// Coverage is a property of the *provider*, not of one card, so the probe:
//
//   • samples a few live matches, preferring distinct leagues so one broken
//     competition cannot condemn the whole provider;
//   • treats "we got an answer with no stream URL" as definitive no-coverage;
//   • NEVER treats a network failure or timeout as no-coverage — that is the
//     viewer's connection, and flipping the whole page to "unavailable"
//     because of it would remove working links;
//   • caches the verdict for a few minutes, so a page with 50 cards does not
//     spend 50 RapidAPI calls, and concurrent mounts share one probe.

import type { Match } from '@/app/data/mockData';
import { StreamApiError, extractEmbeddableUrl, getStreamForMatch } from './streamApi';

export type StreamCoverage = 'unknown' | 'available' | 'unavailable';

type ProbeMatch = Match & { streamId?: string; streamUnavailable?: boolean };

/** `playable` / `no-coverage` are definitive; `inconclusive` must not flip UI. */
type ProbeOutcome = 'playable' | 'no-coverage' | 'inconclusive';

export interface StreamCoverageResult {
  state: StreamCoverage;
  /** match.id → true when that match returned a playable URL. */
  probed: ReadonlyMap<string, boolean>;
  checkedAt: number;
}

/**
 * How long a verdict is trusted.
 *
 * A "the provider works" answer is cheap to re-check and can change at any
 * kickoff, so it lives five minutes. An outage is expensive to keep asking
 * about — every re-probe spends provider quota to confirm a known 500 — and it
 * changes only when the provider fixes itself, so it is trusted for fifteen.
 */
const COVERAGE_TTL_MS = 5 * 60 * 1000;
const COVERAGE_NEGATIVE_TTL_MS = 15 * 60 * 1000;
const PROBE_LIMIT = 3;
const PROBE_TIMEOUT_MS = 8_000;
/**
 * How many definitive "no URL" answers before the provider is declared
 * unavailable. One could be a genuinely uncovered fixture (youth league,
 * friendly); several across different leagues is the provider.
 */
const MIN_DEFINITIVE_FAILURES = 2;

let cached: StreamCoverageResult | null = null;
let inFlight: Promise<StreamCoverageResult> | null = null;

/** Test hook — forgets the cached verdict and any in-flight probe. */
export function clearStreamCoverageCache(): void {
  cached = null;
  inFlight = null;
}

/** How long a verdict of this state is trusted. Exported for the tests. */
export function coverageTtlMs(state: StreamCoverage): number {
  return state === 'unavailable' ? COVERAGE_NEGATIVE_TTL_MS : COVERAGE_TTL_MS;
}

/**
 * The cached verdict, or null when absent/expired.
 *
 * While the cached verdict says `unavailable`, `probeStreamCoverage` returns it
 * without touching the network, so a tab left open through an outage costs
 * nothing until the fifteen minutes are up or the viewer presses Retry.
 */
export function getCachedStreamCoverage(now: number = Date.now()): StreamCoverageResult | null {
  if (!cached) return null;
  const ttl = coverageTtlMs(cached.state);
  return now - cached.checkedAt > ttl ? null : cached;
}

/**
 * Choose which matches to probe.
 *
 * One match per league first (so the sample spans competitions), then fill up
 * to `limit` from whatever is left. Matches already flagged unavailable —
 * demo cards, AllSports fallbacks — are never probed: they have no stream id,
 * and the answer would tell us nothing about the provider.
 */
export function pickProbeTargets(
  matches: Array<Match & { streamId?: string; streamUnavailable?: boolean }>,
  limit: number = PROBE_LIMIT,
): ProbeMatch[] {
  const candidates = matches.filter((match) => match.streamId && !match.streamUnavailable);

  const perLeague = new Map<string, ProbeMatch>();
  for (const match of candidates) {
    const key = (match.league ?? '').trim().toLowerCase();
    if (perLeague.has(key)) continue;
    perLeague.set(key, match);
    if (perLeague.size >= limit) break;
  }

  const picked = [...perLeague.values()];
  for (const match of candidates) {
    if (picked.length >= limit) break;
    if (!picked.includes(match)) picked.push(match);
  }

  return picked.slice(0, limit);
}

/** Reject with a *network-kind* error so callers treat it as inconclusive. */
async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new StreamApiError('The stream service did not answer in time.', undefined, 'network'),
        ),
      ms,
    );
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function probeMatch(match: ProbeMatch): Promise<ProbeOutcome> {
  try {
    const payload = await withTimeout(getStreamForMatch(match), PROBE_TIMEOUT_MS);
    return extractEmbeddableUrl(payload) ? 'playable' : 'no-coverage';
  } catch (error) {
    if (error instanceof StreamApiError && error.kind === 'network') return 'inconclusive';
    // The provider (or our proxy) answered and gave us nothing usable.
    if (error instanceof StreamApiError) return 'no-coverage';
    return 'inconclusive';
  }
}

async function runProbes(targets: ProbeMatch[]): Promise<StreamCoverageResult> {
  const outcomes = await Promise.all(
    targets.map(async (match) => ({ id: match.id, outcome: await probeMatch(match) })),
  );

  const probed = new Map<string, boolean>();
  let playable = 0;
  let definitiveFailures = 0;

  for (const { id, outcome } of outcomes) {
    if (outcome === 'playable') {
      playable += 1;
      probed.set(id, true);
    } else if (outcome === 'no-coverage') {
      definitiveFailures += 1;
      probed.set(id, false);
    }
  }

  const threshold = Math.min(MIN_DEFINITIVE_FAILURES, targets.length);
  const state: StreamCoverage =
    playable > 0
      ? 'available'
      : definitiveFailures >= threshold
        ? 'unavailable'
        : 'unknown';

  return { state, probed, checkedAt: Date.now() };
}

/**
 * Probe the provider once and cache the verdict.
 *
 * `force` bypasses the cache (the Retry button should re-check, not replay a
 * five-minute-old verdict). An `unknown` verdict is never cached: it means we
 * could not reach the service, so the next mount should try again.
 *
 * Negative verdicts are trusted for longer (see `COVERAGE_NEGATIVE_TTL_MS`);
 * while one is live this returns immediately without any provider calls.
 */
export function probeStreamCoverage(
  matches: Array<Match & { streamId?: string; streamUnavailable?: boolean }>,
  { force = false }: { force?: boolean } = {},
): Promise<StreamCoverageResult> {
  if (!force) {
    const hit = getCachedStreamCoverage();
    if (hit) return Promise.resolve(hit);
  }
  if (inFlight) return inFlight;

  const targets = pickProbeTargets(matches);
  if (targets.length === 0) {
    return Promise.resolve({ state: 'unknown', probed: new Map(), checkedAt: Date.now() });
  }

  const run = runProbes(targets)
    .then((result) => {
      if (result.state !== 'unknown') cached = result;
      return result;
    })
    .finally(() => {
      inFlight = null;
    });

  inFlight = run;
  return run;
}
