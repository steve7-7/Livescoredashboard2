import { espnTeamStatistics, espnStatRows, espnLineups, type EspnStatRow } from "./espnMatchData";
import { publishedEspnBroadcast } from './espnBroadcast';
import type { MatchLineups } from "./matchLineups";
import { espnApiUrl } from './espnProxy';

// ESPN public match-summary client.
//
// Hits the keyless, same-origin proxied endpoint:
//   https://site.api.espn.com/apis/site/v2/sports/{sportSlug}/summary?event={eventId}
// The response includes:
//   - header ............ game state, teams, score, clock, venue, broadcast info
//   - boxscore.teams ..... per-team stat tables (possessionPct, totalShots, etc.)
//   - commentary ........ play-by-play events (soccer uses this for key moments + general text)
//   - plays ............. alternative key used by some sports
//
// We also expose a `resolveEspnEvent` helper that fuzzy-matches a LiveMatch
// (homeTeam/awayTeam/kickoffAt) against an ESPN scoreboard feed, so the
// match-centre can attach ESPN commentary even when the upstream provider
// (football-highlights-api) doesn't hand us an ESPN event id directly.

export interface EspnTeamStats {
  possession: number | null;
  shots: number | null;
  shotsOnTarget: number | null;
  corners: number | null;
  fouls: number | null;
  yellowCards: number | null;
  redCards: number | null;
}

export interface EspnTopScorer {
  name: string;
  /** Goals this season for the team. */
  goals: number;
}

export interface EspnScorerEntry {
  /** Scoring player name. */
  name: string;
  /** Clock label when the goal was scored, e.g. "67'", "45+2'". */
  clock: string;
}

/** ESPN BET / scoreboard-embedded odds, converted to decimal for consistency. */
export interface EspnOdds {
  provider: string;
  details?: string;
  /** Spread line (e.g. -1.5 for basketball), when published. */
  spread?: number;
  /** Over/under goals/points line. */
  overUnder?: number;
  overOdds?: number;
  underOdds?: number;
  bttsYes?: number;
  bttsNo?: number;
  /** 1X2 (football) or moneyline decimal prices. */
  home?: number;
  draw?: number;
  away?: number;
}

export interface EspnTeamInfo {
  id?: string;
  name: string;
  abbreviation?: string;
  score: number;
  homeAway: 'home' | 'away' | 'neutral';
  logo?: string;
  color?: string;
  stats?: EspnTeamStats;
  /** Season-leading scorer for this team, when ESPN surfaces it. */
  topScorer?: EspnTopScorer | null;
}

export type TimelineEventKind = 'goal' | 'yellow' | 'red' | 'substitution' | 'other';

export interface EspnTimelineEvent {
  id: string;
  minute: string;
  minuteValue: number;
  period?: number;
  kind: TimelineEventKind;
  teamSide?: 'home' | 'away';
  text: string;
  scoringPlay?: boolean;
}

export interface EspnCommentaryItem {
  id: string;
  minute: string;
  minuteValue: number;
  text: string;
}

export interface EspnSummary {
  eventId: string;
  sportSlug: string;
  leagueName?: string;
  venue?: string;
  city?: string;
  /** TV/streaming broadcast channel, e.g. "Peacock, USA Net". */
  broadcast?: string;
  statusState?: 'pre' | 'in' | 'post';
  clock?: string;
  period?: number;
  /** Status detail — "FT", "HT", "Full Time", etc. */
  statusDetail?: string;
  home: EspnTeamInfo;
  away: EspnTeamInfo;
  /** Goal scorers per side, with clock labels. */
  scorers: { home: EspnScorerEntry[]; away: EspnScorerEntry[] };
  /** ESPN-published odds (when available), converted to decimal. */
  odds?: EspnOdds | null;
  /** Key events (goals/cards/subs) sorted ascending by minute. */
  timeline: EspnTimelineEvent[];
  /** Last N play-by-play/commentary items, newest first. */
  commentary: EspnCommentaryItem[];
  /** Whether the boxscore looked like a soccer stat set (possessionPct/totalShots present). */
  hasSoccerStats: boolean;
  teamStatistics?: EspnStatRow[];
  lineups?: MatchLineups | null;
}

// ─── In-memory TTL cache (per browser tab) so MatchDetail ↔ tab switches don't
// re-hit ESPN for every render. Summary payloads are small and stable for ~30s.

interface CacheEntry {
  data: EspnSummary | null;
  ts: number;
}
const summaryCache = new Map<string, CacheEntry>();
const SUMMARY_TTL_MS = 30_000;

