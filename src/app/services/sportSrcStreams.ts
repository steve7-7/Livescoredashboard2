// SportSRC — the independent broadcast provider behind the /broadcasts page.
//
// Two ways in, deliberately kept in one module because they produce the same
// card shape:
//
//   V2  → through the `sportsrc` edge function, which holds the API key.
//         Fixtures grouped by league with country, flag and round, live status,
//         scores, and venue/referee/managers on the detail call.
//   V1  → `api.sportsrc.org/?data=…`, keyless and CORS-open, called directly.
//         A flat, curated list of fixtures, no league or status metadata.
//
// V2 is primary. V1 exists because V2 is metered (1,000 requests/day on the
// free tier) and a `429` must not empty the page — when the proxy fails, the
// page keeps listing broadcasts from the keyless endpoint instead of showing
// "nothing is on". Every match therefore carries the `source` it came from, and
// the detail lookup follows that source so ids are never crossed.
//
// The key itself never appears here: it lives in the `SPORTSRC_V2_KEY` secret
// and is attached inside the edge function. Anything in a Vite bundle is
// public.

import { projectId, publicAnonKey } from '/utils/supabase/info';

const FUNCTIONS_BASE = `https://${projectId}.supabase.co/functions/v1`;

/** Server-side proxy. Reads `type`, `sport`, `status`, `date`, `id`. */
export const SPORTSRC_PROXY_URL = `${FUNCTIONS_BASE}/sportsrc`;

/** Keyless V1 endpoint — the outage fallback, and the only key-free path. */
export const SPORTSRC_API_BASE = 'https://api.sportsrc.org/';

/**
 * How long a listing is reused. Matches the proxy's own cache window and the
 * provider's `Cache-Control: public, max-age=300`: asking again sooner spends
 * the daily allowance to receive the same bytes.
 */
export const SPORTSRC_CACHE_TTL_MS = 5 * 60 * 1000;
/** Feeds and venue data for one fixture change far less often than the list. */
export const SPORTSRC_DETAIL_TTL_MS = 10 * 60 * 1000;

export interface SportSrcCategory {
  id: string;
  name: string;
}

/**
 * What the provider lists today (probed 2026-10-26). Shipped so the first paint
 * has real chips and the first request is the one that matters — the fixtures —
 * not a discovery call.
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

/** Which API a card came from. Decides where its feeds are fetched. */
export type BroadcastSource = 'v2' | 'v1';

export type BroadcastStatus = 'live' | 'upcoming' | 'finished';

export interface BroadcastLeague {
  name: string;
  country?: string;
  flag?: string;
  logo?: string;
  round?: string;
}

export interface SportSrcMatch {
  id: string;
  source: BroadcastSource;
  sport: string;
  title: string;
  homeTeam: string;
  awayTeam: string;
  homeBadge?: string;
  awayBadge?: string;
  poster?: string;
  /** Kick-off instant in epoch ms. */
  startsAt?: number;
  popular: boolean;
  league: BroadcastLeague;
  status: BroadcastStatus;
  /** The provider's own words: "1st half", "Not started", … */
  statusDetail?: string;
  homeScore?: number;
  awayScore?: number;
}

export interface SportSrcFeed {
  id: string;
  /** 1-based index the provider uses for the feed. */
  streamNo: number;
  /** Human label, e.g. "English - ESPN+". Falls back to the feed's own name. */
  language: string;
  hd: boolean;
  /** HTTPS page to render in an iframe. */
  embedUrl: string;
  /** The provider's internal feed name (`lola`, `hdtv`, …). */
  provider: string;
  viewers: number;
}

export interface BroadcastVenue {
  stadium?: string;
  city?: string;
}

export interface BroadcastDetail {
  feeds: SportSrcFeed[];
  venue?: BroadcastVenue;
  referee?: string;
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

/**
 * First value that is a finite number.
 *
 * `null` and `''` are skipped rather than coerced: `Number(null)` is `0`, so a
 * scheduled fixture — whose score is `{ home: null, away: null }` — would
 * otherwise render a confident "0 - 0" before a ball had been kicked.
 */
function readNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue;
    const raw = typeof value === 'number' ? value : Number(value);
    if (Number.isFinite(raw)) return raw;
  }
  return undefined;
}

