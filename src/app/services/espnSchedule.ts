// ESPN public team-schedule client — powers Last-5 form and head-to-head.
//
// Hits the keyless, same-origin proxied endpoint:
//   https://site.api.espn.com/apis/site/v2/sports/{sport}/{league}/teams/{teamId}/schedule
// with a fallback to the league-agnostic host that ESPN moved soccer
// fixtures to (`site.web.api.espn.com/.../soccer/all/teams/{id}/schedule`).
//
// The Match Centre derives from this, quota-free:
//   - per-team recent form (last 5 finished games, W/D/L + goals),
//   - mutual head-to-head history (completed games where the two sides met).
//
// Schedules only change when games finish, so responses are cached for
// 10 minutes per browser tab.

import { normalizeTeamName } from './espnTeams';
import { espnApiUrl } from './espnProxy';

export interface ScheduleGame {
  id: string;
  /** ISO kickoff/result date, when supplied. */
  date?: string;
  name?: string;
  completed: boolean;
  homeTeam: string;
  awayTeam: string;
  homeScore: number | null;
  awayScore: number | null;
  /** "FT", "HT", or the scheduled date label. */
  statusDetail?: string;
}

/** A finished game from one team's perspective. */
export interface TeamFormGame extends ScheduleGame {
  result: 'W' | 'D' | 'L';
  goalsFor: number;
  goalsAgainst: number;
  opponent: string;
  homeAway: 'H' | 'A' | 'N';
}

export interface HeadToHeadResult {
  /** Mutual completed games, most recent first (max 10). */
  games: ScheduleGame[];
  homeWins: number;
  draws: number;
  awayWins: number;
}

interface CacheEntry {
  data: ScheduleGame[];
  ts: number;
}
const scheduleCache = new Map<string, CacheEntry>();
const SCHEDULE_TTL_MS = 10 * 60_000;

/** Test hook — clears the schedule cache between cases. */
export function clearEspnScheduleCache(): void {
  scheduleCache.clear();
}

// ESPN API tails; hosts and the allowlist live in api/espn.ts.
const ESPN_PATH_PREFIX = 'site/v2/sports';

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object';
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function text(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/**
 * A competitor's score, whatever shape this league returns it in.
 *
 * ESPN sends three: a plain number, a numeric string, and — for soccer, as of
 * the schedule endpoint this module reads — an object carrying the value:
 *
 *   { "$ref": "...", "value": 2.0, "displayValue": "2", "winner": true }
 *
 * The object form used to fall through to `null`, which made `selectForm` skip
 * every game as unplayed and left Last-5 form permanently empty for every
 * soccer team, in the Match Centre as well as the prediction cards.
 */
function scoreOf(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : null;
  }
  if (v && typeof v === 'object') {
    const obj = v as Record<string, unknown>;
    const direct = scoreOf(obj.value);
    if (direct !== null) return direct;
    return scoreOf(obj.displayValue);
  }
  return null;
}

interface ParsedCompetitor {
  side: 'home' | 'away';
  id?: string;
  name: string;
  score: number | null;
}

