import { projectId, publicAnonKey } from '/utils/supabase/info';
import type { Match } from '@/app/data/mockData';

const STREAMS_API_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-ed1dd9fb`;

export const LIVE_STREAMS_URL = `${STREAMS_API_BASE}/streams/live`;

export class StreamApiError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'StreamApiError';
    this.status = status;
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

async function request(path: string): Promise<unknown> {
  let response: Response;

  try {
    response = await fetch(`${STREAMS_API_BASE}${path}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        Accept: 'application/json',
      },
      credentials: 'omit',
    });
  } catch {
    throw new StreamApiError('The stream service is unavailable. Please try again later.');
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
 * The stream provider expects this compact slug format. Keep the same slug
 * convention for the listing card and the per-match endpoint, then URL-encode
 * it at the HTTP boundary so team names containing punctuation cannot break
 * the route.
 */
export function buildMatchSlug(match: Pick<Match, 'homeTeam' | 'awayTeam' | 'league' | 'id'>): string {
  const compact = (value: string) => value.toLowerCase().replace(/\s+/g, '');
  return `${compact(match.homeTeam)}-vs-${compact(match.awayTeam)}-${compact(match.league)}-${match.id}`;
}

export async function getLiveStreamMatches(): Promise<unknown> {
  const payload = await request('/streams/live');
  if (payload && typeof payload === 'object' && 'error' in payload) {
    throw new StreamApiError(readErrorMessage(payload, 'The live stream listing is unavailable.'));
  }
  return payload;
}

export async function getStreamForMatch(match: Match): Promise<unknown> {
  const slug = buildMatchSlug(match);
  const payload = await request(`/stream/${encodeURIComponent(slug)}`);

  if (!payload || typeof payload !== 'object') {
    throw new StreamApiError('The stream server returned no stream data.');
  }

  const record = payload as Record<string, unknown>;
  if (record.error) {
    throw new StreamApiError(readErrorMessage(payload, 'No stream is available for this match.'));
  }

  if (!record.success || record.streamData == null || record.streamData === '') {
    throw new StreamApiError(
      readErrorMessage(payload, 'No stream is available for this match.'),
    );
  }

  return record.streamData;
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
