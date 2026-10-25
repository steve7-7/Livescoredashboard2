// Backup live-stream provider — client side.
//
// The primary provider still lists matches but returns no playable link for
// any of them (`/link/{id}` → HTTP 500, `{"url":""}`), so the Watch page shows
// live scores with no video. This module reads the backup provider through the
// `stream-fallback` edge function, which holds the RapidAPI key server-side,
// and turns its payload into the same `Match` cards the page already renders.
//
// Why the links are usable in a browser (verified 2026-10-23):
//   • the provider returns HLS (`.m3u8`) URLs inline with the listing;
//   • those URLs send `access-control-allow-origin: *`, so a browser player can
//     fetch them directly — no server-side proxy for playback;
//   • the `header` hints it advertises (referer / user-agent) are not enforced,
//     which matters because JS cannot set either header on a media request.
//
// Everything that can go wrong is classified, so the page can be honest:
// a network failure must never be reported as "this provider has no streams".

import type { Match } from '@/app/data/mockData';
import { projectId, publicAnonKey } from '/utils/supabase/info';

const FUNCTIONS_BASE = `https://${projectId}.supabase.co/functions/v1`;
export const FALLBACK_STREAMS_URL = `${FUNCTIONS_BASE}/stream-fallback`;

/** One selectable stream link for a match. */
export interface FallbackServer {
  name: string;
  /** Provider label: `direct`, `referer` or `drm`. */
  type: string;
  url: string;
}

export type FallbackMatch = Match & {
  /** The link the player should open first. */
  streamUrl: string;
  /** Every playable link, best first — the player falls through on failure. */
  streamServers: FallbackServer[];
  streamSource: 'fallback';
  streamUnavailable: false;
};

export class FallbackStreamError extends Error {
  /**
   * `'network'` — no answer at all (offline, DNS, timeout).
   * `'provider'` — an answer arrived but contained no usable streams.
   */
  kind: 'network' | 'provider';
  status?: number;

  constructor(message: string, kind: 'network' | 'provider' = 'provider', status?: number) {
    super(message);
    this.name = 'FallbackStreamError';
    this.kind = kind;
    this.status = status;
  }
}

/**
 * Can this URL be played by the browser player?
 *
 * Only HTTPS HLS (`.m3u8`) and progressive MP4 are accepted. The provider also
 * lists `.mpd`/DRM links and occasional `.flv` sources; hls.js cannot play
 * either without extra libraries, and a DRM stream cannot be played at all
 * without a licence server — offering those would be a promise we cannot keep.
 */
export function isPlayableStreamUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return false;
  }

  // The auth token lives in the query string, so match against the pathname.
  if (url.protocol !== 'https:') return false;
  return /\.(m3u8|mp4)$/i.test(url.pathname);
}

/**
 * Order the provider's links so the player tries the most likely one first.
 *
 * `direct` links need nothing special; `referer` links are kept as a second
 * chance (they currently work without the header too); `drm` is dropped
 * outright. Duplicate URLs are collapsed — the provider often lists the same
 * stream twice at different qualities.
 */
export function pickPlayableServers(servers: unknown): FallbackServer[] {
  if (!Array.isArray(servers)) return [];

  const seen = new Set<string>();
  const playable: FallbackServer[] = [];

  for (const raw of servers) {
    if (!raw || typeof raw !== 'object') continue;
    const record = raw as Record<string, unknown>;
    const type = typeof record.type === 'string' ? record.type.toLowerCase() : '';

    if (type === 'drm') continue;
    const url = typeof record.url === 'string' ? record.url.trim() : '';
    if (!isPlayableStreamUrl(url)) continue;
    if (seen.has(url)) continue;

    seen.add(url);
    playable.push({
      name: typeof record.name === 'string' && record.name.trim() ? record.name.trim() : 'Stream',
      type: type || 'direct',
      url,
    });
  }

  // Stable sort: direct before referer before anything else.
  const rank = (server: FallbackServer) =>
    server.type === 'direct' ? 0 : server.type === 'referer' ? 1 : 2;
  return playable.sort((a, b) => rank(a) - rank(b));
}

