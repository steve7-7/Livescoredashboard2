// Typed normalizers — convert raw API payloads (Supabase edge functions,
// RapidAPI providers) into the app's canonical domain types.
// Pure functions: no side effects, no console logging, unit-testable.

import { LiveMatch, NewsArticle } from '@/app/data/sportsData';
import { formatKickoffTime, formatMinute, toIsoTimestamp } from './matchTime';

// ─── Matches ────────────────────────────────────────────────────────────────

/** Raw match payload as returned by the edge functions. Field names vary by provider. */
export interface ApiMatch {
  id?: string | number;
  match_id?: string | number;
  homeTeam?: unknown;
  awayTeam?: unknown;
  home?: unknown;
  away?: unknown;
  league?: unknown;
  tournament?: unknown;
  competition?: unknown;
  country?: unknown;
  state?: Record<string, unknown> | null;
  status?: unknown;
  date?: unknown;
  kickoff?: unknown;
  kickoffAt?: unknown;
  start_time?: unknown;
  startTimestamp?: unknown;
  startTime?: unknown;
  utcDate?: unknown;
  match_date?: unknown;
  match_status?: string;
  time?: string;
  match_time?: string;
  minute?: string;
  elapsed?: string | number;
  home_score?: string | number;
  away_score?: string | number;
  homeScore?: string | number;
  awayScore?: string | number;
  localteam_score?: string | number;
  visitorteam_score?: string | number;
  score?: Record<string, unknown>;
  home_color?: string;
  away_color?: string;
  homeColor?: string;
  awayColor?: string;
  [key: string]: unknown;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function readName(value: unknown): string {
  const record = asRecord(value);
  if (record) return String(record.name ?? record.longName ?? record.shortName ?? '');
  return value == null ? '' : String(value);
}

function readLogo(value: unknown): string | undefined {
  const record = asRecord(value);
  if (record) {
    const logo = record.logo ?? record.image ?? record.crest ?? record.badge;
    return typeof logo === 'string' ? logo : undefined;
  }
  return undefined;
}

function determineSport(league: string): LiveMatch['sport'] {
  const lower = league.toLowerCase();
  if (lower.includes('nfl') || lower.includes('football')) return 'football';
  if (lower.includes('nba') || lower.includes('basketball')) return 'basketball';
  if (lower.includes('mlb') || lower.includes('baseball')) return 'baseball';
  if (lower.includes('atp') || lower.includes('tennis') || lower.includes('wta')) return 'tennis';
  if (lower.includes('nhl') || lower.includes('hockey')) return 'hockey';
  return 'soccer';
}

function readHomeTeam(match: ApiMatch): string {
  if (typeof match.homeTeam === 'object' && match.homeTeam !== null) return readName(match.homeTeam);
  if (typeof match.home === 'object' && match.home !== null) return readName(match.home);
  return String(match.homeTeam ?? match.home ?? match.home_team ?? match.localteam_name ?? 'Home Team');
}

function readAwayTeam(match: ApiMatch): string {
  if (typeof match.awayTeam === 'object' && match.awayTeam !== null) return readName(match.awayTeam);
  if (typeof match.away === 'object' && match.away !== null) return readName(match.away);
  return String(match.awayTeam ?? match.away ?? match.away_team ?? match.visitorteam_name ?? 'Away Team');
}

function readLeague(match: ApiMatch): string {
  const league = match.league ?? match.tournament ?? match.competition ?? match.league_name;
  if (league && typeof league === 'object') return readName(league);
  return String(league || 'Unknown League');
}

function readScores(match: ApiMatch): { homeScore: number; awayScore: number } {
  // state.score.current ("1 - 0")
  const state = asRecord(match.state);
  const stateScore = asRecord(state?.score);
  if (typeof stateScore?.current === 'string') {
    const parts = stateScore.current.split('-').map((s) => parseInt(s.trim(), 10));
    if (parts.length >= 2) return { homeScore: parts[0] || 0, awayScore: parts[1] || 0 };
  }
  // nested home/away objects with score
  const home = asRecord(match.home);
  const away = asRecord(match.away);
  if (home && home.score !== undefined) {
    return {
      homeScore: parseInt(String(home.score), 10) || 0,
      awayScore: away ? parseInt(String(away.score), 10) || 0 : 0,
    };
  }
  // AllSports-style nested score objects (`homeScore.current`) and flat
  // provider fields are both common.
  const score = asRecord(match.score);
  const homeScoreObject = asRecord(match.homeScore);
  const awayScoreObject = asRecord(match.awayScore);
  const homeValue = homeScoreObject?.current ?? homeScoreObject?.display ?? match.home_score ?? match.homeScore ?? match.localteam_score ?? score?.home ?? '0';
  const awayValue = awayScoreObject?.current ?? awayScoreObject?.display ?? match.away_score ?? match.awayScore ?? match.visitorteam_score ?? score?.away ?? '0';
  return {
    homeScore: parseInt(String(homeValue), 10) || 0,
    awayScore: parseInt(String(awayValue), 10) || 0,
  };
}

/**
 * Which lifecycle state a raw payload describes.
 *
 * Two bugs lived here:
 *
 *  1. Anything unrecognised fell through to `'live'`, and providers describe a
 *     fixture that has not kicked off as "Not Started" / "NS" / "Scheduled".
 *     Those matches were badged Live with a `0'` clock.
 *  2. The finished check used `raw.includes('ft')`, which is a substring rather
 *     than a word test.
 *
 * Matching is now word-bounded, and the scheduled case is explicit.
 */
function readStatus(match: ApiMatch): LiveMatch['status'] {
  const state = asRecord(match.state);
  let raw = '';
  if (typeof state?.description === 'string') {
    raw = state.description.toLowerCase();
  } else if (match.status && typeof match.status === 'object') {
    const status = match.status as Record<string, unknown>;
    const type = String(status.type ?? status.description ?? status.status ?? '').toLowerCase();
    // Explicit flags beat the free-text description: they are unambiguous.
    if (status.finished) return 'final';
    if (status.ongoing || status.started || status.live) return 'live';
    raw = type;
  } else {
    raw = String(match.status ?? match.match_status ?? '').toLowerCase();
  }

  // Checked before "live" so "Full Time" is not caught by a looser rule.
  if (/\b(finished|final|ended|full[\s-]?time|ft|aet|after[\s-]?pen)\b/.test(raw)) return 'final';
  if (/\b(half[\s-]?time|halftime|ht|interval|break)\b/.test(raw)) return 'halftime';
  if (
    /\b(not[\s-]?started|scheduled|upcoming|pre[\s-]?match|tbd|ns|postponed|cancelled|canceled|abandoned|delayed|suspended)\b/.test(
      raw,
    )
  ) {
    return 'scheduled';
  }

  // No status information at all: assume in play, which is the historical
  // behaviour and the safer assumption for a feed built around live scores.
  return 'live';
}

/**
 * Elapsed minute, but only while a match is actually in play.
 *
 * Returns undefined for `0` — "not started" and "no clock" both surface as a
 * zero, and rendering a confident `0'` was the visible symptom of the
 * scheduled-matches-labelled-live bug.
 */
function readMinute(match: ApiMatch, status: LiveMatch['status']): string | undefined {
  if (status === 'final' || status === 'scheduled') return undefined;
  if (status === 'halftime') return undefined;

  const state = asRecord(match.state);
  const fromClock = formatMinute(state?.clock);
  if (fromClock) return fromClock;

  const statusObj = asRecord(match.status);
  const liveTime = asRecord(statusObj?.liveTime);
  if (typeof liveTime?.short === 'string') {
    // `liveTime.short` is already a display label ("67'", "90+3'").
    return formatMinute(liveTime.short) ?? liveTime.short;
  }

  const timeObject = asRecord(match.time);
  return formatMinute(timeObject?.minute ?? match.minute ?? match.elapsed);
}

/** Kickoff instant, from whichever field the provider chose to populate. */
function readKickoffAt(match: ApiMatch): string | undefined {
  const state = asRecord(match.state);

  const candidates = [
    match.date,
    match.kickoff,
    match.kickoffAt,
    match.start_time,
    match.startTimestamp,
    match.startTime,
    match.utcDate,
    match.match_date,
    state?.startTimestamp,
  ];

  for (const candidate of candidates) {
    const iso = toIsoTimestamp(candidate);
    if (iso) return iso;
  }
  return undefined;
}

/**
 * The card's time slot, chosen by status rather than by which field happens to
 * be populated.
 *
 * The old implementation tested `state.clock` *first*, so a finished match
 * carrying `clock: 90` displayed `90'` instead of `FT`, and a fixture that had
 * not started displayed `0'`. Status now decides.
 */
function readTime(
  match: ApiMatch,
  status: LiveMatch['status'],
  minute: string | undefined,
  kickoffAt: string | undefined,
): string {
  if (status === 'final') return 'FT';
  if (status === 'halftime') return 'HT';

  if (status === 'scheduled') {
    return formatKickoffTime(kickoffAt) ?? 'TBD';
  }

  if (minute) return minute;

  // Period clocks that are not elapsable minutes (NFL "Q3 8:42", MLB "Top 7th",
  // tennis "Set 2") come through as display strings.
  const state = asRecord(match.state);
  if (typeof state?.clock === 'string' && state.clock.trim()) return state.clock.trim();

  const statusObj = asRecord(match.status);
  const liveTime = asRecord(statusObj?.liveTime);
  if (typeof liveTime?.short === 'string' && liveTime.short.trim()) return liveTime.short.trim();

  const timeObject = asRecord(match.time);
  if (typeof timeObject?.short === 'string' && timeObject.short.trim()) return timeObject.short.trim();

  const fallback = match.time ?? match.match_time;
  if (typeof fallback === 'string' && fallback.trim()) return fallback.trim();

  return 'LIVE';
}

const TEAM_COLORS = [
  '#E31837', '#00338D', '#003594', '#004687', '#AA0000', '#203731',
  '#552583', '#007A33', '#98002E', '#1D428A', '#0E2240', '#1D1160',
  '#C60C30', '#0851BA', '#6CABDE', '#EF0107', '#C8102E', '#0051BA',
  '#0C2C56', '#BD3039', '#005A9C', '#FD5000', '#001F3F', '#FF4136',
];

/** Deterministic color per team name (stable across renders & devices). */
export function generateColorForTeam(teamName: string): string {
  let hash = 0;
  for (let i = 0; i < teamName.length; i++) {
    hash = teamName.charCodeAt(i) + ((hash << 5) - hash);
  }
  return TEAM_COLORS[Math.abs(hash) % TEAM_COLORS.length];
}

/**
 * Extract the match array from the various provider response envelopes.
 *
 * Lives here, not in the live-scores hook, because the match-detail route needs
 * the identical unwrapping. It previously had its own three bespoke transforms
 * that recognised none of the real envelopes (`{ data: [...] }` among them), so
 * `/match/:id` silently fell back to demo data for every match.
 */
export function extractMatchArray(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  const record = data as Record<string, unknown>;
  for (const key of ['matches', 'response', 'data', 'result', 'live', 'events']) {
    if (Array.isArray(record[key])) return record[key] as unknown[];
  }
  return [];
}

/** Deterministic fallback numeric id when the payload has none (stable React keys). */
export function matchFallbackId(match: ApiMatch): number {
  const home = readHomeTeam(match);
  const away = readAwayTeam(match);
  const seed = `${match.league ?? 'league'}-${home}-${away}`.toLowerCase();
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash) % 2_000_000_000;
}