// Scoreboard resolution cache keyed by league slug — refreshed every 2 minutes.
const scoreboardCache = new Map<string, { data: unknown; ts: number }>();
const SCOREBOARD_TTL_MS = 120_000;

/** Test hook — clears the summary + scoreboard caches between cases. */
export function clearEspnSummaryCache(): void {
  summaryCache.clear();
  scoreboardCache.clear();
}

// ESPN API tail for summary reads; the host and allowlist live in api/espn.ts.
const ESPN_PATH_PREFIX = 'site/v2/sports';

// ─── HTTP helpers ───────────────────────────────────────────────────────────

// `url` is already a same-origin proxy URL (see espnProxy/espnMatches).
async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'omit',
    ...init,
  });
  if (!res.ok) throw new Error(`ESPN ${res.status} for ${url}`);
  return res.json();
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object';
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/** Convert American odds (+120 → 2.20, -150 → 1.67). Non-numeric or null → null. */
export function americanToDecimal(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === 'number' ? v : parseInt(String(v), 10);
  if (!Number.isFinite(n) || n === 0) return null;
  const dec = n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
  return Math.round(dec * 100) / 100;
}

/**
 * Best-effort club logo URL from an ESPN team object. ESPN uses two shapes:
 *   - team.logos: [{href, ...}]   (scoreboard payloads)
 *   - team.logo: "<url>"          (some summary/team endpoints)
 */
function teamLogoOf(teamRec: Record<string, unknown>): string | undefined {
  const logos = asArray(teamRec.logos) as Array<Record<string, unknown>>;
  const first = logos[0];
  if (first && typeof first.href === 'string' && first.href) return first.href;
  if (typeof teamRec.logo === 'string' && teamRec.logo) return teamRec.logo;
  return undefined;
}

function pickMoneyLine(side: Record<string, unknown> | undefined): number | null {
  if (!side) return null;
  return americanToDecimal(side.moneyLine ?? side.odds);
}

function extractOdds(comp: Record<string, unknown>): EspnOdds | null {
  const raw = asArray(comp.odds) as Array<Record<string, unknown>>;
  const real = raw.filter(Boolean);
  if (real.length === 0) return null;
  const primary =
    real.find((o) => o.homeTeamOdds || o.drawOdds || o.awayTeamOdds) ?? real[0];
  const providerRec = isRecord(primary.provider) ? (primary.provider as Record<string, unknown>) : null;

  const odds: EspnOdds = {
    provider: providerRec && typeof providerRec.name === 'string' ? providerRec.name : 'ESPN BET',
    details: typeof primary.details === 'string' ? primary.details : undefined,
    spread: typeof primary.spread === 'number' ? primary.spread : undefined,
    overUnder: typeof primary.overUnder === 'number' ? primary.overUnder : undefined,
    home: pickMoneyLine(isRecord(primary.homeTeamOdds) ? (primary.homeTeamOdds as Record<string, unknown>) : undefined),
    draw: pickMoneyLine(isRecord(primary.drawOdds) ? (primary.drawOdds as Record<string, unknown>) : undefined),
    away: pickMoneyLine(isRecord(primary.awayTeamOdds) ? (primary.awayTeamOdds as Record<string, unknown>) : undefined),
  };

  // Walk every provider to collect O/U payouts and BTTS lines, which ESPN
  // often emits under separate odds entries keyed by `details`.
  for (const o of real) {
    const det = String(o.details ?? '').toLowerCase();
    const hML = pickMoneyLine(isRecord(o.homeTeamOdds) ? (o.homeTeamOdds as Record<string, unknown>) : undefined);
    const aML = pickMoneyLine(isRecord(o.awayTeamOdds) ? (o.awayTeamOdds as Record<string, unknown>) : undefined);
    if (typeof o.overUnder === 'number' && odds.overUnder == null) odds.overUnder = o.overUnder;
    if (/over[/ ]?under|total goals|o\/u/.test(det) || typeof o.overUnder === 'number') {
      if (/over/.test(det) || odds.overOdds == null) odds.overOdds = odds.overOdds ?? hML ?? aML ?? null;
      if (/under/.test(det)) odds.underOdds = odds.underOdds ?? aML ?? hML ?? null;
      if (odds.overOdds == null && hML) odds.overOdds = hML;
      if (odds.underOdds == null && aML) odds.underOdds = aML;
    }
    if (/both teams? to score|btts|yes\s*\/\s*no/.test(det)) {
      odds.bttsYes = odds.bttsYes ?? hML ?? null;
      odds.bttsNo = odds.bttsNo ?? aML ?? null;
    }
    if (odds.home == null && hML) odds.home = hML;
    if (odds.draw == null) {
      odds.draw = pickMoneyLine(isRecord(o.drawOdds) ? (o.drawOdds as Record<string, unknown>) : undefined) ?? undefined;
    }
    if (odds.away == null && aML) odds.away = aML;
  }

  return odds;
}

