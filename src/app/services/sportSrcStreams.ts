// SportSRC — the independent broadcast provider behind the /broadcasts page.
//
// This is deliberately a SEPARATE source from the Watch page. It answers a
// different question: not "which live match can I watch right now" but "which
// matches have a broadcast, and on what feeds". One fixture comes back with a
// dozen-plus sources — different languages, HD and SD variants, viewer counts —
// and each source is an embed page rather than an HLS file.
//
// That shape drives every decision here:
//   • sources are iframe pages (`embedUrl`), so they are validated as https
//     URLs and never fed to the HLS player;
//   • the listing carries no scores or live status — only teams, badges and a
//     kick-off instant — so nothing on the page pretends to be a scoreboard;
//   • the provider serves `Cache-Control: public, max-age=300` and is CORS-open,
//     so results are cached in memory for the same five minutes instead of
//     being re-fetched on every render.
//
// The V1 endpoint is keyless, which is why the browser can call it directly.
// V2 (`api.sportsrc.org/v2`) answers 401 without `X-API-KEY` — it is not used.

export const SPORTSRC_API_BASE = 'https://api.sportsrc.org/';

/**
 * How long a response is reused. Matches the provider's own `max-age=300`:
 * asking again before it expires gets the same bytes from their edge anyway.
 */
export const SPORTSRC_CACHE_TTL_MS = 5 * 60 * 1000;

export interface SportSrcCategory {
  id: string;
  name: string;
}

/**
 * What `?data=sports` returns today (probed 2026-10-26). Shipped as the
 * starting list so the first paint has real tabs and the very first request is
 * the one that matters (the football listing), not a discovery call.
 */
export const SPORTSRC_FALLBACK_CATEGORIES: readonly SportSrcCategory[] = [
  { id: 'football', name: 'Football' },
  { id: 'basketball', name: 'Basketball' },
  { id: 'hockey', name: 'Hockey' },
  { id: 'baseball', name: 'Baseball' },
  { id: 'tennis', name: 'Tennis' },
  { id: 'fight', name: 'Fight (UFC, Boxing)' },
  { id: 'motor-sports', name: 'Motor Sports' },
  { id: 'american-football', name: 'American Football' },
  { id: 'rugby', name: 'Rugby' },
  { id: 'golf', name: 'Golf' },
];

export interface SportSrcMatch {
  id: string;
  category: string;
  title: string;
  homeTeam: string;
  awayTeam: string;
  homeBadge?: string;
  awayBadge?: string;
  poster?: string;
  /** Kick-off instant in epoch ms. Absent when the provider sends no date. */
  startsAt?: number;
  popular: boolean;
}

export interface SportSrcSource {
  id: string;
  /** 1-based index the provider uses for the feed. */
  streamNo: number;
  /** Human label, e.g. "English - ESPN+" or "Main". */
  language: string;
  hd: boolean;
  /** HTTPS page to render in an iframe. */
  embedUrl: string;
  source: string;
  viewers: number;
}

export class SportSrcError extends Error {
  /**
   * `'network'` — no answer at all (offline, DNS, timeout).
   * `'provider'` — an answer arrived but it was an error or unusable.
   */
  kind: 'network' | 'provider';
  status?: number;

