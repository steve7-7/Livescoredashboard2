import { projectId, publicAnonKey } from '/utils/supabase/info';
import type { Match } from '@/app/data/mockData';

const FUNCTIONS_BASE = `https://${projectId}.supabase.co/functions/v1`;

/**
 * Per-match lookups still live on the monolith: `/stream/:id` is a thin proxy
 * to the provider's `/link/{id}` and does not need the listing's cache.
 */
const MATCH_API_BASE = `${FUNCTIONS_BASE}/make-server-ed1dd9fb`;

/**
 * The listing has its own function since Oct 2026: the monolith passed the
 * provider's 1.4 MB payload straight through (438 events, ~3.5 KB each), while
 * `streams-live` keeps only the fields the cards render and caches the result
 * for 45 s. The response contract is unchanged.
 */
export const LIVE_STREAMS_URL = `${FUNCTIONS_BASE}/streams-live`;

export class StreamApiError extends Error {
  status?: number;
  /**
   * `'network'` — the request never got an answer (offline, DNS, timeout).
   * `'provider'` — we got an answer and it contained no usable stream.
   *
   * Callers need the distinction so a user's flaky connection is never
   * reported as "this provider has no live video".
   */
  kind: 'network' | 'provider';

  constructor(message: string, status?: number, kind: 'network' | 'provider' = 'provider') {
    super(message);
    this.name = 'StreamApiError';
    this.status = status;
    this.kind = kind;
  }
}

function readErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (typeof record.message === 'string' && record.message.trim()) return record.message;
    if (typeof record.error === 'string' && record.error.trim()) return record.error;
  }
  return fallback;
}

async function readJsonResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text.trim()) return null;

  try {
    return JSON.parse(text);
  } catch {
    throw new StreamApiError(
      response.ok
        ? 'The stream server returned an invalid response.'
        : `The stream request failed with status ${response.status}.`,
      response.status,
    );
  }
}

async function request(url: string): Promise<unknown> {
  let response: Response;

  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        Accept: 'application/json',
      },
      credentials: 'omit',
    });
  } catch {
    throw new StreamApiError(
      'The stream service is unavailable. Please try again later.',
      undefined,
      'network',
    );
  }

  const payload = await readJsonResponse(response);
  if (!response.ok) {
    throw new StreamApiError(
      readErrorMessage(payload, `The stream request failed with status ${response.status}.`),
      response.status,
    );
  }

  return payload;
}

/**
 * The per-match stream endpoint (`/stream/:id`) requires the opaque id issued
 * by the SAME provider that lists matches on `/streams/live` (e.g.
 * "pxwrxlhyljyvryk"). Earlier revisions built a human-readable slug from team
 * names + league + a numeric id, but the stream provider does not resolve
 * those slugs — they always 404'd and produced the "Not all matches have live
 * stream coverage" message for every match.
 *
 * If a `streamId` was carried through from the listing payload (preferred),
 * use it; otherwise fall back to the match's `id` field. The returned value
 * is URL-encoded at the request boundary.
 */
export function buildMatchSlug(match: Pick<Match, 'id'> & { streamId?: string | number }): string {
  const id = match.streamId != null ? String(match.streamId) : String(match.id);
  return id.trim();
}

export async function getLiveStreamMatches(): Promise<unknown> {
  const payload = await request(LIVE_STREAMS_URL);
  if (payload && typeof payload === 'object' && 'error' in payload) {
    throw new StreamApiError(readErrorMessage(payload, 'The live stream listing is unavailable.'));
  }
  return payload;
}

