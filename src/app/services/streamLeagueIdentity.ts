// Stream-league identification: which competition does each live-streamed
// match actually belong to?
//
// The stream providers send free-form league labels ("England Premier
// League", "Saudi Pro League", "D1 Féminine", …) with no ids, no crests and
// no country. The scores page solves the same problem for ESPN-backed
// fixtures with `guessLeagueRef` + `fetchLeagueMeta`; this module applies the
// same pipeline to the streams feed so the Watch page can reason about
// leagues and tournaments instead of raw strings:
//
//   1. `identifyStreamLeagues` — pure: dedupe the labels, guess an ESPN
//      league ref for each (null for unknown or explicitly blocked ones).
//   2. `resolveStreamLeagueMeta` — async: hydrate the refs with ESPN's
//      official display name, country flag and league crest. All fetches go
//      through the session-cached `fetchLeagueMeta`, and everything degrades
//      gracefully: blocked or unknown labels stay unidentified, failed fetches
//      leave `meta` null, and the UI falls back to the provider's own text.
//
// Blocked leagues (see espnLeagueMeta) resolve to null *on purpose*: an
// "unidentified" badge is always better than an Egyptian match wearing the
// Premier League's crest because both labels contain "premier league".

import {
  fetchLeagueMeta,
  guessLeagueRef,
  type EspnLeagueMeta,
  type EspnLeagueRef,
} from './espnLeagueMeta';

export interface StreamLeagueIdentity {
  /** Provider league label exactly as it arrived from the feed. */
  raw: string;
  /** ESPN league reference when the competition was identified. */
  ref: EspnLeagueRef | null;
  /** ESPN league metadata when the core API answered. */
  meta: EspnLeagueMeta | null;
  /** True when we could pin the label to an ESPN league. */
  identified: boolean;
  /** How many matches in the current stream listing carry this label. */
  matchCount: number;
}

/**
 * Normalize a provider league label for dedupe and display-name lookups. The
 * feeds are inconsistent about whitespace and case ("Premier League" vs
 * "premier  league") but punctuation carries information (e.g. the
 * "Premier League · England" cluster form), so keep it.
 */
export function normalizeStreamLeagueLabel(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Which distinct competitions appear in a stream listing, and how many
 * matches each one covers. Identified entries carry their ESPN league ref;
 * unknown and explicitly blocked labels come back with `ref: null`.
 *
 * Sorted by match count descending so the biggest competition comes first,
 * with ties broken alphabetically for stable UI.
 */
export function identifyStreamLeagues(
  matches: Array<{ league?: string }>,
): StreamLeagueIdentity[] {
  const byKey = new Map<string, StreamLeagueIdentity>();

  for (const match of matches) {
    const raw = (match.league ?? '').trim();
    if (!raw) continue;
    const key = normalizeStreamLeagueLabel(raw);
    const existing = byKey.get(key);
    if (existing) {
      existing.matchCount += 1;
      continue;
    }
    const ref = guessLeagueRef(raw);
    byKey.set(key, {
      raw,
      ref,
      meta: null,
      identified: ref !== null,
      matchCount: 1,
    });
  }

  return [...byKey.values()].sort(
    (a, b) => b.matchCount - a.matchCount || a.raw.localeCompare(b.raw),
  );
}

/**
 * How many ESPN metadata lookups may be in flight at once.
 *
 * A big live day carries 200+ competitions. Firing every lookup at once (the
 * original `Promise.all` over the whole list) meant hundreds of parallel
 * requests from one page view — enough to trip rate limiting and to keep a
 * phone's radio busy. Six at a time finishes the same work in a few waves.
 */
export const LEAGUE_META_CONCURRENCY = 6;

/**
 * `Promise.all` with a concurrency cap, preserving input order.
 *
 * Exported because the ordering and the cap are both easy to get wrong and
 * worth pinning with tests.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  const width = Math.max(1, Math.min(Math.trunc(limit), items.length || 1));

  let next = 0;
  const workers = Array.from({ length: width }, async () => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await fn(items[index]);
    }
  });

  await Promise.all(workers);
  return results;
}

/**
 * Hydrate identified leagues with ESPN metadata (name, flag, crest, season
 * year). Entries with no ref pass through untouched. Errors never escape —
 * a league whose fetch fails simply resolves with `meta: null` and the UI
 * renders the guessed label with no images.
 */
export async function resolveStreamLeagueMeta(
  identities: StreamLeagueIdentity[],
): Promise<StreamLeagueIdentity[]> {
  return mapWithConcurrency(identities, LEAGUE_META_CONCURRENCY, async (identity) => {
    if (!identity.ref) return identity;
    const meta = await fetchLeagueMeta(identity.ref);
    return { ...identity, meta };
  });
}

/**
 * What the UI should call this competition: ESPN's official display name
 * when we have it, then our own curated label, then the provider's raw text.
 */
export function leagueDisplayName(identity: StreamLeagueIdentity): string {
  if (identity.meta?.name) return identity.meta.name;
  if (identity.ref?.label) return identity.ref.label;
  return identity.raw;
}

/**
 * League crest URL if ESPN provided one. Consumers must still handle
 * on-error hiding; some leagues have logos that 404 on the CDN.
 */
export function leagueCrestUrl(identity: StreamLeagueIdentity): string | undefined {
  return identity.meta?.leagueLogoUrl;
}

/** Country flag URL if ESPN provided one (international tournaments have none). */
export function leagueFlagUrl(identity: StreamLeagueIdentity): string | undefined {
  return identity.meta?.flagUrl;
}