function readText(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return undefined;
}

function readScore(...values: unknown[]): number {
  for (const value of values) {
    const parsed = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Kickoff instant, when the provider sends a usable `match_time`. */
function kickoffIso(raw: unknown): string | undefined {
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  // The feed uses unix seconds; guard against a milliseconds value.
  const ms = seconds > 1e12 ? seconds : seconds * 1000;
  return new Date(ms).toISOString();
}

/**
 * Convert one provider row into a card. Returns null for rows that cannot play
 * (no servers, all links unusable) so the page never shows a dead "Watch".
 */
export function toFallbackMatch(raw: unknown, index: number): FallbackMatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;

  const homeTeam = readText(record.home_team_name, record.homeTeamName);
  const awayTeam = readText(record.away_team_name, record.awayTeamName);
  if (!homeTeam || !awayTeam) return null;

  const servers = pickPlayableServers(record.servers);
  if (servers.length === 0) return null;

  const kickoff = readText(record.match_time);
  const league = readText(record.league_name, record.leagueName) ?? 'Live Football';
  const statusRaw = (readText(record.match_status) ?? 'live').toLowerCase();
  const isLive = /live|inplay|in play|1h|2h|ht|half/.test(statusRaw);

  return {
    id: `alt-${slugify(homeTeam)}-${slugify(awayTeam)}-${kickoff ?? index}`,
    sport: 'football',
    homeTeam,
    awayTeam,
    homeScore: readScore(record.homeTeamScore, record.home_score, record.score),
    awayScore: readScore(record.awayTeamScore, record.away_score),
    status: isLive ? 'live' : 'upcoming',
    time: isLive ? 'LIVE' : 'KO',
    league,
    kickoffAt: kickoffIso(kickoff),
    streamUrl: servers[0].url,
    streamServers: servers,
    streamSource: 'fallback',
    streamUnavailable: false,
  };
}

/**
 * A fixture that has not kicked off yet.
 *
 * Upcoming cards are listing-only on purpose: the provider attaches its stream
 * servers 5–15 minutes before kick-off, so an upcoming row has nothing to play.
 * The type therefore carries no `streamUrl`, `streamServers` or `streamId` —
 * it is impossible to hand one of these to the player by accident, which is
 * exactly the bug that would put a dead "Watch" button on a stale card.
 */
export type UpcomingMatch = Match & {
  status: 'upcoming';
  /** Kick-off instant in epoch ms — drives sorting and the relative label. */
  startsAt?: number;
};

/**
 * How long an upcoming listing is reused before the provider is asked again.
 *
 * Fixtures do not move every minute, while the live listing is polled every
 * 60 s. Without this the page would spend a request a minute on a list that
 * only changes when a match kicks off — the provider's plan is metered.
 */
export const UPCOMING_FALLBACK_TTL_MS = 5 * 60 * 1000;

let upcomingCache: { at: number; matches: UpcomingMatch[] } | null = null;

/** Forget the cached upcoming listing (tests, and a hard refresh). */
export function clearUpcomingFallbackCache(): void {
  upcomingCache = null;
}

/** Kick-off instant in epoch ms. The feed sends unix seconds. */
function kickoffMs(raw: unknown): number | undefined {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return undefined;
  return value > 1e12 ? value : value * 1000;
}

function clockLabel(ms: number | undefined): string {
  if (ms === undefined) return 'TBD';
  try {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return 'TBD';
  }
}

/**
 * Convert one upcoming provider row into a listing card.
 *
 * Unlike `toFallbackMatch` this does **not** require servers: an upcoming row
 * never has them. Everything that could imply a stream is stripped.
 */
export function toUpcomingFallbackMatch(raw: unknown, index: number): UpcomingMatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;

  const homeTeam = readText(record.home_team_name, record.homeTeamName);
  const awayTeam = readText(record.away_team_name, record.awayTeamName);
  if (!homeTeam || !awayTeam) return null;

  const startsAt = kickoffMs(record.match_time);
  const league = readText(record.league_name, record.leagueName) ?? 'Football';

  return {
    id: `up-${slugify(homeTeam)}-${slugify(awayTeam)}-${startsAt ?? `i${index}`}`,
    sport: 'football',
    homeTeam,
    awayTeam,
    homeScore: 0,
    awayScore: 0,
    status: 'upcoming',
    time: clockLabel(startsAt),
    league,
    kickoffAt: startsAt === undefined ? undefined : new Date(startsAt).toISOString(),
    startsAt,
  };
}

