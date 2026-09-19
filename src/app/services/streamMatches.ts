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

import { LiveMatch } from '@/app/data/sportsData';
import { ApiMatch, normalizeMatch } from './normalizers';
import { extractLiveStreamMatches } from './streamApi';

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
