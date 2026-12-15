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
import { readTeamColor } from './teamColor';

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
/**
 * How long a detail with no signed links is reused. Feeds and venue data for
 * one fixture change far less often than the list.
 *
 * A V3.5 detail carrying signed embed links lives only until its ticket nears
 * expiry (see SPORTSRC_EMBED_OPEN_MARGIN_MS) — this is an upper bound for the
 * locked and legacy responses that carry no `expiresAt`.
 */
export const SPORTSRC_DETAIL_TTL_MS = 10 * 60 * 1000;
/**
 * How much of a signed embed link's five-minute opening window must remain
 * before a cached detail is reused. A link with less than this left would race
 * the viewer's click against the provider's deadline, so the detail is fetched
 * again for a fresh ticket instead.
 */
export const SPORTSRC_EMBED_OPEN_MARGIN_MS = 60 * 1000;

/**
 * How far ahead the provider publishes fixtures, in days including today.
 *
 * Probed 2026-10-26: `date=` for today through +3 returned 42 / 42 / 24 / 15
 * matches; +4 and beyond returned none at all (`total_matches: 0`). Offering
 * more days than this would mean offering days that are always empty.
 */
export const SPORTSRC_UPCOMING_WINDOW_DAYS = 4;

export interface SportSrcCategory {
  id: string;
  name: string;
}

/**
 * What the keyless endpoint reports (probed 2026-10-26), shipped so the first
 * paint has real chips and the first request is the one that matters — the
 * fixtures — not a discovery call.
 *
 * This is V1's list, not V2's: V2's own catalog answers with a single sport.
 */
export const SPORTSRC_FALLBACK_CATEGORIES: readonly SportSrcCategory[] = [
  { id: 'football', name: 'Football' },
  { id: 'basketball', name: 'Basketball' },
  { id: 'american-football', name: 'American Football' },
  { id: 'hockey', name: 'Hockey' },
  { id: 'baseball', name: 'Baseball' },
  { id: 'motor-sports', name: 'Motor Sports' },
  { id: 'fight', name: 'Fight (UFC, Boxing)' },
  { id: 'tennis', name: 'Tennis' },
  { id: 'rugby', name: 'Rugby' },
  { id: 'golf', name: 'Golf' },
  { id: 'cricket', name: 'Cricket' },
  { id: 'afl', name: 'AFL' },
  { id: 'darts', name: 'Darts' },
  { id: 'billiards', name: 'Billiards' },
  { id: 'other', name: 'Other' },
];

/**
 * Sports V2 actually serves: football, and only football.
 *
 * Probed 2026-10-26. V2's own catalog (`?type=sports`) reports one sport, and
 * `?type=matches&sport=<anything>` *ignores* the parameter — `basketball`,
 * `hockey` and `tennis` each returned the identical 34-league football payload
 * (the 4-byte difference between them is just the echoed filter string).
 *
 * So V2 is never asked about another sport. Rendering its answer would put
 * football fixtures under a Basketball heading, which is worse than not
 * offering the sport: V1 covers all fifteen categories natively, so it is the
 * source for everything else.
 */
export const SPORTSRC_V2_SPORTS: ReadonlySet<string> = new Set(['football']);

/** Which API a card came from. Decides where its feeds are fetched. */
export type BroadcastSource = 'v2' | 'v1';

/**
 * A fixture has two teams. A channel is a 24/7 feed or a named event ("Sky
 * Sports Golf", "2026 European Championship | Day 4 S2") — the provider sends
 * those with `teams.home.name: null` and everything in `title`.
 *
 * Losing them would leave tennis, cricket, golf, darts and rugby with an empty
 * page: every row those categories carry is a channel.
 */
export type BroadcastKind = 'fixture' | 'channel';

export type BroadcastStatus = 'live' | 'upcoming' | 'finished';

export interface BroadcastLeague {
  name: string;
  country?: string;
  flag?: string;
  logo?: string;
  round?: string;
  /**
   * The provider's plan does not include play links for this competition.
   *
   * V3.5 emits `locked: true` on the league for a plan that cannot stream it
   * (a free key covers 20 competitions); the fixture, teams, score and status
   * still arrive in full. Absent means playable. It describes the request, not
   * the match, so it is never cached against a match id outside this response.
   */
  locked?: boolean;
}