/** Normalize a `stream-fallback?status=upcoming` response into listing cards. */
export function normalizeUpcomingFallbackStreams(payload: unknown): UpcomingMatch[] {
  const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
  const rows = Array.isArray(record?.matches) ? (record!.matches as unknown[]) : [];

  const seen = new Set<string>();
  const matches: UpcomingMatch[] = [];

  rows.forEach((row, index) => {
    const match = toUpcomingFallbackMatch(row, index);
    if (!match || seen.has(match.id)) return;
    seen.add(match.id);
    matches.push(match);
  });

  return matches;
}

export interface LoadUpcomingOptions {
  signal?: AbortSignal;
  /** How long a cached listing may be reused. Defaults to 5 minutes. */
  maxAgeMs?: number;
  /** Injectable clock, so the TTL can be tested without waiting. */
  now?: number;
}

/**
 * Read the upcoming fixtures from the backup provider.
 *
 * Throws `FallbackStreamError` on a dead connection or a provider error —
 * callers must never turn "we could not ask" into "there is nothing coming up".
 */
export async function loadUpcomingFallbackStreams(
  options: LoadUpcomingOptions = {},
): Promise<UpcomingMatch[]> {
  const now = options.now ?? Date.now();
  const maxAge = options.maxAgeMs ?? UPCOMING_FALLBACK_TTL_MS;
  if (upcomingCache && now - upcomingCache.at < maxAge) return upcomingCache.matches;

  const url = `${FALLBACK_STREAMS_URL}?status=upcoming&page=1`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        Accept: 'application/json',
      },
      credentials: 'omit',
      signal: options.signal,
    });
  } catch (err) {
    if (isAbort(err)) throw err;
    throw new FallbackStreamError(
      'The upcoming fixtures could not be loaded.',
      'network',
    );
  }

  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    throw new FallbackStreamError(
      'The upcoming fixtures response was invalid.',
      'provider',
      response.status,
    );
  }

  const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};

  if (!response.ok || record.success === false) {
    const message =
      typeof record.error === 'string' && record.error.trim()
        ? record.error.trim()
        : `The upcoming fixtures request failed with status ${response.status}.`;
    throw new FallbackStreamError(message, 'provider', response.status);
  }

  const matches = normalizeUpcomingFallbackStreams(payload);
  upcomingCache = { at: now, matches };
  return matches;
}

/** Normalize a `stream-fallback` response into playable cards. */
export function normalizeFallbackStreams(payload: unknown): FallbackMatch[] {
  const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
  const rows = Array.isArray(record?.matches) ? (record!.matches as unknown[]) : [];

  const seen = new Set<string>();
  const matches: FallbackMatch[] = [];

  rows.forEach((row, index) => {
    const match = toFallbackMatch(row, index);
    if (!match || seen.has(match.id)) return;
    seen.add(match.id);
    matches.push(match);
  });

  return matches;
}

