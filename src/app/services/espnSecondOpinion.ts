// ESPN second opinion for prediction cards: resolve a provider fixture (team
// names + league + kickoff) to its ESPN event, read the Matchup Predictor
// (falling back to win probabilities), and compare ESPN's favourite with the
// published pick.
//
// Never throws — anything unresolvable is null, and the card simply shows no
// second opinion. Resolution is deliberately conservative: an absent opinion
// is recoverable, one attached to the wrong fixture is not.

import {
  corePredictorPath,
  coreProbabilitiesPath,
  dayStamp,
  parsePredictor,
  parseWinProbabilities,
  type CoreEventRef,
  type WinProbabilities,
} from '../../../shared/espnOdds';
import { fetchCoreBetting } from './espnOdds';
import { espnApiUrl } from './espnProxy';
import { guessLeagueRef } from './espnLeagueMeta';
import { teamFuzzyMatch } from './teamMatch';

export type OpinionOutcome = 'home' | 'draw' | 'away';

export interface EspnSecondOpinion {
  home: number | null;
  draw: number | null;
  away: number | null;
  /** Argmax over the available sides; null when tied or empty. */
  favorite: OpinionOutcome | null;
  /** Which ESPN read answered — the card labels the source honestly. */
  source: 'predictor' | 'probabilities';
  eventId: string;
}

export interface SecondOpinionQuery {
  homeTeam: string;
  awayTeam: string;
  league: string;
  /** Kickoff instant, ISO. */
  date: string;
}

/** Must stay identical to `SPORTS` in `api/espn.ts`. */
const PROXY_SPORTS = /^(?:soccer|basketball|football|baseball|hockey|tennis|golf|mma|racing)$/;

/** ESPN buckets scoreboard days in US Eastern; a UTC stamp can sit one day off. */
const DAY_OFFSETS = [0, -1, 1];

const BOARD_TTL_MS = 5 * 60_000;
const FETCH_TIMEOUT_MS = 8_000;

interface BoardEvent {
  eventId: string;
  competitionId: string;
  homeNames: string[];
  awayNames: string[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function norm(name: string): string {
  return (name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function boardCacheKey(sport: string, league: string, stamp: string): string {
  return `${sport}/${league}@${stamp}`;
}

const boardCache = new Map<string, { ts: number; events: BoardEvent[] }>();
const boardInflight = new Map<string, Promise<BoardEvent[]>>();
const opinionInflight = new Map<string, Promise<EspnSecondOpinion | null>>();

/** Test hook — the hook tests need a clean slate between cases. */
export function clearSecondOpinionCaches(): void {
  boardCache.clear();
  boardInflight.clear();
  opinionInflight.clear();
}

function teamNames(competitor: Record<string, unknown>): string[] {
  const team = isRecord(competitor.team) ? competitor.team : competitor;
  return [team.displayName, team.shortDisplayName, team.name, team.abbreviation]
    .filter((n): n is string => typeof n === 'string' && n.length > 0);
}

/** Raw site scoreboard → the only fields fixture resolution needs. */
function boardEvents(payload: unknown): BoardEvent[] {
  if (!isRecord(payload)) return [];
  const events = Array.isArray(payload.events) ? payload.events : [];
  const out: BoardEvent[] = [];
  for (const ev of events) {
    if (!isRecord(ev)) continue;
    const eventId = String(ev.id ?? '');
    const comp = (Array.isArray(ev.competitions) ? ev.competitions : []).find(isRecord);
    const competitionId = comp ? String(comp.id ?? '') : '';
    if (!eventId || !competitionId || !comp) continue;
    const competitors = (Array.isArray(comp.competitors) ? comp.competitors : []).filter(isRecord);
    const home = competitors.find((c) => c.homeAway === 'home');
    const away = competitors.find((c) => c.homeAway === 'away');
    if (!home || !away) continue;
    out.push({ eventId, competitionId, homeNames: teamNames(home), awayNames: teamNames(away) });
  }
  return out;
}

async function fetchBoard(sport: string, league: string, stamp: string): Promise<BoardEvent[]> {
  const key = boardCacheKey(sport, league, stamp);
  const hit = boardCache.get(key);
  if (hit && Date.now() - hit.ts < BOARD_TTL_MS) return hit.events;
  const pending = boardInflight.get(key);
  if (pending) return pending;

  const run = (async (): Promise<BoardEvent[]> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const url = espnApiUrl(`site/v2/sports/${sport}/${league}/scoreboard`, { dates: stamp }, 'site');
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        signal: controller.signal,
      });
      if (!res.ok) return [];
      return boardEvents(await res.json());
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
      boardInflight.delete(key);
    }
  })();
  boardInflight.set(key, run);
  const events = await run;
  boardCache.set(key, { ts: Date.now(), events });
  return events;
}

