// Last-good live-stream listing, kept on the device.
//
// Why this exists
// ---------------
// The listing can fail in ways that say nothing about the matches: a cold edge
// function, a provider 500, a flaky mobile connection. When that happened the
// page dropped straight to demo cards — fabricated scores presented as live —
// even though a perfectly good listing had been on screen thirty seconds
// earlier.
//
// So the last successful listing is kept in `localStorage` and painted
// immediately on the next visit (no spinner, no blank screen), then replaced by
// a fresh fetch. If the fetch fails, the cached cards stay: stale-but-true
// beats fabricated.
//
// Everything here is defensive on purpose. `localStorage` throws in private
// mode, quota is finite, and the stored value is attacker-controlled JSON from
// a previous version of the app — a bad payload must degrade to "no cache",
// never to a crash.

import type { Match } from '@/app/data/mockData';

export const STREAM_CACHE_KEY = 'streams:last-good:v1';

/**
 * How old a cached listing may be and still be shown. Past this the fixture
 * list is more likely to mislead than help (matches finish, teams kick off), so
 * the page waits for a real fetch instead.
 */
export const STREAM_CACHE_MAX_AGE_MS = 30 * 60 * 1000;

/** Cap on stored cards, so one very long match day cannot fill the quota. */
export const STREAM_CACHE_MAX_MATCHES = 120;

/**
 * Cap on stored upcoming fixtures. They are small rows, but they expire fast —
 * a fixture that kicked off while the device was asleep is noise on the next
 * visit, and the render layer drops those anyway.
 */
export const STREAM_CACHE_MAX_UPCOMING = 12;

export interface CachedStreamListing {
  matches: Match[];
  /**
   * Fixtures that had not kicked off when the listing was fetched. Optional:
   * caches written by earlier versions have no upcoming list.
   */
  upcoming: Match[];
  /** Epoch ms when the listing was fetched. */
  savedAt: number;
  /** Whether the provider advertised usable stream links at that time. */
  streamLinksAvailable: boolean;
}

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    // Access itself can throw when storage is blocked by policy.
    return null;
  }
}

/** Cheap shape check — one malformed row must not void the whole cache. */
function isMatchLike(value: unknown): value is Match {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  const hasId = typeof record.id === 'string' || typeof record.id === 'number';
  return (
    hasId &&
    typeof record.homeTeam === 'string' &&
    typeof record.awayTeam === 'string' &&
    (record.homeTeam as string).trim().length > 0 &&
    (record.awayTeam as string).trim().length > 0
  );
}

/**
 * The last listing, or null when absent, expired or unreadable.
 *
 * `now` is injectable so the expiry rule can be tested without waiting.
 */
export function readCachedStreamListing(now: number = Date.now()): CachedStreamListing | null {
  const store = storage();
  if (!store) return null;

  let raw: string | null;
  try {
    raw = store.getItem(STREAM_CACHE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Record<string, unknown>;

  const savedAt = Number(record.savedAt);
  if (!Number.isFinite(savedAt) || savedAt <= 0) return null;
  // A clock that jumped backwards would make an old listing look fresh;
  // `now - savedAt` going negative is treated as "keep it" only within reason.
  if (now - savedAt > STREAM_CACHE_MAX_AGE_MS) return null;
  if (savedAt - now > 5 * 60 * 1000) return null;

  if (!Array.isArray(record.matches)) return null;
  const matches = record.matches.filter(isMatchLike).slice(0, STREAM_CACHE_MAX_MATCHES) as Match[];
  if (matches.length === 0) return null;

  const upcoming = Array.isArray(record.upcoming)
    ? (record.upcoming.filter(isMatchLike).slice(0, STREAM_CACHE_MAX_UPCOMING) as Match[])
    : [];

  return {
    matches,
    upcoming,
    savedAt,
    streamLinksAvailable: record.streamLinksAvailable !== false,
  };
}

/**
 * Persist the listing that is now on screen. Silently does nothing when
 * storage is unavailable or full — the cache is an optimisation, never a
 * dependency.
 */
export function writeCachedStreamListing(
  matches: Match[],
  streamLinksAvailable: boolean,
  now: number = Date.now(),
  /** Not-yet-kicked-off fixtures, shown in the "Coming up" section. */
  upcoming: Match[] = [],
): void {
  const store = storage();
  if (!store) return;
  if (!Array.isArray(matches) || matches.length === 0) return;

  // Demo cards are fabricated; caching them would make the next visit look
  // like a real feed even offline.
  const cacheable = matches.filter(
    (match) => isMatchLike(match) && match.streamUnavailable !== true,
  );
  if (cacheable.length === 0) return;

  const upcomingCacheable = Array.isArray(upcoming)
    ? upcoming.filter(isMatchLike).slice(0, STREAM_CACHE_MAX_UPCOMING)
    : [];

  try {
    store.setItem(
      STREAM_CACHE_KEY,
      JSON.stringify({
        matches: cacheable.slice(0, STREAM_CACHE_MAX_MATCHES),
        upcoming: upcomingCacheable,
        savedAt: now,
        streamLinksAvailable,
      }),
    );
  } catch {
    /* quota or private mode — the page works without it */
  }
}

/** Forget the cached listing (used by tests, and by "Refresh" when forced). */
export function clearCachedStreamListing(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(STREAM_CACHE_KEY);
  } catch {
    /* nothing to do */
  }
}