function extractScorers(
  comp: Record<string, unknown>,
  homeTeamId: string | undefined,
  awayTeamId: string | undefined
): { home: EspnScorerEntry[]; away: EspnScorerEntry[] } {
  const home: EspnScorerEntry[] = [];
  const away: EspnScorerEntry[] = [];
  const details = asArray(comp.details) as Array<Record<string, unknown>>;
  for (const d of details) {
    if (d.scoringPlay !== true) continue;
    const athletes = asArray(d.athletesInvolved) as Array<Record<string, unknown>>;
    const scorer = athletes[0];
    const name = scorer
      ? String(scorer.displayName ?? scorer.shortName ?? '').trim()
      : '';
    if (!name) continue;
    const clockRec = isRecord(d.clock) ? (d.clock as Record<string, unknown>) : null;
    const clock = clockRec && typeof clockRec.displayValue === 'string' ? clockRec.displayValue : '';
    const entry: EspnScorerEntry = { name, clock };
    const teamRec = isRecord(d.team) ? (d.team as Record<string, unknown>) : null;
    const teamId = teamRec?.id != null ? String(teamRec.id) : undefined;
    if (teamId && teamId === homeTeamId) home.push(entry);
    else if (teamId && teamId === awayTeamId) away.push(entry);
    // A scorer without a matching team id cannot be attributed to either side.
    // Commentary may still show the event without guessing a team.
  }
  return { home, away };
}

function extractTopScorer(competitor: Record<string, unknown>): EspnTopScorer | null {
  const leaders = asArray(competitor.leaders) as Array<Record<string, unknown>>;
  const goalsCat = leaders.find(
    (l) => l.name === 'goals' || l.name === 'goalsLeaders'
  );
  if (!goalsCat) return null;
  const leaderList = asArray(goalsCat.leaders) as Array<Record<string, unknown>>;
  const leader = leaderList[0];
  if (!isRecord(leader)) return null;
  const athlete = isRecord(leader.athlete) ? (leader.athlete as Record<string, unknown>) : null;
  const name = athlete
    ? String(athlete.displayName ?? athlete.shortName ?? '').trim()
    : '';
  if (!name) return null;
  const displayed = String(leader.displayValue ?? '').trim();
  const displayGoals = /^\d+(?:\s+goals?)?$/i.test(displayed) ? parseInt(displayed, 10) : null;
  const rawValue = leader.value;
  const numericGoals = typeof rawValue === 'number' && Number.isFinite(rawValue)
    ? rawValue
    : typeof rawValue === 'string' && /^\d+(?:\.\d+)?$/.test(rawValue.trim())
      ? Number(rawValue)
      : null;
  const goals = displayGoals ?? numericGoals;
  // No numeric total means the provider hasn't published a season tally. An
  // absent value is not zero goals, and should never be shown as one.
  return goals != null && Number.isFinite(goals) && goals >= 0
    ? { name, goals: Math.round(goals) }
    : null;
}

// ─── Stat extraction ────────────────────────────────────────────────────────

function statNumber(team: Record<string, unknown>, name: string): number | null {
  const stats = asArray(team.statistics) as Array<Record<string, unknown>>;
  const found = stats.find((s) => s && s.name === name);
  if (!found) return null;
  const raw = found.displayValue ?? found.value;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const value = String(raw ?? '').replace('%', '').trim();
  const n = value === '' ? NaN : Number(value);
  return Number.isFinite(n) ? n : null;
}

function extractTeamStats(team: Record<string, unknown>): EspnTeamStats {
  return {
    possession: statNumber(team, 'possessionPct'),
    shots: statNumber(team, 'totalShots'),
    shotsOnTarget: statNumber(team, 'shotsOnTarget'),
    corners: statNumber(team, 'wonCorners'),
    fouls: statNumber(team, 'foulsCommitted'),
    yellowCards: statNumber(team, 'yellowCards'),
    redCards: statNumber(team, 'redCards'),
  };
}