  constructor(message: string, kind: 'network' | 'provider' = 'provider', status?: number) {
    super(message);
    this.name = 'SportSrcError';
    this.kind = kind;
    this.status = status;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readText(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function readNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    const parsed = typeof value === 'number' ? value : Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

/**
 * Only HTTPS URLs are accepted.
 *
 * These strings are handed straight to an `<iframe src>`. Providers have been
 * seen to ship empty strings and, in other feeds, `javascript:`/`data:` values;
 * a permissive reader here would turn a provider mistake into script execution
 * on our own page.
 */
export function toHttpsUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Epoch ms from the provider's `date` field (already milliseconds). */
function readStartsAt(value: unknown): number | undefined {
  const parsed = readNumber(value);
  if (parsed === undefined || parsed <= 0) return undefined;
  // Their `date` is milliseconds today; tolerate seconds from a future shape.
  return parsed > 1e12 ? parsed : parsed * 1000;
}

function rowsOf(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const record = asRecord(payload);
  if (!record) return [];
  const data = record.data;
  if (Array.isArray(data)) return data;
  // `?data=detail` puts a single object in `data`.
  if (asRecord(data)) return [data];
  return [];
}

/** Normalize one listing row. Returns null when it cannot be shown honestly. */
export function normalizeSportSrcMatch(raw: unknown, index: number): SportSrcMatch | null {
  const record = asRecord(raw);
  if (!record) return null;

  const teams = asRecord(record.teams);
  const home = asRecord(teams?.home);
  const away = asRecord(teams?.away);

  const homeTeam = readText(home?.name);
  const awayTeam = readText(away?.name);
  if (!homeTeam || !awayTeam) return null;

  const id = readText(record.id) ?? `sportsrc-${index}`;
  const title = readText(record.title) ?? `${homeTeam} vs ${awayTeam}`;
  const badHome = toHttpsUrl(home?.badge);
  const badAway = toHttpsUrl(away?.badge);

  return {
    id,
    category: readText(record.category) ?? 'football',
    title,
    homeTeam,
    awayTeam,
    ...(badHome ? { homeBadge: badHome } : {}),
    ...(badAway ? { awayBadge: badAway } : {}),
    ...(toHttpsUrl(record.poster) ? { poster: toHttpsUrl(record.poster) } : {}),
    ...(readStartsAt(record.date) !== undefined ? { startsAt: readStartsAt(record.date) } : {}),
    popular: record.popular === true,
  };
}

/**
 * Normalize a `?data=matches` payload: deduplicated, soonest kick-off first.
 *
 * Rows without a kick-off keep their provider order at the end rather than
 * being dropped — the provider always sends `date` today, but a missing one
 * must not silently hide a fixture that has a real broadcast.
 */
export function normalizeSportSrcMatches(payload: unknown): SportSrcMatch[] {
  const seen = new Set<string>();
  const matches: SportSrcMatch[] = [];

  rowsOf(payload).forEach((row, index) => {
    const match = normalizeSportSrcMatch(row, index);
    if (!match || seen.has(match.id)) return;
    seen.add(match.id);
    matches.push(match);
  });

  return matches.sort((a, b) => {
    const left = a.startsAt ?? Number.MAX_SAFE_INTEGER;
    const right = b.startsAt ?? Number.MAX_SAFE_INTEGER;
    return left - right;
  });
}

/**
 * Normalize a `?data=detail` payload into the playable feeds.
 *
 * Deduplicated by embed URL (the same feed is often listed twice at different
 * quality) and ordered by the provider's own `streamNo`.
 */
export function normalizeSportSrcSources(payload: unknown): SportSrcSource[] {
  const record = asRecord(payload);
  const detail = asRecord(record?.data) ?? record;
  const rows = Array.isArray(detail?.sources) ? (detail!.sources as unknown[]) : [];

  const seen = new Set<string>();
  const sources: SportSrcSource[] = [];

  rows.forEach((raw, index) => {
    const entry = asRecord(raw);
    if (!entry) return;

    const embedUrl = toHttpsUrl(entry.embedUrl);
    if (!embedUrl || seen.has(embedUrl)) return;

    seen.add(embedUrl);
    sources.push({
      id: readText(entry.id) ?? `source-${index}`,
      streamNo: readNumber(entry.streamNo) ?? index + 1,
      language: readText(entry.language) ?? 'Feed',
      hd: entry.hd === true,
      embedUrl,
      source: readText(entry.source) ?? 'unknown',
      viewers: Math.max(0, Math.trunc(readNumber(entry.viewers) ?? 0)),
    });
  });

  return sources.sort((a, b) => a.streamNo - b.streamNo);
}

/** Normalize `?data=sports` into the category chips. */
export function normalizeSportSrcCategories(payload: unknown): SportSrcCategory[] {
  const seen = new Set<string>();
  const categories: SportSrcCategory[] = [];

  for (const raw of rowsOf(payload)) {
    const record = asRecord(raw);
    if (!record) continue;
    const id = readText(record.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    categories.push({ id, name: readText(record.name) ?? id });
  }

  return categories;
}

/**
 * 138489 → "138k", 9952 → "9.9k".
 *
 * Truncates below 100k rather than rounding, so a feed does not read "10k"
 * while the count is still 9,952 — these numbers are decoration, and rounding
 * them up makes two very different audiences look identical.
 */
export function formatViewers(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '0';
  if (count < 1000) return String(Math.trunc(count));

  const thousands = count / 1000;
  if (count < 1_000_000) {
    // 999,600 would otherwise print as "1000k".
    if (thousands >= 999.5) return '1M';
    if (thousands >= 100) return `${Math.round(thousands)}k`;
    const truncated = Math.floor(thousands * 10) / 10;
    return `${truncated}k`;
  }

  return `${Math.floor((count / 1_000_000) * 10) / 10}M`;
}

interface CacheEntry<T> {
  at: number;
  value: T;
}

const matchCache = new Map<string, CacheEntry<SportSrcMatch[]>>();
const sourceCache = new Map<string, CacheEntry<SportSrcSource[]>>();
let categoryCache: CacheEntry<SportSrcCategory[]> | null = null;

/** Forget every cached SportSRC response (tests, and a manual hard refresh). */
export function clearSportSrcCache(): void {
  matchCache.clear();
  sourceCache.clear();
  categoryCache = null;
}

interface RequestOptions {
  signal?: AbortSignal;
  /** Injectable clock, so the TTL can be tested without waiting. */
  now?: number;
  maxAgeMs?: number;
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

/**
 * One GET against the provider, with the failure modes classified.
 *
 * A transport failure and an error payload are reported differently: telling a
 * user "this sport has no broadcasts" when the network was down is a lie the
 * page cannot afford.
 */
async function requestJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      signal,
    });
  } catch (err) {
    if (isAbort(err)) throw err;
    throw new SportSrcError('The broadcast service could not be reached.', 'network');
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text.trim()) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new SportSrcError(
        'The broadcast service returned an invalid response.',
        'provider',
        response.status,
      );
    }
  }

  const record = asRecord(payload);
  // The V1 API answers 200 with `{ success: false, message }` for a bad request,
  // so the flag matters as much as the HTTP status.
  if (!response.ok || record?.success === false) {
    const message =
      readText(record?.message, record?.error) ??
      `The broadcast service failed with status ${response.status}.`;
    throw new SportSrcError(message, 'provider', response.status);
  }

  return payload;
}