/**
 * Only HTTPS URLs are accepted.
 *
 * These strings are handed to `<img src>` and `<iframe src>`. Providers have
 * been seen to ship empty strings and, in other feeds, `javascript:`/`data:`
 * values; a permissive reader here would turn a provider mistake into script
 * execution on our own page.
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

/** Epoch ms from a provider timestamp that is already milliseconds. */
function readStartsAt(value: unknown): number | undefined {
  const parsed = readNumber(value);
  if (parsed === undefined || parsed <= 0) return undefined;
  // Their `date`/`timestamp` fields are milliseconds; tolerate seconds.
  return parsed > 1e12 ? parsed : parsed * 1000;
}

function readScore(value: unknown): number | undefined {
  const parsed = readNumber(value);
  return parsed === undefined ? undefined : Math.trunc(parsed);
}

/** V2 spells statuses `inprogress`/`notstarted`; V1 has none at all. */
export function readBroadcastStatus(raw: unknown): BroadcastStatus {
  const text = String(raw ?? '').toLowerCase();
  if (/inprogress|live|1st half|2nd half|halftime/.test(text)) return 'live';
  if (/finished|ended|ft|full.?time/.test(text)) return 'finished';
  return 'upcoming';
}

/**
 * V1 has no status field. The curated list mixes live and scheduled fixtures,
 * so the only honest signal is the kick-off time: anything that started more
 * than three hours ago is treated as finished rather than pretending it is on.
 */
function inferStatusFromKickoff(startsAt: number | undefined, now: number): BroadcastStatus {
  if (startsAt === undefined) return 'upcoming';
  if (startsAt > now) return 'upcoming';
  return now - startsAt > 3 * 60 * 60 * 1000 ? 'finished' : 'live';
}

// ---------------------------------------------------------------------------
// V2
// ---------------------------------------------------------------------------

/**
 * Normalize the V2 listing: `{ data: [ { league, matches: [ … ] } ] }`.
 *
 * The provider groups by league, which is the useful order — one header per
 * competition instead of a flat run of fixtures. Rows without both teams are
 * dropped; a card with one team is worse than no card.
 */
export function normalizeV2Listing(payload: unknown, sport: string): SportSrcMatch[] {
  const record = asRecord(payload);
  const groups = Array.isArray(record?.data) ? (record!.data as unknown[]) : [];

  const seen = new Set<string>();
  const matches: SportSrcMatch[] = [];

  for (const group of groups) {
    const block = asRecord(group);
    const leagueRecord = asRecord(block?.league);
    const rows = Array.isArray(block?.matches) ? (block!.matches as unknown[]) : [];

    const league: BroadcastLeague = {
      name: readText(leagueRecord?.name) ?? 'Football',
      ...(readText(leagueRecord?.country) ? { country: readText(leagueRecord?.country) } : {}),
      ...(toHttpsUrl(leagueRecord?.flag) ? { flag: toHttpsUrl(leagueRecord?.flag) } : {}),
      ...(toHttpsUrl(leagueRecord?.logo) ? { logo: toHttpsUrl(leagueRecord?.logo) } : {}),
      ...(readText(leagueRecord?.round) ? { round: readText(leagueRecord?.round) } : {}),
    };

    for (const raw of rows) {
      const row = asRecord(raw);
      if (!row) continue;

      const id = readText(row.id);
      if (!id || seen.has(id)) continue;

      const teams = asRecord(row.teams);
      const home = asRecord(teams?.home);
      const away = asRecord(teams?.away);
      const homeTeam = readText(home?.name);
      const awayTeam = readText(away?.name);
      if (!homeTeam || !awayTeam) continue;

      seen.add(id);

      const score = asRecord(row.score)?.current;
      const scoreRecord = asRecord(score);
      const homeScore = readScore(scoreRecord?.home);
      const awayScore = readScore(scoreRecord?.away);
      const leagueRound = readText(row.round);

      matches.push({
        id,
        source: 'v2',
        sport,
        title: readText(row.title) ?? `${homeTeam} vs ${awayTeam}`,
        homeTeam,
        awayTeam,
        ...(toHttpsUrl(home?.badge) ? { homeBadge: toHttpsUrl(home?.badge) } : {}),
        ...(toHttpsUrl(away?.badge) ? { awayBadge: toHttpsUrl(away?.badge) } : {}),
        ...(readStartsAt(row.timestamp) !== undefined ? { startsAt: readStartsAt(row.timestamp) } : {}),
        popular: false,
        league: { ...league, ...(leagueRound ? { round: leagueRound } : {}) },
        status: readBroadcastStatus(row.status),
        ...(readText(row.status_detail) ? { statusDetail: readText(row.status_detail) } : {}),
        ...(homeScore !== undefined ? { homeScore } : {}),
        ...(awayScore !== undefined ? { awayScore } : {}),
      });
    }
  }

  return matches.sort(
    (a, b) => (a.startsAt ?? Number.MAX_SAFE_INTEGER) - (b.startsAt ?? Number.MAX_SAFE_INTEGER),
  );
}

