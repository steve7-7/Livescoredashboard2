// ESPN form, head-to-head and recent-record data for the prediction tip cards.
//
// The ported tip cards shipped with three placeholders where this data belongs:
// a literal "3-win streak" badge on every card, a hardcoded 3/2/1 head-to-head
// tally, and `Math.random()` values labelled "Expected Goals (xG)". All three
// sit on a page that publishes predictions, so they are replaced with what ESPN
// actually knows rather than reworded.
//
// Source: the keyless team-schedule endpoint already in `espnSchedule`
// (last-N results per team, and the mutual games between two teams). It cannot
// supply possession, shots or corners — those live on a per-match summary
// endpoint, one request per fixture — so the cards stop claiming to know them
// instead of inventing numbers.
//
// Every request is per team and cached for 10 minutes by `espnSchedule`, and
// teams are de-duplicated across the whole board: twenty tips across six
// fixtures cost at most twelve schedule fetches, not forty.

import type { FormResult, FormStats, HeadToHeadRecord } from '@/types/goaledge';
import { guessLeagueRef, type EspnLeagueRef } from './espnLeagueMeta';
import {
  deriveHeadToHead,
  fetchTeamSchedule,
  selectForm,
  type ScheduleGame,
  type TeamFormGame,
} from './espnSchedule';
import { buildTeamIndex, fetchLeagueTeams, lookupTeam } from './espnTeams';

export type { FormStats, HeadToHeadRecord };

/** Everything ESPN contributes to one tip beyond its crests. */
export interface TipFormPatch {
  homeForm: FormResult[];
  awayForm: FormResult[];
  homeFormStats: FormStats | null;
  awayFormStats: FormStats | null;
  headToHead: string | null;
  headToHeadRecord: HeadToHeadRecord | null;
}

export interface FormPredictable {
  homeTeam: string;
  awayTeam: string;
  league: string;
}

/** How many finished games the form run reads (the pills and stats share it). */
export const FORM_DEPTH = 5;

/**
 * Summarise a form run. `games` is most-recent-first, as `selectForm` returns
 * it; the totals are direction-agnostic so the order only matters to callers
 * reversing the run for display.
 */
export function summarizeForm(games: TeamFormGame[]): FormStats | null {
  if (games.length === 0) return null;
  const stats: FormStats = {
    played: games.length,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    cleanSheets: 0,
  };
  for (const game of games) {
    if (game.result === 'W') stats.won += 1;
    else if (game.result === 'D') stats.drawn += 1;
    else stats.lost += 1;
    stats.goalsFor += game.goalsFor;
    stats.goalsAgainst += game.goalsAgainst;
    if (game.goalsAgainst === 0) stats.cleanSheets += 1;
  }
  return stats;
}

/**
 * The current run at one end of a form string: how many consecutive results of
 * the same kind the team has just recorded.
 *
 * `form` is oldest-first, so the streak is read from the end. Returns null for
 * an empty run, which is what a team with no completed games has — the caller
 * hides the badge rather than printing a default.
 */
export function currentStreak(form: FormResult[]): { result: FormResult; length: number } | null {
  if (form.length === 0) return null;
  const result = form[form.length - 1];
  let length = 0;
  for (let i = form.length - 1; i >= 0 && form[i] === result; i -= 1) length += 1;
  return { result, length };
}

/**
 * The run as a card label, e.g. "3-win streak" or "2 draws".
 *
 * Returns null when there is no run to describe, so the badge disappears
 * instead of rendering a hardcoded fallback.
 */
export function streakLabel(form: FormResult[] | undefined): string | null {
  const streak = currentStreak(form ?? []);
  if (!streak) return null;
  if (streak.length < 2) return null;
  if (streak.result === 'W') return `${streak.length}-win streak`;
  if (streak.result === 'L') return `${streak.length}-loss run`;
  return `${streak.length} draw${streak.length === 1 ? '' : 's'}`;
}

/** One-line head-to-head summary, or null when the sides have not met. */
export function headToHeadSummary(
  record: HeadToHeadRecord | null,
  homeName: string,
  awayName: string,
): string | null {
  if (!record || record.games === 0) return null;
  const { games, homeWins, draws, awayWins } = record;
  const noun = games === 1 ? 'meeting' : 'meetings';
  return `Last ${games} ${noun}: ${homeName} ${homeWins} win${homeWins === 1 ? '' : 's'}, ${draws} drawn, ${awayName} ${awayWins}.`;
}

/**
 * Build the patch for one tip from two already-fetched schedules. Pure, so the
 * mapping is testable without the network.
 */
