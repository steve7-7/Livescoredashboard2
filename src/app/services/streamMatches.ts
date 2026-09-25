// Stream-listing payloads → feed matches.
//
// Why this module exists
// ----------------------
// The Match Center's live scores come from the `football-highlights-api`
// RapidAPI product. RapidAPI quotas are per product, and that one has already
// hit `429 exceeded the DAILY quota` in production — at which point the feed
// used to drop straight to seeded demo data, which is fabricated.
//
// The live *stream* listing is a different product (`allsportsapi2`, key
// `RAPIDAPI_ALLSPORTS_KEY`) with its own quota, and it also carries the
// scoreline, elapsed clock, kickoff and status for every match it lists. So
// when the primary feed is rate-limited or unreachable, the stream listing is
// a source of *real* matches — a much better fallback than demo data.
//
// It is not a like-for-like replacement: the stream provider covers the sports
// it carries streams for rather than the full football schedule, so the feed
// will be narrower while the fallback is active. That is surfaced to the user
// rather than hidden — see the source badge in `sports/LiveScores.tsx`.
//
// The listing is ALSO used as a supplement to the ESPN-backed feeds (live
// scores, match center, sport pages): it carries the lower-division leagues
// ESPN's public scoreboard does not (e.g. Swedish/Finnish/Norwegian regional
// divisions), so its rows are unioned into the ESPN list on those pages. The
// stream *page* itself is untouched — it keeps its own `useLiveStreams`
// endpoint. Because the listing product is quota-limited, the supplement goes
// through a shared 60s TTL cache with in-flight coalescing: however many
// feeds mount and poll, they share one upstream call per minute.

import { LiveMatch } from '@/app/data/sportsData';
import { ApiMatch, normalizeMatch } from './normalizers';
import { extractLiveStreamMatches, getLiveStreamMatches } from './streamApi';

/**
 * Convert a stream-listing payload into feed matches.
 *
 * Deliberately keeps every lifecycle state the provider reports. The stream
 * *page* only wants in-play football, but the scores feed shows live, finished
 * and upcoming matches together, and dropping two thirds of the payload here
 * would make the fallback look like a much quieter day than it is.
 */
export function streamPayloadToLiveMatches(payload: unknown): LiveMatch[] {
  return extractLiveStreamMatches(payload)
    .map((raw) => normalizeMatch(raw as ApiMatch))
    .filter((match): match is LiveMatch => match !== null);
}

// ── Shared cached listing (the supplement path) ─────────────────────────────

const STREAM_LISTING_CACHE_TTL_MS = 60_000;
const STREAM_LISTING_EMPTY_TTL_MS = 15_000;
const STREAM_LISTING_TIMEOUT_MS = 10_000;

interface StreamListingCacheEntry {
  data: LiveMatch[];
  ts: number;
}

let streamListingCache: StreamListingCacheEntry | null = null;
let streamListingInFlight: Promise<LiveMatch[]> | null = null;

/** Test hook — clears the TTL cache and any in-flight coalescing. */
export function clearStreamListingCache(): void {
  streamListingCache = null;
  streamListingInFlight = null;
}

/**
 * Fetch the live stream listing as feed matches, with a shared TTL cache and
 * in-flight coalescing so the quota-limited endpoint sees at most one call per
 * minute no matter how many feeds mount or poll concurrently.
 *
 * Supplement-only contract: never throws. A failed or timed-out listing
 * resolves to `[]` and is NOT cached (the next poll retries immediately); an
 * empty listing is cached briefly, like ESPN's empty boards.
 */
export function fetchStreamListingMatches(): Promise<LiveMatch[]> {
  if (streamListingCache) {
    const ttl =
      streamListingCache.data.length > 0
        ? STREAM_LISTING_CACHE_TTL_MS
        : STREAM_LISTING_EMPTY_TTL_MS;
    if (Date.now() - streamListingCache.ts < ttl) {
      return Promise.resolve(streamListingCache.data);
    }
  }
  if (streamListingInFlight) return streamListingInFlight;

  streamListingInFlight = (async () => {
    try {
      const payload = await Promise.race([
        getLiveStreamMatches(),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error('Live stream listing timed out')),
            STREAM_LISTING_TIMEOUT_MS,
          ),
        ),
      ]);
      const matches = streamPayloadToLiveMatches(payload);
      streamListingCache = { data: matches, ts: Date.now() };
      return matches;
    } catch {
      // The supplement must never sink a working feed.
      return [];
    } finally {
      streamListingInFlight = null;
    }
  })();
  return streamListingInFlight;
}

// ── Merge ───────────────────────────────────────────────────────────────────

/**
 * Normalized "home|away" key for deduping. Mirrors `matchJoinKey` in
 * hooks/useSportPageMatches.ts (which keys the odds feed) — kept local so this
 * service does not depend on the hooks layer.
 */
function teamPairKey(homeTeam: string, awayTeam: string): string {
  const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${norm(homeTeam)}|${norm(awayTeam)}`;
}

/**
 * Append stream-listing rows that the base feed does not already carry.
 *
 * Base rows (ESPN) win: a listing row whose team pair is already present —
 * case/punctuation-insensitively — is dropped, and listing rows are appended
 * after every base row so the primary feed's order (live-first, etc.) is
 * preserved. Returns the base array unchanged when nothing is added.
 */
export function mergeStreamListingMatches<T extends { homeTeam: string; awayTeam: string }>(
  base: T[],
  listing: T[],
): T[] {
  if (listing.length === 0) return base;
  const seen = new Set(base.map((m) => teamPairKey(m.homeTeam, m.awayTeam)));
  const additions = listing.filter((m) => {
    const key = teamPairKey(m.homeTeam, m.awayTeam);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return additions.length > 0 ? [...base, ...additions] : base;
}