/**
 * Normalize the V2 detail: `{ data: { sources, info, match_info } }`.
 *
 * `language` is often the literal string "Unknown" on this plan, in which case
 * the provider's own feed name (`lola`, `hdtv`) is the only label available —
 * that is more useful to a viewer than "Feed 3".
 */
export function normalizeV2Detail(payload: unknown): BroadcastDetail {
  const record = asRecord(payload);
  const data = asRecord(record?.data) ?? record;

  const rows = Array.isArray(data?.sources) ? (data!.sources as unknown[]) : [];
  const seen = new Set<string>();
  const feeds: SportSrcFeed[] = [];

  rows.forEach((raw, index) => {
    const entry = asRecord(raw);
    if (!entry) return;

    const embedUrl = toHttpsUrl(entry.embedUrl);
    if (!embedUrl || seen.has(embedUrl)) return;
    seen.add(embedUrl);

    const provider = readText(entry.source) ?? 'unknown';

    feeds.push({
      id: readText(entry.id) ?? `feed-${index}`,
      streamNo: readNumber(entry.streamNo) ?? index + 1,
      language: feedLabel(readText(entry.language), provider),
      hd: entry.hd === true,
      embedUrl,
      provider,
      viewers: Math.max(0, Math.trunc(readNumber(entry.viewers) ?? 0)),
    });
  });

  feeds.sort((a, b) => a.streamNo - b.streamNo);

  const info = asRecord(data?.info);
  const venueRecord = asRecord(info?.venue);
  const stadium = readText(venueRecord?.stadium);
  const city = readText(venueRecord?.city);
  const referee = readText(asRecord(info?.referee)?.name);

  return {
    feeds,
    ...(stadium || city ? { venue: { ...(stadium ? { stadium } : {}), ...(city ? { city } : {}) } } : {}),
    ...(referee ? { referee } : {}),
  };
}

/**
 * The label a viewer sees for a feed.
 *
 * "Unknown" is what the provider sends when it has no language metadata, so
 * showing it verbatim would be noise on every row. The feed's own name is the
 * next best identifier, title-cased for display.
 */
export function feedLabel(language: string | undefined, provider: string): string {
  const clean = (language ?? '').trim();
  if (clean && !/^unknown$/i.test(clean)) return clean;
  if (!provider) return 'Feed';
  return provider.charAt(0).toUpperCase() + provider.slice(1);
}

// ---------------------------------------------------------------------------
// V1 (fallback)
// ---------------------------------------------------------------------------

function rowsOf(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const record = asRecord(payload);
  if (!record) return [];
  const data = record.data;
  if (Array.isArray(data)) return data;
  if (asRecord(data)) return [data];
  return [];
}

/** Normalize one V1 listing row. */
export function normalizeV1Match(raw: unknown, index: number, now: number): SportSrcMatch | null {
  const record = asRecord(raw);
  if (!record) return null;

  const teams = asRecord(record.teams);
  const home = asRecord(teams?.home);
  const away = asRecord(teams?.away);

  const homeTeam = readText(home?.name);
  const awayTeam = readText(away?.name);
  if (!homeTeam || !awayTeam) return null;

  const id = readText(record.id) ?? `sportsrc-${index}`;
  const startsAt = readStartsAt(record.date);

  return {
    id,
    source: 'v1',
    sport: readText(record.category) ?? 'football',
    title: readText(record.title) ?? `${homeTeam} vs ${awayTeam}`,
    homeTeam,
    awayTeam,
    ...(toHttpsUrl(home?.badge) ? { homeBadge: toHttpsUrl(home?.badge) } : {}),
    ...(toHttpsUrl(away?.badge) ? { awayBadge: toHttpsUrl(away?.badge) } : {}),
    ...(toHttpsUrl(record.poster) ? { poster: toHttpsUrl(record.poster) } : {}),
    ...(startsAt !== undefined ? { startsAt } : {}),
    popular: record.popular === true,
    // V1 sends no competition name with a listing row.
    league: { name: 'Broadcasts' },
    status: inferStatusFromKickoff(startsAt, now),
  };
}