function matchUrl(category: string): string {
  return `${SPORTSRC_API_BASE}?data=matches&category=${encodeURIComponent(category)}`;
}

function detailUrl(category: string, id: string): string {
  return `${SPORTSRC_API_BASE}?data=detail&category=${encodeURIComponent(
    category,
  )}&id=${encodeURIComponent(id)}`;
}

function cached<T>(entry: CacheEntry<T> | undefined, now: number, maxAge: number): T | null {
  if (!entry) return null;
  return now - entry.at < maxAge ? entry.value : null;
}

/** Every match the provider says has a broadcast, for one sport. */
export async function loadSportSrcMatches(
  category: string,
  options: RequestOptions = {},
): Promise<SportSrcMatch[]> {
  const now = options.now ?? Date.now();
  const maxAge = options.maxAgeMs ?? SPORTSRC_CACHE_TTL_MS;
  const hit = cached(matchCache.get(category), now, maxAge);
  if (hit) return hit;

  const payload = await requestJson(matchUrl(category), options.signal);
  const matches = normalizeSportSrcMatches(payload);
  matchCache.set(category, { at: now, value: matches });
  return matches;
}

/** The feeds (languages/qualities) for one match. */
export async function loadSportSrcSources(
  category: string,
  id: string,
  options: RequestOptions = {},
): Promise<SportSrcSource[]> {
  const now = options.now ?? Date.now();
  const maxAge = options.maxAgeMs ?? SPORTSRC_CACHE_TTL_MS;
  const key = `${category}:${id}`;
  const hit = cached(sourceCache.get(key), now, maxAge);
  if (hit) return hit;

  const payload = await requestJson(detailUrl(category, id), options.signal);
  const sources = normalizeSportSrcSources(payload);
  sourceCache.set(key, { at: now, value: sources });
  return sources;
}

/** The available sports. Falls back to the shipped list on any failure. */
export async function loadSportSrcCategories(
  options: RequestOptions = {},
): Promise<SportSrcCategory[]> {
  const now = options.now ?? Date.now();
  const maxAge = options.maxAgeMs ?? SPORTSRC_CACHE_TTL_MS;
  const hit = cached(categoryCache ?? undefined, now, maxAge);
  if (hit) return hit;

  try {
    const payload = await requestJson(`${SPORTSRC_API_BASE}?data=sports`, options.signal);
    const categories = normalizeSportSrcCategories(payload);
    if (categories.length === 0) return [...SPORTSRC_FALLBACK_CATEGORIES];
    categoryCache = { at: now, value: categories };
    return categories;
  } catch (err) {
    // The category strip is navigation, not content: a failure here must not
    // take the page down, and the shipped list is accurate as of today.
    if (isAbort(err)) throw err;
    return [...SPORTSRC_FALLBACK_CATEGORIES];
  }
}