// ─── Commentary / timeline parsing ─────────────────────────────────────────

function asCommItem(raw: unknown, idx: number): { minute: string; text: string; scoringPlay?: boolean; typeText?: string; teamSide?: 'home' | 'away' } | null {
  if (!isRecord(raw)) return null;
  const time = isRecord(raw.time) ? (raw.time as Record<string, unknown>) : null;
  const minute = time && typeof time.displayValue === 'string' ? time.displayValue : '';
  const play = isRecord(raw.play) ? (raw.play as Record<string, unknown>) : null;
  const text =
    (typeof raw.text === 'string' && raw.text) ||
    (play && typeof play.text === 'string' && play.text) ||
    '';
  if (!text) return null;
  const typeObj = isRecord(play?.type) ? (play!.type as Record<string, unknown>) : null;
  const typeText =
    (typeObj && (typeof typeObj.text === 'string' ? typeObj.text : typeof typeObj.type === 'string' ? typeObj.type : '')) ||
    '';
  const scoringPlay = raw.scoringPlay === true || (play && play.scoringPlay === true);
  // ESPN sometimes marks the team via `team.id` matching home/away team.id, but
  // that's not reliable enough across sports. We classify side by keyword only
  // when the commentary explicitly names it; otherwise leave undefined.
  return { minute, text, scoringPlay, typeText: String(typeText) };
}

export function minuteValue(minute: string): number {
  const m = String(minute || '').match(/\d+/);
  return m ? parseInt(m[0], 10) : -1;
}

export function classifyEvent(minute: string, text: string, typeText: string, scoringPlay?: boolean): TimelineEventKind {
  const hay = `${typeText} ${text}`.toLowerCase();
  if (scoringPlay || /(\bgoal\b|penalty scored|scores|own goal|strikes|headers home)/.test(hay)) return 'goal';
  if (/(red card|sent off|second yellow|straight red)/.test(hay)) return 'red';
  if (/(yellow card|booked|caution)/.test(hay)) return 'yellow';
  if (/(substitut|replaces|replaced by|comes on for|on for\b)/.test(hay)) return 'substitution';
  return 'other';
}

// ─── Top-level summary parser ──────────────────────────────────────────────