/**
 * Exact join first (both sides, normalized), then one conservative fuzzy
 * pass. Duplicate rows for the same pairing (postponed + rescheduled legs
 * share a board) resolve to nothing — see `fuzzyFindOdds` for why.
 */
function findFixture(events: BoardEvent[], homeTeam: string, awayTeam: string): BoardEvent | null {
  const home = norm(homeTeam);
  const away = norm(awayTeam);
  if (!home || !away) return null;
  const exact = events.filter(
    (e) =>
      e.homeNames.some((n) => norm(n) === home) && e.awayNames.some((n) => norm(n) === away),
  );
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const fuzzy = events.filter(
    (e) =>
      e.homeNames.some((n) => teamFuzzyMatch(n, homeTeam)) &&
      e.awayNames.some((n) => teamFuzzyMatch(n, awayTeam)),
  );
  return fuzzy.length === 1 ? fuzzy[0] : null;
}

async function resolveEvent(
  sport: string,
  league: string,
  kickoffMs: number,
  homeTeam: string,
  awayTeam: string,
): Promise<BoardEvent | null> {
  for (const offset of DAY_OFFSETS) {
    const stamp = dayStamp(offset, kickoffMs);
    const found = findFixture(await fetchBoard(sport, league, stamp), homeTeam, awayTeam);
    if (found) return found;
  }
  return null;
}

export function favoriteOf(probs: WinProbabilities): OpinionOutcome | null {
  const sides: { outcome: OpinionOutcome; value: number | null }[] = [
    { outcome: 'home', value: probs.home },
    { outcome: 'draw', value: probs.draw },
    { outcome: 'away', value: probs.away },
  ];
  const usable = sides.filter((s): s is { outcome: OpinionOutcome; value: number } => s.value != null);
  if (usable.length === 0) return null;
  const best = Math.max(...usable.map((s) => s.value));
  const winners = usable.filter((s) => s.value === best);
  return winners.length === 1 ? winners[0].outcome : null;
}

async function fetchEventOpinion(
  sport: string,
  league: string,
  event: BoardEvent,
): Promise<EspnSecondOpinion | null> {
  const key = `${sport}/${league}:${event.eventId}:${event.competitionId}`;
  const pending = opinionInflight.get(key);
  if (pending) return pending;

  const run = (async (): Promise<EspnSecondOpinion | null> => {
    const ref: CoreEventRef = {
      sport,
      league,
      eventId: event.eventId,
      competitionId: event.competitionId,
    };
    // Non-numeric ids (or an unexpected sport segment) fail path validation
    // and skip straight to null — never to a malformed proxy call.
    const predictorPath = corePredictorPath(ref);
    if (predictorPath) {
      const parsed = parsePredictor(await fetchCoreBetting(predictorPath));
      if (parsed) {
        return { ...parsed, favorite: favoriteOf(parsed), source: 'predictor', eventId: event.eventId };
      }
    }
    const probsPath = coreProbabilitiesPath(ref);
    if (probsPath) {
      const parsed = parseWinProbabilities(await fetchCoreBetting(probsPath));
      if (parsed) {
        return { ...parsed, favorite: favoriteOf(parsed), source: 'probabilities', eventId: event.eventId };
      }
    }
    return null;
  })().finally(() => {
    opinionInflight.delete(key);
  });
  opinionInflight.set(key, run);
  return run;
}

/**
 * ESPN's read for an event the caller already identified.
 *
 * The odds board knows every id it needs — the aggregator row carries the
 * event and competition ids — so there is nothing to resolve and no scoreboard
 * to scan: read the predictor, fall back to win probabilities, done. Same
 * cache and in-flight de-duplication as the resolver path, so a card that
 * re-renders never re-asks.
 *
 * Returns null for an unusable ref (bad sport segment, non-numeric ids) and
 * for a fixture ESPN publishes nothing for. Never throws.
 */