function parseScheduleEvent(ev: unknown): ScheduleGame | null {
  if (!isRecord(ev)) return null;
  const competitions = asArray(ev.competitions);
  const comp = isRecord(competitions[0]) ? (competitions[0] as Record<string, unknown>) : null;
  const competitors = asArray(comp?.competitors);
  if (competitors.length < 2) return null;

  const parsed: ParsedCompetitor[] = [];
  for (const c of competitors) {
    if (!isRecord(c)) continue;
    const teamRec = isRecord(c.team) ? (c.team as Record<string, unknown>) : {};
    const name = text(teamRec.displayName || teamRec.shortDisplayName || teamRec.name);
    if (!name) continue;
    parsed.push({
      side: c.homeAway === 'away' ? 'away' : 'home',
      id: teamRec.id != null ? String(teamRec.id) : undefined,
      name,
      score: scoreOf(c.score),
    });
  }
  const home = parsed.find((p) => p.side === 'home') ?? parsed[0];
  const away = parsed.find((p) => p.side === 'away') ?? parsed[1];
  if (!home || !away || home === away) return null;

  const status = isRecord(comp?.status) ? (comp!.status as Record<string, unknown>) : null;
  const statusType = isRecord(status?.type) ? (status!.type as Record<string, unknown>) : null;
  const state = text(statusType?.state);
  const completed =
    state === 'post' || statusType?.completed === true || status?.completed === true;

  return {
    id: ev.id != null ? String(ev.id) : `${home.name}-${away.name}-${text(ev.date)}`,
    date: typeof ev.date === 'string' ? ev.date : undefined,
    name: typeof ev.name === 'string' ? ev.name : undefined,
    completed,
    homeTeam: home.name,
    awayTeam: away.name,
    homeScore: home.score,
    awayScore: away.score,
    statusDetail:
      text(statusType?.shortDetail) || text(statusType?.detail) || undefined,
  };
}

// `url` is already a same-origin proxy URL (see espnProxy).
async function fetchSchedule(url: string): Promise<ScheduleGame[]> {
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'omit',
  });
  if (!res.ok) throw new Error(`ESPN ${res.status} for ${url}`);
  const raw: unknown = await res.json();
  if (!isRecord(raw)) throw new Error(`ESPN bad schedule payload for ${url}`);
  return asArray(raw.events)
    .map(parseScheduleEvent)
    .filter((g): g is ScheduleGame => g !== null);
}

export interface TeamScheduleRef {
  sportPath: string;
  slug: string;
  teamId: string | number;
}

/**
 * Fetch a team's season schedule (completed + upcoming games). Tries the
 * league-scoped site-API path first, then the league-agnostic web host.
 * Resolves to `[]` when both fail — callers render an honest empty state.
 */
export async function fetchTeamSchedule(ref: TeamScheduleRef): Promise<ScheduleGame[]> {
  const key = `${ref.sportPath}/${ref.slug}/teams/${ref.teamId}`;
  const cached = scheduleCache.get(key);
  if (cached && Date.now() - cached.ts < SCHEDULE_TTL_MS) return cached.data;

  const urls = [
    espnApiUrl(`${ESPN_PATH_PREFIX}/${ref.sportPath}/${ref.slug}/teams/${ref.teamId}/schedule`),
    // League-agnostic mirror (ESPN moved some soccer schedule traffic here).
    espnApiUrl(
      `${ESPN_PATH_PREFIX}/${ref.sportPath}/all/teams/${ref.teamId}/schedule`,
      {},
      'web',
    ),
  ];
  let lastError: unknown = null;
  for (const url of urls) {
    try {
      const games = await fetchSchedule(url);
      scheduleCache.set(key, { data: games, ts: Date.now() });
      return games;
    } catch (err) {
      lastError = err;
    }
  }
  console.warn('ESPN team schedule unavailable:', key, lastError);
  return [];
}

/** Does this schedule row involve the given team? Fuzzy name match. */
function involvesTeam(game: ScheduleGame, teamName?: string): boolean {
  if (!teamName) return false;
  const want = normalizeTeamName(teamName);
  if (!want) return false;
  return (
    normalizeTeamName(game.homeTeam) === want ||
    normalizeTeamName(game.awayTeam) === want ||
    normalizeTeamName(game.homeTeam).includes(want) ||
    normalizeTeamName(game.awayTeam).includes(want)
  );
}

/**
 * Last `n` finished games for a team, most recent first. `games` should be
 * that team's schedule; rows not involving `teamName` are skipped for safety.
 */