export function parseSummary(raw: unknown, eventId: string, sportSlug: string): EspnSummary | null {
  if (!isRecord(raw)) return null;
  const header = isRecord(raw.header) ? (raw.header as Record<string, unknown>) : null;
  const boxscore = isRecord(raw.boxscore) ? (raw.boxscore as Record<string, unknown>) : null;
  const competitions = asArray(header?.competitions);
  const comp = isRecord(competitions[0]) ? (competitions[0] as Record<string, unknown>) : null;
  const competitors = asArray(comp?.competitors);

  const findTeam = (ha: 'home' | 'away') => {
    const found = competitors.find(
      (c) => isRecord(c) && (c as Record<string, unknown>).homeAway === ha
    ) as Record<string, unknown> | undefined;
    return found ?? (competitors[ha === 'home' ? 0 : 1] as Record<string, unknown> | undefined);
  };
  const homeRaw = findTeam('home');
  const awayRaw = findTeam('away');
  if (!homeRaw || !awayRaw) return null;

  const homeStatistics = espnTeamStatistics(boxscore?.teams, homeRaw, 'home');
  const awayStatistics = espnTeamStatistics(boxscore?.teams, awayRaw, 'away');

  const readTeam = (t: Record<string, unknown>, ha: 'home' | 'away'): EspnTeamInfo => {
    const teamRec = isRecord(t.team) ? (t.team as Record<string, unknown>) : {};
    return {
      id: teamRec.id != null ? String(teamRec.id) : undefined,
      name: String(teamRec.displayName ?? teamRec.shortDisplayName ?? teamRec.name ?? ''),
      abbreviation: teamRec.abbreviation ? String(teamRec.abbreviation) : undefined,
      score: parseInt(String(t.score ?? '0'), 10) || 0,
      homeAway: ha,
      logo: teamLogoOf(teamRec),
      color: typeof teamRec.color === 'string' ? `#${teamRec.color}` : undefined,
      stats: extractTeamStats({ statistics: ha === 'home' ? homeStatistics : awayStatistics }),
      topScorer: extractTopScorer(t),
    };
  };

  const home = readTeam(homeRaw, 'home');
  const away = readTeam(awayRaw, 'away');

  // Soccer sanity check: presence of possessionPct or totalShots on a team's
  // stat table is what distinguishes a soccer boxscore from (say) an NBA one.
  const stats = [...homeStatistics, ...awayStatistics];
  const statNames = new Set(stats.map((s) => String(s?.name ?? '')));
  const hasSoccerStats = sportSlug.startsWith('soccer/') && (statNames.has('possessionPct') || statNames.has('totalShots'));

  // Commentary: ESPN exposes it either as `commentary` or `plays` depending on
  // the resource. We read both and de-dupe by text+minute.
  const rawItems = [
    ...asArray((raw as Record<string, unknown>).commentary),
    ...asArray((raw as Record<string, unknown>).plays),
  ];

  const seen = new Set<string>();
  const commentary: EspnCommentaryItem[] = [];
  const timeline: EspnTimelineEvent[] = [];

  rawItems.forEach((c, idx) => {
    const parsed = asCommItem(c, idx);
    if (!parsed) return;
    const key = `${parsed.minute}|${parsed.text}`;
    if (seen.has(key)) return;
    seen.add(key);

    commentary.push({
      id: `${eventId}-c-${idx}`,
      minute: parsed.minute,
      minuteValue: minuteValue(parsed.minute),
      text: parsed.text,
    });

    const kind = classifyEvent(parsed.minute, parsed.text, parsed.typeText ?? '', parsed.scoringPlay);
    if (kind !== 'other') {
      timeline.push({
        id: `${eventId}-t-${idx}`,
        minute: parsed.minute,
        minuteValue: minuteValue(parsed.minute),
        kind,
        text: parsed.text,
        scoringPlay: parsed.scoringPlay,
      });
    }
  });

  commentary.sort((a, b) => b.minuteValue - a.minuteValue);
  timeline.sort((a, b) => a.minuteValue - b.minuteValue);

  // Header/league info
  const status = isRecord(comp?.status) ? (comp!.status as Record<string, unknown>) : null;
  const statusType = isRecord(status?.type) ? (status!.type as Record<string, unknown>) : null;
  const venue = isRecord(comp?.venue) ? (comp!.venue as Record<string, unknown>) : null;
  const addr = isRecord(venue?.address) ? (venue!.address as Record<string, unknown>) : null;
  const leagues = asArray(header?.leagues);
  const league0 = isRecord(leagues[0]) ? (leagues[0] as Record<string, unknown>) : null;

  const scorers = comp ? extractScorers(comp, home.id, away.id) : { home: [], away: [] };

  return {
    eventId,
    sportSlug,
    leagueName: league0?.name ? String(league0.name) : undefined,
    venue: typeof venue?.fullName === 'string' ? venue.fullName.trim() || undefined : undefined,
    city: typeof addr?.city === 'string' ? addr.city.trim() || undefined : undefined,
    broadcast: comp ? publishedEspnBroadcast(comp) : undefined,
    statusState:
      statusType?.state === 'post' ? 'post' : statusType?.state === 'in' ? 'in' : 'pre',
    clock: status?.displayClock ? String(status.displayClock) : undefined,
    period: typeof status?.period === 'number' ? status.period : undefined,
    statusDetail:
      (statusType?.detail && String(statusType.detail)) ||
      (statusType?.shortDetail && String(statusType.shortDetail)) ||
      undefined,
    home,
    away,
    scorers,
    odds: comp ? extractOdds(comp) : null,
    timeline,
    commentary: commentary.slice(0, 30),
    hasSoccerStats,
    teamStatistics: espnStatRows(homeStatistics, awayStatistics),
    lineups: espnLineups(raw, home, away),
  };
}

// ─── Public API ────────────────────────────────────────────────────────────

/**
 * Fetch the ESPN summary for a known event id + sport path (e.g. "soccer/eng.1").
 * Resolves to `null` if the event isn't found or the payload is invalid (caller
 * decides how to fall back). Cached for SUMMARY_TTL_MS per event id.
 */
export async function fetchEspnSummary(
  { eventId, sportSlug, force }: { eventId: string | number; sportSlug: string; force?: boolean },
  init?: RequestInit
): Promise<EspnSummary | null> {
  const key = `${sportSlug}:${eventId}`;
  const cached = summaryCache.get(key);
  if (!force && cached && Date.now() - cached.ts < SUMMARY_TTL_MS) {
    return cached.data;
  }

  const url = espnApiUrl(`${ESPN_PATH_PREFIX}/${sportSlug}/summary`, { event: eventId });
  try {
    const raw = await fetchJson(url, init);
    const parsed = parseSummary(raw, String(eventId), sportSlug);
    summaryCache.set(key, { data: parsed, ts: Date.now() });
    return parsed;
  } catch (err) {
    // Negative-cache a miss for 60s so we don't thrash on bad event ids.
    summaryCache.set(key, { data: null, ts: Date.now() - SUMMARY_TTL_MS + 60_000 });
    return null;
  }
}