export function normalizeMatch(match: ApiMatch): LiveMatch | null {
  try {
    const homeTeam = readHomeTeam(match);
    const awayTeam = readAwayTeam(match);
    const league = readLeague(match);
    const status = readStatus(match);
    const { homeScore, awayScore } = readScores(match);
    const minute = readMinute(match, status);
    const kickoffAt = readKickoffAt(match);

    const country = asRecord(match.country);

    const rawId = match.id ?? match.match_id;
    const numericId = typeof rawId === 'number' ? rawId : parseInt(String(rawId), 10);

    return {
      id: Number.isFinite(numericId) ? numericId : matchFallbackId(match),
      sport: determineSport(league),
      league,
      homeTeam,
      awayTeam,
      homeScore,
      awayScore,
      time: readTime(match, status, minute, kickoffAt),
      status,
      minute,
      kickoffAt,
      homeColor: match.home_color ?? match.homeColor ?? generateColorForTeam(homeTeam),
      awayColor: match.away_color ?? match.awayColor ?? generateColorForTeam(awayTeam),
      homeAbbr: homeTeam.slice(0, 3).toUpperCase(),
      awayAbbr: awayTeam.slice(0, 3).toUpperCase(),
      homeLogo: readLogo(match.homeTeam ?? match.home),
      awayLogo: readLogo(match.awayTeam ?? match.away),
      leagueLogo: readLogo(match.league ?? match.tournament),
      countryLogo: readLogo(country),
    };
  } catch {
    return null;
  }
}

