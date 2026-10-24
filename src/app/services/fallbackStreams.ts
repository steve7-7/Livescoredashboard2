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
}

/**
 * Fetch the backup listing. Throws `FallbackStreamError` — callers must treat a
 * network failure differently from "the provider has nothing live".
 */
export async function loadFallbackStreams(
  options: LoadFallbackOptions = {},
): Promise<FallbackMatch[]> {
  let response: Response;

  try {
    response = await fetch(FALLBACK_STREAMS_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        Accept: 'application/json',
      },
      credentials: 'omit',
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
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

  return normalizeFallbackStreams(payload);
}