export interface SportSrcMatch {
  id: string;
  kind: BroadcastKind;
  source: BroadcastSource;
  sport: string;
  title: string;
  /** Absent on `kind: 'channel'`, which has no teams. */
  homeTeam?: string;
  awayTeam?: string;
  homeBadge?: string;
  awayBadge?: string;
  /**
   * The provider's own team colour, when it sends one (`teams.home.color`).
   *
   * V2 has the field but returns `""` for every team probed on 2026-10-26, and
   * V1 has no colour field at all — so the artwork must not depend on it. It is
   * read anyway so that the day the provider populates it, the plate becomes
   * the club's colour with no code change.
   */
  homeColor?: string;
  awayColor?: string;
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
  /**
   * The signed link's deadline, epoch ms, when the provider sent one.
   *
   * V3.5 signs every `embedUrl` and hands out a ticket that must be OPENED
   * within ~5 minutes; `expiresAt` (unix seconds) is that deadline. Once the
   * player has rendered it keeps playing for hours — the expiry only governs
   * opening a stale link. Absent on legacy V1 feeds and on locked leagues
   * (which carry no link at all).
   */
  expiresAt?: number;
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
  /**
   * True when the provider withheld the play links for this fixture's league
   * because the configured plan does not cover it (`league.locked: true`, with
   * every source arriving as `embedUrl: ""`).
   *
   * The fixture row, score and status are still present. The page must say the
   * broadcast is unavailable on the current plan rather than "no feeds
   * announced", which would misread a plan limit as the provider having none.
   */
  locked?: boolean;
  /**
   * The fixture's own row, rebuilt from the detail payload.
   *
   * Both APIs return the whole match alongside its feeds (V1 under `data`, V2
   * under `data.match_info`), and the per-match page is reachable by URL — a
   * cold deep link has no listing row in memory. Carrying the row here is what
   * lets `/broadcasts/:source/:sport/:id` render a real header from one call
   * instead of fetching a listing to find itself in.
   *
   * Absent only if the provider sends feeds without a row.
   */
  match?: SportSrcMatch;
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

// Re-exported so callers keep importing from the provider module they already
// know; the implementation lives in `teamColor.ts` so artwork-only consumers do
// not pull this module (and its Supabase client) into their bundle.
export { readTeamColor };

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

/**
 * A feed's signed-link deadline (`sources[].expiresAt`), epoch ms.
 *
 * The provider documents unix seconds (probed live 2026-12-15: `1797346760`);
 * milliseconds are tolerated for the same reason `readStartsAt` tolerates them.
 */
function readFeedExpiry(value: unknown): number | undefined {
  const parsed = readNumber(value);
  if (parsed === undefined || parsed <= 0) return undefined;
  return parsed > 1e12 ? parsed : parsed * 1000;
}

/**
 * Whether a cached detail may still be served at `now`.
 *
 * A V3.5 feed carries a signed link that is only openable until `expiresAt`;
 * once that is within SPORTSRC_EMBED_OPEN_MARGIN_MS the entry must not be
 * reused — the viewer would click Play on a ticket that is already (or nearly)
 * dead. Details with no `expiresAt` (legacy V1, locked leagues) keep the full
 * TTL.
 */
function isDetailFresh(detail: BroadcastDetail, at: number, now: number, maxAge: number): boolean {
  if (now - at >= maxAge) return false;
  for (const feed of detail.feeds) {
    if (feed.expiresAt !== undefined && now >= feed.expiresAt - SPORTSRC_EMBED_OPEN_MARGIN_MS) {
      return false;
    }
  }
  return true;
}

/**
 * Whether a feed's link can still be opened now.
 *
 * Feeds with no `expiresAt` (legacy V1, or a payload predating signed links)
 * are treated as openable, exactly as before. A signed link is only usable
 * until its deadline minus the safety margin.
 */
export function isEmbedOpenable(
  feed: Pick<SportSrcFeed, 'expiresAt'>,
  now: number = Date.now(),
): boolean {
  if (feed.expiresAt === undefined) return true;
  return now < feed.expiresAt - SPORTSRC_EMBED_OPEN_MARGIN_MS;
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
/** The competition block V2 wraps each group of fixtures in. */
function readV2League(raw: unknown): BroadcastLeague {
  // A bare string is tolerated so a provider change cannot blank the header.
  const leagueRecord = asRecord(raw);
  if (!leagueRecord) return { name: readText(raw) ?? 'Football' };

  return {
    name: readText(leagueRecord.name) ?? 'Football',
    ...(readText(leagueRecord.country) ? { country: readText(leagueRecord.country) } : {}),
    ...(toHttpsUrl(leagueRecord.flag) ? { flag: toHttpsUrl(leagueRecord.flag) } : {}),
    ...(toHttpsUrl(leagueRecord.logo) ? { logo: toHttpsUrl(leagueRecord.logo) } : {}),
    ...(readText(leagueRecord.round) ? { round: readText(leagueRecord.round) } : {}),
    // V3.5 emits `locked: true` only when true; absent means playable.
    ...(leagueRecord.locked === true ? { locked: true } : {}),
  };
}

/**
 * A real scoreline as the provider printed it, e.g. `"2 - 1"` → `[2, 1]`.
 *
 * V3.5 says `score.display` is the field to render and is already `"- - -"`
 * when there is nothing to show. Reading the numbers out of it is the fallback
 * for a row whose `score.current` was not filled in; `"- - -"` never matches,
 * so a scheduled fixture still has no score rather than an invented 0-0.
 */
function readScoreDisplay(value: unknown): [number, number] | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(value);
  if (!match) return undefined;
  return [Number(match[1]), Number(match[2])];
}

/**
 * One V2 fixture row → one card.
 *
 * Shared by the listing (`data[].matches[]`) and the detail call
 * (`data.match_info`), which send the same row shape — that is what makes a
 * cold deep link possible. Returns null for anything without an id and both
 * teams, because a fixture card with one side is not a fixture.
 */
function normalizeV2Row(
  row: Record<string, unknown>,
  league: BroadcastLeague,
  sport: string,
): SportSrcMatch | null {
  const id = readText(row.id);
  if (!id) return null;

  const teams = asRecord(row.teams);
  const home = asRecord(teams?.home);
  const away = asRecord(teams?.away);
  const homeTeam = readText(home?.name);
  const awayTeam = readText(away?.name);
  if (!homeTeam || !awayTeam) return null;

  const scoreObject = asRecord(row.score);
  const scoreRecord = asRecord(scoreObject?.current);
  const displayScore = readScoreDisplay(scoreObject?.display);
  const homeScore = readScore(scoreRecord?.home) ?? displayScore?.[0];
  const awayScore = readScore(scoreRecord?.away) ?? displayScore?.[1];
  const leagueRound = readText(row.round);
  const startsAt = readStartsAt(row.timestamp);
  const homeColor = readTeamColor(home?.color);
  const awayColor = readTeamColor(away?.color);
  const statusDetail = readText(row.status_detail);

  return {
    id,
    kind: 'fixture',
    source: 'v2',
    sport,
    title: readText(row.title) ?? `${homeTeam} vs ${awayTeam}`,
    homeTeam,
    awayTeam,
    ...(toHttpsUrl(home?.badge) ? { homeBadge: toHttpsUrl(home?.badge) } : {}),
    ...(toHttpsUrl(away?.badge) ? { awayBadge: toHttpsUrl(away?.badge) } : {}),
    ...(homeColor ? { homeColor } : {}),
    ...(awayColor ? { awayColor } : {}),
    ...(startsAt !== undefined ? { startsAt } : {}),
    popular: false,
    league: { ...league, ...(leagueRound ? { round: leagueRound } : {}) },
    status: readBroadcastStatus(row.status),
    ...(statusDetail ? { statusDetail } : {}),
    ...(homeScore !== undefined ? { homeScore } : {}),
    ...(awayScore !== undefined ? { awayScore } : {}),
  };
}

/** Normalize a V2 listing: league groups flattened, soonest kick-off first. */
export function normalizeV2Listing(payload: unknown, sport: string): SportSrcMatch[] {
  const record = asRecord(payload);
  const groups = Array.isArray(record?.data) ? (record!.data as unknown[]) : [];

  const seen = new Set<string>();
  const matches: SportSrcMatch[] = [];

  for (const group of groups) {
    const block = asRecord(group);
    const league = readV2League(block?.league);
    const rows = Array.isArray(block?.matches) ? (block!.matches as unknown[]) : [];

    for (const raw of rows) {
      const row = asRecord(raw);
      if (!row) continue;

      const match = normalizeV2Row(row, league, sport);
      if (!match || seen.has(match.id)) continue;

      seen.add(match.id);
      matches.push(match);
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
 *
 * V3.5 details carry two things the legacy payload did not:
 *   • `sources[].expiresAt` — the deadline (unix seconds) for OPENING a signed
 *     `embedUrl`; kept on the feed so the cache can stop serving stale tickets.
 *   • a locked league — the fixture arrives in full, `sources` has the same
 *     length, but every `embedUrl` is `""` and there is no `expiresAt`. That
 *     is a plan limit, not an absence of feeds, so it is reported as `locked`
 *     rather than silently becoming an empty feed list.
 */
export function normalizeV2Detail(payload: unknown, sport = 'football'): BroadcastDetail {
  const record = asRecord(payload);
  const data = asRecord(record?.data) ?? record;

  const rows = Array.isArray(data?.sources) ? (data!.sources as unknown[]) : [];
  const seen = new Set<string>();
  const feeds: SportSrcFeed[] = [];
  let withheldLinks = 0;

  rows.forEach((raw, index) => {
    const entry = asRecord(raw);
    if (!entry) return;

    const rawEmbed = entry.embedUrl;
    const embedUrl = toHttpsUrl(rawEmbed);
    if (!embedUrl) {
      // A present-but-blank `embedUrl` is how V3.5 withholds a locked league's
      // play link (`embedUrl: ""`). A missing or non-https value is dropped as
      // unusable without being read as a lock.
      if (typeof rawEmbed === 'string' && rawEmbed.trim() === '') withheldLinks += 1;
      return;
    }
    if (seen.has(embedUrl)) return;
    seen.add(embedUrl);

    const provider = readText(entry.source) ?? 'unknown';
    const expiresAt = readFeedExpiry(entry.expiresAt);

    feeds.push({
      id: readText(entry.id) ?? `feed-${index}`,
      streamNo: readNumber(entry.streamNo) ?? index + 1,
      language: feedLabel(readText(entry.language), provider),
      hd: entry.hd === true,
      embedUrl,
      ...(expiresAt !== undefined ? { expiresAt } : {}),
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

  // The detail payload repeats the fixture row, so a cold deep link can render
  // its header without a listing call.
  const matchInfo = asRecord(data?.match_info);
  const league = matchInfo ? readV2League(matchInfo.league) : undefined;
  const match = matchInfo && league ? normalizeV2Row(matchInfo, league, sport) : null;

  // Locked either because the league says so, or because every announced
  // source arrived with its link withheld and none is playable.
  const locked = league?.locked === true || (rows.length > 0 && withheldLinks === rows.length);

  return {
    feeds,
    ...(locked ? { locked: true } : {}),
    ...(stadium || city ? { venue: { ...(stadium ? { stadium } : {}), ...(city ? { city } : {}) } } : {}),
    ...(referee ? { referee } : {}),
    ...(match ? { match } : {}),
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
  const title = readText(record.title);
  const isFixture = Boolean(homeTeam && awayTeam);

  // A row with no teams but a title is a channel or a named event. Those are
  // the *only* rows tennis, cricket, golf, darts and rugby carry, so dropping
  // them would empty five of the fifteen categories.
  if (!isFixture && !title) return null;

  const id = readText(record.id) ?? `sportsrc-${index}`;
  const startsAt = readStartsAt(record.date);

  // `date: 0` is how the provider marks a 24/7 channel (Sky Sports Golf), which
  // is always on. Anything that never starts never finishes either.
  const status =
    !isFixture && startsAt === undefined ? 'live' : inferStatusFromKickoff(startsAt, now);

  return {
    id,
    kind: isFixture ? 'fixture' : 'channel',
    source: 'v1',
    sport: readText(record.category) ?? 'football',
    title: title ?? `${homeTeam} vs ${awayTeam}`,
    ...(homeTeam ? { homeTeam } : {}),
    ...(awayTeam ? { awayTeam } : {}),
    ...(toHttpsUrl(home?.badge) ? { homeBadge: toHttpsUrl(home?.badge) } : {}),
    ...(toHttpsUrl(away?.badge) ? { awayBadge: toHttpsUrl(away?.badge) } : {}),
    ...(toHttpsUrl(record.poster) ? { poster: toHttpsUrl(record.poster) } : {}),
    ...(startsAt !== undefined ? { startsAt } : {}),
    popular: record.popular === true,
    // V1 sends no competition name with a listing row.
    league: { name: 'Broadcasts' },
    status,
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
export function normalizeV1Detail(payload: unknown, now = Date.now()): BroadcastDetail {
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

  // V1 answers a detail call with the whole row (`title`, `date`, `teams`,
  // `poster`) and hangs `sources` off it — the same shape as its listing rows,
  // so the listing normalizer reads it unchanged.
  const match = data ? normalizeV1Match(data, 0, now) : null;

  return { feeds, ...(match ? { match } : {}) };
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

/**
 * The provider's calendar day for an instant, `YYYY-MM-DD`.
 *
 * Deliberately UTC, not local. The provider filters `date=` by **its** day —
 * `date=2026-10-27` returns exactly the fixtures between 00:00Z and 23:59Z on
 * the 27th — so bucketing client-side by the local day would put a fixture
 * under a different date than the one the filter selected. Both sides agreeing
 * on UTC is what makes the chips and the server agree.
 */
export function utcDayKey(ms: number): string {
  if (!Number.isFinite(ms)) return '';
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '';

  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** `YYYY-MM-DD`, or undefined for anything else. Guards the `date=` parameter. */
export function readMatchday(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return undefined;

  // A regex match is not a date: 2026-02-31 and 2026-13-01 both match it.
  const [year, month, day] = trimmed.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  const roundTrips =
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day;

  return roundTrips ? trimmed : undefined;
}

/** The selectable matchdays, soonest first: today and the following three. */
export function upcomingMatchdays(
  now: number,
  days: number = SPORTSRC_UPCOMING_WINDOW_DAYS,
): string[] {
  const today = utcDayKey(now);
  if (!today) return [];

  const midnight = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: Math.max(0, days) }, (_, index) =>
    utcDayKey(midnight + index * 24 * 60 * 60 * 1000),
  );
}

/**
 * Whether a row belongs to a matchday.
 *
 * A 24/7 channel has no kick-off at all — it is on today and it will be on
 * tomorrow — so it belongs to every day rather than being hidden from all of
 * them. Everything with a real kick-off is compared on the provider's day.
 */
export function isOnMatchday(match: SportSrcMatch, day: string): boolean {
  if (match.startsAt === undefined) return true;
  return utcDayKey(match.startsAt) === day;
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

interface ListingValue {
  matches: SportSrcMatch[];
  degraded: boolean;
  reason?: string;
  days: string[];
}

/** The distinct matchdays present in a set of rows, soonest first. */
function daysOf(matches: SportSrcMatch[]): string[] {
  const days = new Set<string>();
  for (const match of matches) {
    if (match.startsAt === undefined) continue;
    const day = utcDayKey(match.startsAt);
    if (day) days.add(day);
  }
  return [...days].sort();
}

const listingCache = new Map<string, CacheEntry<ListingValue>>();
const detailCache = new Map<string, CacheEntry<BroadcastDetail>>();
// Non-football V1 returns one raw list for every status/day. Keep this cache
// separate so football's proxy, fallback, dates and quota behavior stay unchanged.
const v1SportCache = new Map<string, CacheEntry<unknown>>();
const v1SportPending = new Map<string, Promise<unknown>>();
let categoryCache: CacheEntry<SportSrcCategory[]> | null = null;

/** Forget every cached response (tests, and a manual hard refresh). */
export function clearSportSrcCache(): void {
  listingCache.clear();
  detailCache.clear();
  v1SportCache.clear();
  v1SportPending.clear();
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
  /**
   * The matchdays worth offering for this listing, soonest first.
   *
   * V2 can be asked about any day in its publication window, so this is that
   * window. V1 cannot be asked about a day at all, so this is the days its
   * rows actually fall on — offering more would be offering pages that are
   * empty because the question was never answerable, not because nothing is on.
   */
  days: string[];
}

/**
 * The keyless list for one sport, narrowed to the requested status.
 *
 * V1 cannot filter server-side, so the rows are narrowed here: its curated list
 * mixes live fixtures, channels that are always on, and scheduled events.
 */
async function loadV1Listing(
  sport: string,
  status: 'inprogress' | 'upcoming',
  now: number,
  signal?: AbortSignal,
  maxAge = SPORTSRC_CACHE_TTL_MS,
): Promise<SportSrcMatch[]> {
  const url = `${SPORTSRC_API_BASE}?data=matches&category=${encodeURIComponent(sport)}`;
  // Preserve football's existing fallback exactly; only other sports share V1 reads.
  let payload: unknown;
  if (sport === 'football') payload = await requestJson(url, signal);
  else {
    const cached = v1SportCache.get(sport);
    if (cached && now >= cached.at && now - cached.at < maxAge) payload = cached.value;
    else if (signal) {
      // A caller-owned cancellation must not cancel another subscriber's request.
      payload = await requestJson(url, signal);
      if (!signal.aborted) v1SportCache.set(sport, {at: now, value: payload});
    } else {
      let pending = v1SportPending.get(sport);
      if (!pending) {
        pending = requestJson(url);
        v1SportPending.set(sport, pending);
      }
      try {
        payload = await pending;
        if (v1SportPending.get(sport) === pending) v1SportCache.set(sport, {at: now, value: payload});
      } finally {
        if (v1SportPending.get(sport) === pending) v1SportPending.delete(sport);
      }
    }
  }
  // Never let a provider's mixed/mislabelled response put football under another
  // sport. Missing categories are not guessed. Football fallback is unchanged.
  return normalizeV1Listing(payload, now).filter((match) =>
    (sport === 'football' || match.sport === sport) &&
    (status === 'inprogress' ? match.status === 'live' : match.status !== 'finished'),
  );
}

export interface ListingOptions extends RequestOptions {
  /** Matchday, `YYYY-MM-DD`, on the provider's UTC calendar. */
  date?: string;
}

/**
 * Read the listing for one sport, status and matchday.
 *
 * Football reads V2 first (richer: league, country, live status, scores), then
 * V1 if the proxy fails for any reason — a spent daily allowance, a rejected
 * key, or a cold function. V1 is keyless, so it keeps the page useful exactly
 * when V2 cannot be.
 *
 * Every other sport reads V1 only, because that is the only API that
 * distinguishes sports at all: V2 accepts a `sport` parameter and ignores it,
 * answering with football regardless. Going through V2 first would show
 * football fixtures under a Basketball heading, and only after the fallback
 * logic failed would the right sport appear — so the branch is made up front.
 *
 * The two APIs also differ on dates, and in opposite directions:
 *
 *   V2 filters `date=` itself — and is the *only* way to see day three, since
 *   an undated call returns just today and tomorrow.
 *   V1 ignores `date=` completely (probed: two distant dates returned
 *   byte-identical payloads), so its rows are filtered here instead.
 */
export async function loadBroadcastListing(
  sport: string,
  status: 'inprogress' | 'upcoming',
  options: ListingOptions = {},
): Promise<BroadcastListing> {
  const now = options.now ?? Date.now();
  const maxAge = options.maxAgeMs ?? SPORTSRC_CACHE_TTL_MS;

  // "Live now" is live now, not on a matchday: a date there would only ever
  // empty the page for no gain.
  const date = status === 'upcoming' ? readMatchday(options.date) : undefined;
  const usesServerDates = SPORTSRC_V2_SPORTS.has(sport);

  // V2 bakes the day into the response, so it belongs in the key. V1 returns
  // the same list whatever day is asked for, so one fetch serves every day —
  // and the filter runs on each read.
  const key = `${sport}:${status}:${usesServerDates ? (date ?? 'all') : 'all'}`;

  const hit = usesServerDates ? listingCache.get(key) : undefined;
  const entry =
    hit && now - hit.at < maxAge
      ? hit
      : { at: now, value: await fetchListing(sport, status, date, now, options.signal, maxAge) };

  if (usesServerDates && entry !== hit) listingCache.set(key, entry);

  const matches =
    date && !usesServerDates
      ? entry.value.matches.filter((match) => isOnMatchday(match, date))
      : entry.value.matches;

  return {
    matches,
    degraded: entry.value.degraded,
    days: entry.value.days,
    ...(entry.value.reason ? { reason: entry.value.reason } : {}),
  };
}

/** One upstream read, before any client-side matchday filtering. */
async function fetchListing(
  sport: string,
  status: 'inprogress' | 'upcoming',
  date: string | undefined,
  now: number,
  signal?: AbortSignal,
  maxAge = SPORTSRC_CACHE_TTL_MS,
): Promise<ListingValue> {
  if (!SPORTSRC_V2_SPORTS.has(sport)) {
    // Not a fallback: V1 is the intended source for this sport, so the page
    // must not apologise for using it.
    const matches = await loadV1Listing(sport, status, now, signal, maxAge);
    return { matches, degraded: false, days: daysOf(matches) };
  }

  try {
    const payload = await requestJson(
      proxyUrl({ type: 'matches', sport, status, ...(date ? { date } : {}) }),
      signal,
      true,
    );
    return {
      matches: normalizeV2Listing(payload, sport),
      degraded: false,
      days: upcomingMatchdays(now),
    };
  } catch (err) {
    if (isAbort(err)) throw err;

    const reason = err instanceof Error ? err.message : undefined;

    try {
      const rows = await loadV1Listing(sport, status, now, signal);
      // The fallback cannot honour the requested day — V1 ignores `date` — so
      // it is applied here. Returning the whole list under a single day's chip
      // would quietly show the wrong day's fixtures.
      const matches = date ? rows.filter((match) => isOnMatchday(match, date)) : rows;
      return {
        matches,
        degraded: true,
        days: daysOf(rows),
        ...(reason ? { reason } : {}),
      };
    } catch (fallbackErr) {
      if (isAbort(fallbackErr)) throw fallbackErr;
      throw err instanceof SportSrcError
        ? err
        : new SportSrcError('The broadcast listing could not be loaded.', 'provider');
    }
  }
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
  const key = match.source === 'v1' && match.sport !== 'football'
    ? `${match.source}:${match.sport}:${match.id}`
    : `${match.source}:${match.id}`;

  const hit = detailCache.get(key);
  if (hit && isDetailFresh(hit.value, hit.at, now, maxAge)) return hit.value;

  const payload =
    match.source === 'v2'
      ? await requestJson(proxyUrl({ type: 'detail', id: match.id }), options.signal, true)
      : await requestJson(
          `${SPORTSRC_API_BASE}?data=detail&category=${encodeURIComponent(
            match.sport,
          )}&id=${encodeURIComponent(match.id)}`,
          options.signal,
        );

  const detail =
    match.source === 'v2'
      ? normalizeV2Detail(payload, match.sport)
      : normalizeV1Detail(payload, now);
  if (match.source === 'v1' && match.sport !== 'football' && detail.match && detail.match.sport !== match.sport) {
    throw new SportSrcError('The broadcast provider returned a different sport.');
  }
  // A ticket that is already within the safety margin could never be served
  // from cache, so storing it would only risk handing out a dead link.
  if (isDetailFresh(detail, now, now, maxAge)) detailCache.set(key, { at: now, value: detail });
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