export async function getStreamForMatch(match: Match & { streamId?: string | number; streamUnavailable?: boolean }): Promise<unknown> {
  // Demo matches and fallback (AllSports) listings do not have a usable
  // provider id. Fail fast with a clear message rather than sending a bogus
  // slug that will always 404.
  if (match.streamUnavailable) {
    throw new StreamApiError(
      'Live stream links are not available for this match. The listing came from a scores-only provider; use the demo player to preview the interface.',
    );
  }

  const slug = buildMatchSlug(match);
  const payload = await request(`${MATCH_API_BASE}/stream/${encodeURIComponent(slug)}`);

  if (!payload || typeof payload !== 'object') {
    throw new StreamApiError('The stream server returned no stream data.');
  }

  const record = payload as Record<string, unknown>;
  const nested =
    record.data && typeof record.data === 'object'
      ? (record.data as Record<string, unknown>)
      : null;

  if (record.error) {
    throw new StreamApiError(readErrorMessage(payload, 'No stream is available for this match.'));
  }

  // The provider answers `{ url: "https://…" }`; the edge function normally
  // wraps that as `{ success, streamData, streamUrl }`, but older deployments
  // (and any future reshaping) return the provider payload verbatim. Accept
  // every form rather than rejecting a perfectly good link because `success`
  // is absent.
  const directUrl = [record.streamUrl, record.url, nested?.streamUrl, nested?.url].find(
    (value): value is string => typeof value === 'string' && /^https:\/\//i.test(value.trim()),
  );
  const streamData =
    record.streamData ?? nested?.streamData ?? record.stream ?? record.url ?? nested?.url;

  if (directUrl) {
    return { url: directUrl.trim(), raw: streamData ?? payload };
  }

  if (record.success === false || streamData == null || streamData === '') {
    throw new StreamApiError(readErrorMessage(payload, 'No stream is available for this match.'));
  }

  return streamData;
}

/**
 * Find an HTTPS video/embed URL in either the provider's plain-text response
 * or its JSON response. Providers have returned both forms over time.
 */
export function extractEmbeddableUrl(raw: unknown): string | null {
  const visited = new Set<unknown>();

  const fromString = (value: string): string | null => {
    const text = value.trim();
    if (!text) return null;

    // A JSON string/object can be wrapped in the streamData string.
    if (text.startsWith('{') || text.startsWith('[') || text.startsWith('"')) {
      try {
        const parsed = JSON.parse(text);
        if (parsed !== value) {
          const parsedUrl = find(parsed, 0);
          if (parsedUrl) return parsedUrl;
        }
      } catch {
        // Continue with the URL/iframe patterns below.
      }
    }

    const iframeSource = text.match(/<iframe[^>]+src=["'](https:\/\/[^"']+)["']/i)?.[1];
    if (iframeSource) return cleanUrl(iframeSource);

    const direct = text.match(/https:\/\/[^\s"'<>]+/i)?.[0];
    return direct ? cleanUrl(direct) : null;
  };

  const find = (value: unknown, depth: number): string | null => {
    if (depth > 5 || value == null) return null;
    if (typeof value === 'string') return fromString(value);
    if (typeof value !== 'object') return null;
    if (visited.has(value)) return null;
    visited.add(value);

    if (Array.isArray(value)) {
      for (const item of value) {
        const url = find(item, depth + 1);
        if (url) return url;
      }
      return null;
    }

    const record = value as Record<string, unknown>;
    const preferredKeys = [
      'url',
      'streamUrl',
      'stream_url',
      'embedUrl',
      'embed_url',
      'iframe',
      'iframeUrl',
      'iframe_url',
      'videoUrl',
      'video_url',
      'link',
      'source',
      'data',
      'streams',
      'links',
    ];

    for (const key of preferredKeys) {
      if (!(key in record)) continue;
      const url = find(record[key], depth + 1);
      if (url) return url;
    }

    return null;
  };

  const cleanUrl = (value: string): string | null => {
    const cleaned = value.replace(/[),.;]+$/, '');
    try {
      const url = new URL(cleaned);
      return url.protocol === 'https:' ? url.toString() : null;
    } catch {
      return null;
    }
  };

  return find(raw, 0);
}

/**
 * The `upcoming` array from a `streams-live` payload.
 *
 * The listing function keeps fixtures that have not kicked off in their own
 * array since Oct 2026 — `matches` is live-only so an upcoming card can never
 * be mistaken for a playable one. This reader deliberately does not fall back
 * to `matches`: an older deployment that still mixes them in would otherwise
 * drop scheduled fixtures into the live grid.
 */
export function extractUpcomingStreamMatches(payload: unknown): unknown[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return [];
  const value = (payload as Record<string, unknown>).upcoming;
  return Array.isArray(value) ? value : [];
}

/** Extract arrays from `{ matches: [...] }`, `{ matches: { events: [...] } }`,
 * and the common upstream `response`, `data`, `result`, and `live` envelopes. */
export function extractLiveStreamMatches(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];

  const record = payload as Record<string, unknown>;
  for (const key of ['matches', 'events', 'response', 'data', 'result', 'live']) {
    const value = record[key];
    if (Array.isArray(value)) return value;
    if (value && typeof value === 'object') {
      const nested = extractLiveStreamMatches(value);
      if (nested.length > 0) return nested;
    }
  }

  return [];
}