export async function fetchOpinionForEvent(ref: {
  sport: string;
  league: string;
  eventId: string;
  competitionId: string;
}): Promise<EspnSecondOpinion | null> {
  const coreRef: CoreEventRef = {
    sport: ref.sport,
    league: ref.league,
    eventId: ref.eventId,
    competitionId: ref.competitionId,
  };
  const predictorPath = corePredictorPath(coreRef);
  if (!predictorPath) return null;
  const eventId = String(ref.eventId);

  const key = `${ref.sport}/${ref.league}:${ref.eventId}:${ref.competitionId}`;
  const pending = opinionInflight.get(key);
  if (pending) return pending;

  const run = (async (): Promise<EspnSecondOpinion | null> => {
    const parsed = parsePredictor(await fetchCoreBetting(predictorPath));
    if (parsed) {
      return { ...parsed, favorite: favoriteOf(parsed), source: 'predictor', eventId };
    }
    const probsPath = coreProbabilitiesPath(coreRef);
    if (!probsPath) return null;
    const probs = parseWinProbabilities(await fetchCoreBetting(probsPath));
    if (probs) {
      return { ...probs, favorite: favoriteOf(probs), source: 'probabilities', eventId };
    }
    return null;
  })().finally(() => {
    opinionInflight.delete(key);
  });
  opinionInflight.set(key, run);
  return run;
}

/**
 * The ESPN event behind a fixture, or null when it cannot be named.
 *
 * This is the lookup half of `fetchEspnSecondOpinion` without the read that
 * follows it: callers that need *prices* for the fixture (the per-book odds
 * comparison) want the ids, not a win probability. Same league mapping, same
 * scoreboard cache, same three-day window, so a card that asks for both does
 * not hit the scoreboard twice.
 *
 * Never throws — an unknown league, an unparseable date or an ambiguous
 * pairing all resolve to null, and the caller shows what it knows instead of
 * comparing against the wrong match.
 */
export async function resolveEventRef(query: SecondOpinionQuery): Promise<CoreEventRef | null> {
  try {
    const leagueRef = guessLeagueRef(query.league);
    if (!leagueRef || !PROXY_SPORTS.test(leagueRef.sportPath)) return null;
    const kickoffMs = new Date(query.date).getTime();
    if (!Number.isFinite(kickoffMs)) return null;
    const event = await resolveEvent(leagueRef.sportPath, leagueRef.slug, kickoffMs, query.homeTeam, query.awayTeam);
    if (!event) return null;
    return {
      sport: leagueRef.sportPath,
      league: leagueRef.slug,
      eventId: event.eventId,
      competitionId: event.competitionId,
    };
  } catch {
    return null;
  }
}

/**
 * ESPN's read on one provider fixture, or null when the league is unknown to
 * ESPN, the fixture isn't on the neighbouring boards, or ESPN publishes no
 * predictor/probabilities for it. Never throws.
 */
export async function fetchEspnSecondOpinion(query: SecondOpinionQuery): Promise<EspnSecondOpinion | null> {
  try {
    const ref = guessLeagueRef(query.league);
    if (!ref || !PROXY_SPORTS.test(ref.sportPath)) return null;
    const kickoffMs = new Date(query.date).getTime();
    if (!Number.isFinite(kickoffMs)) return null;
    const event = await resolveEvent(ref.sportPath, ref.slug, kickoffMs, query.homeTeam, query.awayTeam);
    if (!event) return null;
    return await fetchEventOpinion(ref.sportPath, ref.slug, event);
  } catch {
    return null;
  }
}

/**
 * Which 1X2 outcome the published pick backs, or null when the market covers
 * two outcomes (`1X`, over/under, BTTS, …) — agreement is only meaningful for
 * single-outcome picks. Classic codes win; otherwise the label must name
 * exactly one side.
 */
export function resolvePickOutcome(
  pickCode: string | undefined,
  prediction: string,
  homeTeam: string,
  awayTeam: string,
): OpinionOutcome | null {
  const code = (pickCode || '').trim().toUpperCase();
  if (code === '1') return 'home';
  if (code === 'X') return 'draw';
  if (code === '2') return 'away';

  const text = (prediction || '').toLowerCase();
  if (!text) return null;
  const mentions = (team: string) => {
    const t = team.trim().toLowerCase();
    return t.length >= 3 && text.includes(t);
  };
  const homeHit = mentions(homeTeam);
  const awayHit = mentions(awayTeam);
  const drawHit = /\bdraw\b|\btie\b/.test(text);
  const hits = [homeHit, drawHit, awayHit].filter(Boolean).length;
  if (hits !== 1) return null;
  if (homeHit) return 'home';
  if (drawHit) return 'draw';
  return 'away';
}

/**
 * Do ESPN and the published pick back the same outcome? Null when either
 * side has no single favourite — "no agreement signal", not disagreement.
 */
export function compareOpinion(
  opinion: Pick<EspnSecondOpinion, 'favorite'>,
  outcome: OpinionOutcome | null,
): boolean | null {
  if (!outcome || !opinion.favorite) return null;
  return opinion.favorite === outcome;
}