export function selectForm(
  games: ScheduleGame[],
  teamName: string,
  n = 5,
): TeamFormGame[] {
  const want = normalizeTeamName(teamName);
  const out: TeamFormGame[] = [];
  const sorted = [...games].sort((a, b) =>
    String(b.date ?? '').localeCompare(String(a.date ?? '')),
  );
  for (const g of sorted) {
    if (out.length >= n) break;
    if (!g.completed || g.homeScore == null || g.awayScore == null) continue;
    const isHome =
      normalizeTeamName(g.homeTeam) === want ||
      (want !== '' && normalizeTeamName(g.homeTeam).includes(want));
    const isAway =
      normalizeTeamName(g.awayTeam) === want ||
      (want !== '' && normalizeTeamName(g.awayTeam).includes(want));
    if (!isHome && !isAway) continue;
    // Genuinely ambiguous rows (both sides fuzzy-match) are skipped rather
    // than guessed.
    if (isHome && isAway) continue;
    const gf = isHome ? g.homeScore : g.awayScore;
    const ga = isHome ? g.awayScore : g.homeScore;
    out.push({
      ...g,
      result: gf > ga ? 'W' : gf < ga ? 'L' : 'D',
      goalsFor: gf,
      goalsAgainst: ga,
      opponent: isHome ? g.awayTeam : g.homeTeam,
      homeAway: isHome ? 'H' : 'A',
    });
  }
  return out;
}

export interface HeadToHeadRef {
  sportPath: string;
  slug: string;
  homeTeamId?: string | number;
  awayTeamId?: string | number;
  homeName: string;
  awayName: string;
}

/**
 * Mutual completed games between two teams (most recent first, max 10) plus
 * the win/draw tally from the home side's perspective. Pure: operates on
 * already-fetched schedules so callers share one fetch with `selectForm`.
 */
export function deriveHeadToHead(
  homeSched: ScheduleGame[],
  awaySched: ScheduleGame[],
  homeName: string,
  awayName: string,
): HeadToHeadResult {
  const empty: HeadToHeadResult = { games: [], homeWins: 0, draws: 0, awayWins: 0 };
  // Mutual games appear in both schedules; union by id, keep completed only.
  const byId = new Map<string, ScheduleGame>();
  for (const g of [...homeSched, ...awaySched]) {
    if (g.completed && g.homeScore != null && g.awayScore != null) byId.set(g.id, g);
  }
  const mutual = [...byId.values()].filter(
    (g) => involvesTeam(g, homeName) && involvesTeam(g, awayName),
  );
  mutual.sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  const games = mutual.slice(0, 10);

  const wantHome = normalizeTeamName(homeName);
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  for (const g of games) {
    const homeGoals = g.homeScore as number;
    const awayGoals = g.awayScore as number;
    if (homeGoals === awayGoals) {
      draws += 1;
      continue;
    }
    const homeSideIsHomeTeam =
      normalizeTeamName(g.homeTeam) === wantHome ||
      (wantHome !== '' && normalizeTeamName(g.homeTeam).includes(wantHome));
    const homeSideWon = homeGoals > awayGoals;
    if (homeSideWon === homeSideIsHomeTeam) homeWins += 1;
    else awayWins += 1;
  }
  return { games, homeWins, draws, awayWins };
}

/**
 * Fetch both team schedules and derive the head-to-head record. Convenience
 * wrapper around `fetchTeamSchedule` + `deriveHeadToHead`.
 */
export async function fetchHeadToHead(ref: HeadToHeadRef): Promise<HeadToHeadResult> {
  const empty: HeadToHeadResult = { games: [], homeWins: 0, draws: 0, awayWins: 0 };
  if (ref.homeTeamId == null && ref.awayTeamId == null) return empty;

  const [homeSched, awaySched] = await Promise.all([
    ref.homeTeamId != null
      ? fetchTeamSchedule({ sportPath: ref.sportPath, slug: ref.slug, teamId: ref.homeTeamId })
      : Promise.resolve([] as ScheduleGame[]),
    ref.awayTeamId != null
      ? fetchTeamSchedule({ sportPath: ref.sportPath, slug: ref.slug, teamId: ref.awayTeamId })
      : Promise.resolve([] as ScheduleGame[]),
  ]);
  return deriveHeadToHead(homeSched, awaySched, ref.homeName, ref.awayName);
}