// ─── Event-id resolver (fuzzy match our LiveMatch against ESPN scoreboard) ─

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/\bfc\b/g, '')
    .replace(/\bafc\b/g, '')
    .replace(/\bunited\b/g, 'utd')
    .replace(/\btottenham\b/g, 'spurs')
    .replace(/\bhotspur\b/g, '')
    .trim();
}

function teamSimilarity(a: string, b: string): number {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.8;
  return 0;
}

interface EspnScoreboardEvent {
  id: string;
  date?: string;
  name?: string;
  competitions?: Array<{ competitors?: Array<{ homeAway?: string; team?: { displayName?: string; shortDisplayName?: string; name?: string }; score?: string }>; status?: { type?: { state?: string } } }>;
}

/**
 * Best-effort lookup of ESPN event id + sport slug for a match. We fetch the
 * ESPN scoreboard for the configured league slugs and pick the event whose
 * home/away team names match best and whose kickoff is within 36h of the
 * supplied kickoffAt. Returns `null` when no good match exists.
 *
 * This lets us attach ESPN commentary/boxscore data even when the upstream
 * provider (football-highlights-api) doesn't hand us ESPN event ids directly.
 */
export async function resolveEspnEvent(opts: {
  homeTeam: string;
  awayTeam: string;
  kickoffAt?: string;
  /** Map of our sport/league labels to ESPN sport-path slugs to try. */
  candidateSlugs?: string[];
  /** Explicit user refresh should check the latest scoreboard, not a cached miss. */
  force?: boolean;
}): Promise<{ eventId: string; sportSlug: string } | null> {
  const { homeTeam, awayTeam, kickoffAt } = opts;
  const candidateSlugs = opts.candidateSlugs ?? [
    'soccer/eng.1',
    'soccer/esp.1',
    'soccer/ger.1',
    'soccer/ita.1',
    'soccer/fra.1',
    'soccer/uefa.champions',
    'basketball/nba',
  ];

  const kickoffMs = kickoffAt ? new Date(kickoffAt).getTime() : Date.now();

  let best: { eventId: string; sportSlug: string; score: number } | null = null;

  for (const slug of candidateSlugs) {
    try {
      let sb = scoreboardCache.get(slug);
      if (opts.force || !sb || Date.now() - sb.ts > SCOREBOARD_TTL_MS) {
        const raw = await fetchJson(`/api/matches/scoreboard?league=${encodeURIComponent(slug)}`);
        sb = { data: raw, ts: Date.now() };
        scoreboardCache.set(slug, sb);
      }
      const events = asArray((sb.data as Record<string, unknown>).events) as EspnScoreboardEvent[];
      for (const ev of events) {
        const comp = ev.competitions?.[0];
        const comps = comp?.competitors ?? [];
        const home = comps.find((c) => c.homeAway === 'home');
        const away = comps.find((c) => c.homeAway === 'away');
        if (!home?.team || !away?.team) continue;
        const hName = home.team.displayName ?? home.team.shortDisplayName ?? home.team.name ?? '';
        const aName = away.team.displayName ?? away.team.shortDisplayName ?? away.team.name ?? '';
        const hSim = Math.max(
          teamSimilarity(homeTeam, hName),
          teamSimilarity(homeTeam, aName)
        );
        const aSim = Math.max(
          teamSimilarity(awayTeam, aName),
          teamSimilarity(awayTeam, hName)
        );
        let nameScore = hSim + aSim;
        if (nameScore < 1.5) continue; // need both sides to match reasonably
        // Date proximity — within 36h is a perfect match; decays from there.
        const dateMs = ev.date ? new Date(ev.date).getTime() : kickoffMs;
        const hours = Math.abs(dateMs - kickoffMs) / 3_600_000;
        const dateScore = hours < 36 ? 1 : Math.max(0, 1 - (hours - 36) / 48);
        const total = nameScore + dateScore;
        if (!best || total > best.score) {
          best = { eventId: String(ev.id), sportSlug: slug, score: total };
        }
      }
    } catch {
      // Single-league failure is fine — try the next.
    }
  }

  return best ? { eventId: best.eventId, sportSlug: best.sportSlug } : null;
}
