// Where one broadcast lives.
//
// A match page has to be openable from a cold link — pasted into a chat,
// bookmarked, reloaded, shared — so its URL must carry everything the detail
// call needs and nothing it would have to guess:
//
//   source  the API the id belongs to. V1 and V2 ids are not interchangeable;
//           sending a V2 id to V1 404s silently, so the source is stated, not
//           inferred. It is also what keeps the keyless fallback working: a
//           fixture listed while the proxy was down stays reachable on V1.
//   sport   V1 requires `category` on a detail call, and `SportSrcMatch` does
//           not carry one separately — `sport` *is* that category. Without it
//           in the path a cold V1 link cannot fetch at all.
//   id      the provider's own id.
//
// Reading the route is deliberately strict: anything that fails validation is
// a 404 the page can render honestly, rather than a request to the provider
// with a made-up category.

import type { BroadcastSource, SportSrcMatch } from './sportSrcStreams';

export interface BroadcastRoute {
  source: BroadcastSource;
  sport: string;
  id: string;
}

/**
 * The categories the provider serves are lowercase slugs: `football`,
 * `basketball`, `american-football`, `motor-sports`. The pattern admits exactly
 * that shape so a hand-edited URL cannot smuggle query syntax into the V1
 * `category=` parameter.
 */
const SPORT_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** Provider ids are slugs; 200 leaves room without allowing an essay. */
const MAX_ID_LENGTH = 200;

/** The canonical URL for a match page. */
export function broadcastPath(
  match: Pick<SportSrcMatch, 'source' | 'sport' | 'id'>,
): string {
  return `/broadcasts/${match.source}/${encodeURIComponent(match.sport)}/${encodeURIComponent(match.id)}`;
}

/** `'v1'` / `'v2'`, or null for anything else. */
export function readBroadcastSource(value: unknown): BroadcastSource | null {
  return value === 'v1' || value === 'v2' ? value : null;
}

/**
 * Validate the three route segments, or return null.
 *
 * Returns null rather than throwing: an invalid link is a page state (the
 * provider has no such broadcast), not an exception.
 */
export function readBroadcastRoute(params: {
  source?: string | null;
  sport?: string | null;
  id?: string | null;
}): BroadcastRoute | null {
  const source = readBroadcastSource(params.source);
  if (!source) return null;

  const sport = (params.sport ?? '').trim();
  if (!SPORT_PATTERN.test(sport)) return null;

  const id = (params.id ?? '').trim();
  if (!id || id.length > MAX_ID_LENGTH) return null;
  // Control characters never belong in an id and would be re-sent verbatim.
  if (/[\u0000-\u001f\u007f]/.test(id)) return null;

  return { source, sport, id };
}