// ─── News ───────────────────────────────────────────────────────────────────

/** Raw news item as returned by the football-news edge function. */
export interface ApiNewsItem {
  title?: string;
  headline?: string;
  news_title?: string;
  description?: string;
  summary?: string;
  excerpt?: string;
  content?: string;
  news_description?: string;
  author?: string;
  source?: string;
  publisher?: string;
  category?: string;
  league_name?: string;
  image?: string;
  image_url?: string;
  thumbnail?: string;
  imageUrl?: string;
  publishedAt?: string;
  published_at?: string;
  date?: string;
  published?: string;
  news_date?: string;
  [key: string]: unknown;
}

function formatNewsTime(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return 'Just now';
  const diffHours = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60));
  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffHours < 24 * 7) return `${Math.floor(diffHours / 24)}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function normalizeNewsArticle(item: ApiNewsItem, index: number): NewsArticle | null {
  try {
    const dateStr = item.publishedAt ?? item.published_at ?? item.date ?? item.published ?? item.news_date;
    return {
      id: index + 1,
      title: item.title ?? item.headline ?? item.news_title ?? 'No title',
      excerpt: item.description ?? item.summary ?? item.excerpt ?? item.content ?? item.news_description ?? 'Read more...',
      time: dateStr ? formatNewsTime(dateStr) : 'Just now',
      author: item.author ?? item.source ?? item.publisher ?? 'Football News',
      category: item.category ?? item.league_name ?? 'Premier League',
      image: item.image ?? item.image_url ?? item.thumbnail ?? item.imageUrl ?? 'https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=800',
      readTime: '5 min read',
    };
  } catch {
    return null;
  }
}

// ─── Transfers ──────────────────────────────────────────────────────────────

export interface Transfer {
  id: string;
  player: string;
  from: string;
  to: string;
  fee: string;
  date: string;
}

/** Raw transfer item — field names vary by provider. */
export interface ApiTransfer {
  player?: unknown;
  player_name?: unknown;
  name?: unknown;
  athlete?: unknown;
  from?: unknown;
  from_team?: unknown;
  old_team?: unknown;
  previous_team?: unknown;
  source?: unknown;
  to?: unknown;
  to_team?: unknown;
  new_team?: unknown;
  current_team?: unknown;
  destination?: unknown;
  fee?: unknown;
  transfer_fee?: unknown;
  price?: unknown;
  amount?: unknown;
  date?: unknown;
  transfer_date?: unknown;
  created_at?: unknown;
  id?: unknown;
  [key: string]: unknown;
}

function readString(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  const record = asRecord(value);
  if (record) return readString(record.name ?? record.displayName ?? record.title ?? record.shortName);
  return '';
}

/** Extract the array of transfer items from a provider response envelope. */
export function getTransferList(data: unknown): ApiTransfer[] {
  if (Array.isArray(data)) return data.filter((item): item is ApiTransfer => Boolean(item && typeof item === 'object'));
  const record = asRecord(data);
  if (!record) return [];
  for (const key of ['response', 'data', 'transfers', 'results']) {
    if (Array.isArray(record[key])) return getTransferList(record[key]);
  }
  return [];
}

export function normalizeTransfer(item: ApiTransfer, index: number): Transfer | null {
  const player = readString(item.player ?? item.player_name ?? item.name ?? item.athlete);
  if (!player) return null;

  return {
    id: readString(item.id) || `${player}-${index}`,
    player,
    from: readString(item.from ?? item.from_team ?? item.old_team ?? item.previous_team ?? item.source) || 'Free agent',
    to: readString(item.to ?? item.to_team ?? item.new_team ?? item.current_team ?? item.destination) || 'Undisclosed',
    fee: readString(item.fee ?? item.transfer_fee ?? item.price ?? item.amount) || 'Undisclosed',
    date: readString(item.date ?? item.transfer_date ?? item.created_at) || 'Recent',
  };
}