export function buildTipFormPatch(
  homeSchedule: ScheduleGame[],
  awaySchedule: ScheduleGame[],
  homeName: string,
  awayName: string,
): TipFormPatch {
  const homeGames = selectForm(homeSchedule, homeName, FORM_DEPTH);
  const awayGames = selectForm(awaySchedule, awayName, FORM_DEPTH);

  // `selectForm` is most-recent-first; `Tip.homeForm` is documented oldest
  // first, and the pills read left-to-right as oldest → newest.
  const homeForm = homeGames.map((g) => g.result).reverse();
  const awayForm = awayGames.map((g) => g.result).reverse();

  const h2h = deriveHeadToHead(homeSchedule, awaySchedule, homeName, awayName);
  const record: HeadToHeadRecord | null = h2h.games.length
    ? { games: h2h.games.length, homeWins: h2h.homeWins, draws: h2h.draws, awayWins: h2h.awayWins }
    : null;

  return {
    homeForm,
    awayForm,
    homeFormStats: summarizeForm(homeGames),
    awayFormStats: summarizeForm(awayGames),
    headToHead: headToHeadSummary(record, homeName, awayName),
    headToHeadRecord: record,
  };
}

/** A resolved ESPN team: its league, its id, and the name the board used. */
interface ResolvedTeam {
  ref: EspnLeagueRef;
  id: string;
  name: string;
  leagueKey: string;
}

/** Team ids keyed by `leagueKey|teamName`, resolved once per call. */
async function resolveTeamIds(preds: FormPredictable[]): Promise<Map<string, ResolvedTeam>> {
  const refsByLeague = new Map<string, EspnLeagueRef>();
  const namesByLeague = new Map<string, Set<string>>();

  for (const pred of preds) {
    const ref = guessLeagueRef(pred.league);
    if (!ref) continue;
    const leagueKey = `${ref.sportPath}/${ref.slug}`;
    refsByLeague.set(leagueKey, ref);
    const names = namesByLeague.get(leagueKey) ?? new Set<string>();
    names.add(pred.homeTeam);
    names.add(pred.awayTeam);
    namesByLeague.set(leagueKey, names);
  }

  const out = new Map<string, ResolvedTeam>();
  await Promise.all(
    [...refsByLeague.entries()].map(async ([leagueKey, ref]) => {
      let teams;
      try {
        teams = await fetchLeagueTeams(ref.sportPath, ref.slug);
      } catch {
        return;
      }
      const index = buildTeamIndex(teams);
      for (const name of namesByLeague.get(leagueKey) ?? []) {
        const hit = lookupTeam(index, name);
        if (hit) out.set(`${leagueKey}|${name}`, { ref, id: hit.id, name, leagueKey });
      }
    }),
  );
  return out;
}

/** Runs `task` over `items` with at most `limit` in flight. */
async function mapLimit<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next;
      next += 1;
      if (i >= items.length) return;
      out[i] = await task(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

const EMPTY_PATCH: TipFormPatch = {
  homeForm: [],
  awayForm: [],
  homeFormStats: null,
  awayFormStats: null,
  headToHead: null,
  headToHeadRecord: null,
};

/**
 * ESPN patches for a batch of tips, index-aligned with the input.
 *
 * Tips whose league or teams ESPN cannot resolve get an empty patch, which the
 * cards render as "no form yet" — never as a made-up run. Nothing here throws:
 * a board that cannot reach ESPN still shows its tips.
 */
export async function attachTipForm(preds: FormPredictable[]): Promise<TipFormPatch[]> {
  if (preds.length === 0) return [];

  let teams: Map<string, ResolvedTeam>;
  try {
    teams = await resolveTeamIds(preds);
  } catch {
    return preds.map(() => EMPTY_PATCH);
  }
  if (teams.size === 0) return preds.map(() => EMPTY_PATCH);

  // One fetch per distinct team, shared by every tip that mentions it.
  const uniqueTeams = new Map<string, ResolvedTeam>();
  for (const team of teams.values()) uniqueTeams.set(`${team.leagueKey}|${team.name}`, team);

  const fetchKeys = [...uniqueTeams.keys()];
  const schedules = await mapLimit(fetchKeys, 4, async (key) => {
    const team = uniqueTeams.get(key)!;
    try {
      return await fetchTeamSchedule({
        sportPath: team.ref.sportPath,
        slug: team.ref.slug,
        teamId: team.id,
      });
    } catch {
      return [] as ScheduleGame[];
    }
  });
  const scheduleByKey = new Map(fetchKeys.map((key, i) => [key, schedules[i]]));

  return preds.map((pred) => {
    const ref = guessLeagueRef(pred.league);
    if (!ref) return EMPTY_PATCH;
    const leagueKey = `${ref.sportPath}/${ref.slug}`;
    const home = teams.get(`${leagueKey}|${pred.homeTeam}`);
    const away = teams.get(`${leagueKey}|${pred.awayTeam}`);
    if (!home || !away) return EMPTY_PATCH;

    const homeSchedule = scheduleByKey.get(`${leagueKey}|${pred.homeTeam}`) ?? [];
    const awaySchedule = scheduleByKey.get(`${leagueKey}|${pred.awayTeam}`) ?? [];
    if (homeSchedule.length === 0 && awaySchedule.length === 0) return EMPTY_PATCH;

    return buildTipFormPatch(homeSchedule, awaySchedule, pred.homeTeam, pred.awayTeam);
  });
}