/** Normalize a V1 listing payload: deduplicated, soonest kick-off first. */
export function normalizeV1Listing(payload: unknown, now = Date.now()): SportSrcMatch[] {
  const seen = new Set<string>();
  const matches: SportSrcMatch[] = [];

  rowsOf(payload).forEach((row, index) => {
    const match = normalizeV1Match(row, index, now);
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

/** Normalize a V1 detail payload (`{ data: { sources: [...] } }`). */
export function normalizeV1Detail(payload: unknown): BroadcastDetail {
  const record = asRecord(payload);
  const data = asRecord(record?.data) ?? record;
  const rows = Array.isArray(data?.sources) ? (data!.sources as unknown[]) : [];

  const seen = new Set<string>();
  const feeds: SportSrcFeed[] = [];

  rows.forEach((raw, index) => {
    const entry = asRecord(raw);
    if (!entry) return;

    const embedUrl = toHttpsUrl(entry.embedUrl);
    if (!embedUrl || seen.has(embedUrl)) return;
    seen.add(embedUrl);

    const provider = readText(entry.source) ?? 'unknown';

    feeds.push({
      id: readText(entry.id) ?? `feed-${index}`,
      streamNo: readNumber(entry.streamNo) ?? index + 1,
      language: feedLabel(readText(entry.language), provider),
      hd: entry.hd === true,
      embedUrl,
      provider,
      viewers: Math.max(0, Math.trunc(readNumber(entry.viewers) ?? 0)),
    });
  });

  feeds.sort((a, b) => a.streamNo - b.streamNo);
  return { feeds };
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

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

/** 138489 → "138k", 9952 → "9.9k". */
export function formatViewers(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '0';
  if (count < 1000) return String(Math.trunc(count));

  const thousands = count / 1000;
  if (count < 1_000_000) {
    // 999,600 would otherwise print as "1000k".
    if (thousands >= 999.5) return '1M';
    if (thousands >= 100) return `${Math.round(thousands)}k`;
    return `${Math.floor(thousands * 10) / 10}k`;
  }

  return `${Math.floor((count / 1_000_000) * 10) / 10}M`;
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

interface CacheEntry<T> {
  at: number;
  value: T;
}

const listingCache = new Map<string, CacheEntry<{ matches: SportSrcMatch[]; degraded: boolean }>>();
const detailCache = new Map<string, CacheEntry<BroadcastDetail>>();
let categoryCache: CacheEntry<SportSrcCategory[]> | null = null;

/** Forget every cached response (tests, and a manual hard refresh). */
export function clearSportSrcCache(): void {
  listingCache.clear();
  detailCache.clear();
  categoryCache = null;
}

interface RequestOptions {
  signal?: AbortSignal;
  /** Injectable clock, so TTLs can be tested without waiting. */
  now?: number;
  maxAgeMs?: number;
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

/**
 * One GET, with the failure modes classified.
 *
 * A transport failure and an error payload are reported differently: telling a
 * user "this sport has no broadcasts" when the network was down is a lie the
 * page cannot afford.
 */
async function requestJson(url: string, signal?: AbortSignal, authenticated = false): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        // The proxy is deployed with `verify_jwt`, so it needs the anon key.
        ...(authenticated ? { Authorization: `Bearer ${publicAnonKey}` } : {}),
      },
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
  // Both APIs answer 200 with `success: false` for a request they will not
  // serve, so the flag matters as much as the HTTP status.
  if (!response.ok || record?.success === false) {
    const message =
      readText(record?.message, record?.error) ??
      `The broadcast service failed with status ${response.status}.`;
    throw new SportSrcError(message, 'provider', response.status);
  }

  return payload;
}

function proxyUrl(params: Record<string, string>): string {
  const search = new URLSearchParams(params).toString();
  return `${SPORTSRC_PROXY_URL}?${search}`;
}

export interface BroadcastListing {
  matches: SportSrcMatch[];
  /**
   * True when the page is running on the keyless fallback because V2 could not
   * be read — the UI says so rather than silently showing less data.
   */
  degraded: boolean;
  /** Why V2 was skipped, when it was. */
  reason?: string;
}

/**
 * Read the listing for one sport and status.
 *
 * V2 first (richer: league, country, live status, scores), then V1 if the
 * proxy fails for any reason — a spent daily allowance, a rejected key, or a
 * cold function. V1 is keyless, so it keeps the page useful exactly when V2
 * cannot be.
 */
export async function loadBroadcastListing(
  sport: string,
  status: 'inprogress' | 'upcoming',
  options: RequestOptions = {},
): Promise<BroadcastListing> {
  const now = options.now ?? Date.now();
  const maxAge = options.maxAgeMs ?? SPORTSRC_CACHE_TTL_MS;
  const key = `${sport}:${status}`;

  const hit = listingCache.get(key);
  if (hit && now - hit.at < maxAge) return hit.value;

  let matches: SportSrcMatch[] = [];
  let degraded = false;
  let reason: string | undefined;

  try {
    const payload = await requestJson(
      proxyUrl({ type: 'matches', sport, status }),
      options.signal,
      true,
    );
    matches = normalizeV2Listing(payload, sport);
  } catch (err) {
    if (isAbort(err)) throw err;
    degraded = true;
    reason = err instanceof Error ? err.message : undefined;

    try {
      const payload = await requestJson(
        `${SPORTSRC_API_BASE}?data=matches&category=${encodeURIComponent(sport)}`,
        options.signal,
      );
      // V1 cannot filter by status, so the rows are narrowed here. Its curated
      // list mixes live and scheduled fixtures.
      const all = normalizeV1Listing(payload, now);
      matches = all.filter((match) =>
        status === 'inprogress' ? match.status === 'live' : match.status !== 'finished',
      );
    } catch (fallbackErr) {
      if (isAbort(fallbackErr)) throw fallbackErr;
      throw err instanceof SportSrcError
        ? err
        : new SportSrcError('The broadcast listing could not be loaded.', 'provider');
    }
  }

  const value = { matches, degraded, ...(reason ? { reason } : {}) };
  listingCache.set(key, { at: now, value });
  return value;
}

/**
 * Read the feeds (and venue) for one fixture, following the API it came from.
 *
 * Ids are not interchangeable between the two APIs, so the `source` on the
 * match picks the endpoint. Sending a V2 id to V1 would 404 silently.
 */
export async function loadBroadcastDetail(
  match: Pick<SportSrcMatch, 'id' | 'source' | 'sport'>,
  options: RequestOptions = {},
): Promise<BroadcastDetail> {
  const now = options.now ?? Date.now();
  const maxAge = options.maxAgeMs ?? SPORTSRC_DETAIL_TTL_MS;
  const key = `${match.source}:${match.id}`;

  const hit = detailCache.get(key);
  if (hit && now - hit.at < maxAge) return hit.value;

  const payload =
    match.source === 'v2'
      ? await requestJson(proxyUrl({ type: 'detail', id: match.id }), options.signal, true)
      : await requestJson(
          `${SPORTSRC_API_BASE}?data=detail&category=${encodeURIComponent(
            match.sport,
          )}&id=${encodeURIComponent(match.id)}`,
          options.signal,
        );

  const detail = match.source === 'v2' ? normalizeV2Detail(payload) : normalizeV1Detail(payload);
  detailCache.set(key, { at: now, value: detail });
  return detail;
}

/** The available sports. Falls back to the shipped list on any failure. */
export async function loadSportSrcCategories(
  options: RequestOptions = {},
): Promise<SportSrcCategory[]> {
  const now = options.now ?? Date.now();
  const maxAge = options.maxAgeMs ?? SPORTSRC_CACHE_TTL_MS;
  if (categoryCache && now - categoryCache.at < maxAge) return categoryCache.value;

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