/**
 * Does this card have video the player can actually open?
 *
 * Two sources qualify: a primary-provider `streamId` (the viewer fetches the
 * embed for it) or a `streamUrl` from the backup provider (played as HLS).
 * `streamUnavailable` wins over both — the coverage probe sets it when the
 * provider has admitted it has no video.
 */
export function hasPlayableStream(
  match: Pick<Match, 'streamId' | 'streamUrl' | 'streamUnavailable'>,
): boolean {
  if (!match || match.streamUnavailable) return false;
  if (typeof match.streamUrl === 'string' && isPlayableStreamUrl(match.streamUrl)) return true;
  return Boolean(match.streamId);
}

export interface LoadFallbackOptions {
  signal?: AbortSignal;
  /**
   * Most listing pages to read (20 matches each). The edge function clamps at
   * page 5, so anything above that is pointless.
   */
  maxPages?: number;
}

const DEFAULT_MAX_PAGES = 5;

interface ListingPage {
  matches: FallbackMatch[];
  /** How many pages the provider says it has; 1 when it does not say. */
  totalPages: number;
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

/**
 * Read one page of the listing. Throws `FallbackStreamError` — callers must
 * treat a network failure differently from "the provider has nothing live".
 */
async function fetchListingPage(
  page: number,
  signal?: AbortSignal,
): Promise<ListingPage> {
  const url = page === 1 ? FALLBACK_STREAMS_URL : `${FALLBACK_STREAMS_URL}?page=${page}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        Accept: 'application/json',
      },
      credentials: 'omit',
      signal,
    });
  } catch (err) {
    if (isAbort(err)) throw err;
    throw new FallbackStreamError(
      'The backup stream service could not be reached.',
      'network',
    );
  }

  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    throw new FallbackStreamError(
      'The backup stream service returned an invalid response.',
      'provider',
      response.status,
    );
  }

  const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};

  if (!response.ok || record.success === false) {
    const message =
      typeof record.error === 'string' && record.error.trim()
        ? record.error.trim()
        : `The backup stream service failed with status ${response.status}.`;
    throw new FallbackStreamError(message, 'provider', response.status);
  }

  const pagination =
    record.pagination && typeof record.pagination === 'object'
      ? (record.pagination as Record<string, unknown>)
      : null;
  const declared = Number(pagination?.totalPages);

  return {
    matches: normalizeFallbackStreams(payload),
    totalPages: Number.isFinite(declared) && declared > 0 ? Math.floor(declared) : 1,
  };
}

/**
 * Fetch the backup listing — every page of it.
 *
 * The provider paginates 20 live matches at a time, and the live list regularly
 * runs to three pages. Reading only page 1 left two thirds of the fixtures the
 * backup source can actually play without a card, so all pages are read and
 * merged. Pages after the first are fetched in parallel and their failures are
 * tolerated: a partial listing still plays, and only a failed *first* page is
 * reported as an outage.
 */
export async function loadFallbackStreams(
  options: LoadFallbackOptions = {},
): Promise<FallbackMatch[]> {
  const maxPages = Math.max(1, Math.min(Math.trunc(options.maxPages ?? DEFAULT_MAX_PAGES), DEFAULT_MAX_PAGES));

  const first = await fetchListingPage(1, options.signal);
  const pagesToRead = Math.min(first.totalPages, maxPages);
  if (pagesToRead <= 1) return first.matches;

  const rest = await Promise.all(
    Array.from({ length: pagesToRead - 1 }, (_unused, index) =>
      fetchListingPage(index + 2, options.signal).catch((err) => {
        if (isAbort(err)) throw err;
        return null;
      }),
    ),
  );

  const seen = new Set(first.matches.map((match) => match.id));
  const merged = [...first.matches];

  for (const page of rest) {
    if (!page) continue;
    for (const match of page.matches) {
      // The live list shifts between requests, so a fixture can appear twice.
      if (seen.has(match.id)) continue;
      seen.add(match.id);
      merged.push(match);
    }
  }

  return merged;
}
