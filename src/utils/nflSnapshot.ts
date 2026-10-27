/**
 * Build-time NFL snapshot for the prerendered document.
 *
 * `/nfl-scores` earns the most impressions of any page on the site and the
 * least clicks, and the prerendered document is the reason: before JavaScript
 * runs it is 59 words of prose and three link cards. No game, no team, no week,
 * no score. Google has nothing to build a snippet from except the static meta
 * description, so the listing reads as a placeholder next to ESPN printing
 * "Colts 16 Ravens 24 Final" in theirs.
 *
 * This module gives the build one honest week of the real slate — the games on
 * ESPN's NFL board, with their kick-off times and finals — so the document a
 * crawler receives carries the same facts a reader gets.
 *
 * Rules it must keep, copied deliberately from the NBA snapshot because they
 * are the reason that block is safe to ship:
 *
 *   1. **Never invented.** Every scoreline and kick-off comes from ESPN's NFL
 *      scoreboard. Unreachable, slow or empty feed → nothing is rendered at
 *      all, never a seed or a placeholder.
 *   2. **Never presented as live.** The block is stamped with the instant it
 *      was taken and says the live board replaces it. Games still running are
 *      counted, not scored — a build-time section showing "Q3 8:42" would read
 *      as a live scoreboard, which it is not.
 *   3. **Never load-bearing.** A failure here can only remove the block;
 *      `fetchNflSnapshot` resolves to `null` instead of throwing.
 *
 * One board request, unlike the NBA block's two: ESPN's default NFL board is
 * already the current week, which is exactly the slate this page is about.
 */
import { escapeHtml } from './escapeHtml';
import { snapshotStamp } from './prerenderStamp';

export interface NflSnapshotGame {
  /** "Chicago Bears 24, New England Patriots 17" — away first, as boards read. */
  scoreline: string;
  /** "Final", or a kick-off label like "Sun, 1:00 PM ET". */
  status: string;
}

export interface NflSnapshot {
  /** ISO instant the snapshot was taken (build time), not a kick-off. */
  builtAt: string;
  /** Season year the board reports, e.g. 2026. */
  season: number | null;
  /** Week number on the board, e.g. 8. */
  week: number | null;
  /**
   * The feed's own name for that week — "Week 8", but "Wild Card" or
   * "Super Bowl" once the calendar reaches the postseason. Null when the
   * board did not say which week it was showing.
   */
  weekLabel: string | null;
  /** Completed games, newest first, capped by MAX_GAMES. */
  results: NflSnapshotGame[];
  /** Games yet to kick off, soonest first, capped by MAX_GAMES. */
  schedule: NflSnapshotGame[];
  /** Games that were in progress when the snapshot was taken. Counted only. */
  inProgress: number;
  /** Clubs on a bye this week, by short name ("Bills"). */
  byes: string[];
}

/** Keep each list a summary, not a second scoreboard. */
const MAX_GAMES = 6;
/** Build-time budget: the snapshot must never hold a deploy up. */
const DEFAULT_TIMEOUT_MS = 4_000;

export const NFL_SCOREBOARD_URL =
  'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard';

interface FetchLike {
  (input: string, init?: { signal?: AbortSignal }): Promise<{
    ok: boolean;
    json: () => Promise<unknown>;
  }>;
}

export interface NflSnapshotOptions {
  /** Injectable for tests; defaults to the global fetch. */
  fetchImpl?: FetchLike;
  /** Injectable for tests; defaults to the public ESPN scoreboard. */
  endpoint?: string;
  /** Injectable clock for deterministic tests. */
  now?: Date;
  timeoutMs?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** A finite number from a number or a numeric string, else null. */
function number(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(text(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** "Sun, 1:00 PM ET" for an ISO kick-off instant. */
function etKickoff(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const label = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
  // en-US puts the weekday and time in one string separated by a comma.
  return `${label} ET`;
}

/** Team names for one side of a competition, or null when the row is broken. */
function sideNames(comp: Record<string, unknown>) {
  const competitors = Array.isArray(comp.competitors) ? comp.competitors.filter(isRecord) : [];
  if (competitors.length < 2) return null;

  const away = competitors.find((entry) => text(entry.homeAway) === 'away');
  const home = competitors.find((entry) => text(entry.homeAway) === 'home');
  if (!away || !home) return null;

  const nameOf = (side: Record<string, unknown>) => {
    const team = isRecord(side.team) ? side.team : {};
    return text(team.shortDisplayName) || text(team.displayName) || text(team.name);
  };

  const awayName = nameOf(away);
  const homeName = nameOf(home);
  if (!awayName || !homeName) return null;

  return { away, home, awayName, homeName };
}

type ParsedGame =
  | { state: 'post'; game: NflSnapshotGame; kickoff: string }
  | { state: 'pre'; game: NflSnapshotGame; kickoff: string }
  | { state: 'in'; kickoff: string };

/** One board event → a final, a fixture, an in-progress marker, or nothing. */
function gameOf(event: unknown): ParsedGame | null {
  if (!isRecord(event)) return null;
  const comp = Array.isArray(event.competitions) ? event.competitions[0] : null;
  if (!isRecord(comp)) return null;

  const sides = sideNames(comp);
  if (!sides) return null;

  const kickoff = text(event.date) || text(comp.date);
  const status = isRecord(comp.status) ? comp.status : {};
  const type = isRecord(status.type) ? status.type : {};
  const state = text(type.state);

  if (state === 'post') {
    const awayScore = text(sides.away.score);
    const homeScore = text(sides.home.score);
    // A "final" with no score is the feed mid-write, not a result.
    if (!awayScore || !homeScore) return null;
    return {
      state: 'post',
      kickoff,
      game: {
        scoreline: `${sides.awayName} ${awayScore}, ${sides.homeName} ${homeScore}`,
        status: text(type.shortDetail) || text(type.detail) || 'Final',
      },
    };
  }

  if (state === 'pre') {
    const label = etKickoff(kickoff);
    return {
      state: 'pre',
      kickoff,
      game: {
        scoreline: `${sides.awayName} at ${sides.homeName}`,
        status: label ?? (text(type.shortDetail) || 'Kick-off TBC'),
      },
    };
  }

  if (state === 'in') return { state: 'in', kickoff };

  return null;
}

/**
 * The feed's own label for the week it is showing.
 *
 * ESPN names every entry on its league calendar — "Week 8", "Wild Card",
 * "Super Bowl" — so the page can say what the board actually is instead of
 * assuming the regular season. Falls back to `Week N`, and to null when the
 * board did not say which week it was.
 */
export function weekLabelOf(payload: unknown, week: number | null, seasonType: number | null): string | null {
  if (!isRecord(payload)) return week === null ? null : `Week ${week}`;
  if (week === null) return null;

  const leagues = Array.isArray(payload.leagues) ? payload.leagues.filter(isRecord) : [];
  const calendar = Array.isArray(leagues[0]?.calendar) ? (leagues[0]!.calendar as unknown[]) : [];

  for (const section of calendar.filter(isRecord)) {
    // `season.type` is a number on the payload, a string on the calendar.
    if (seasonType !== null && number(section.value) !== seasonType) continue;
    const entries = Array.isArray(section.entries) ? section.entries.filter(isRecord) : [];
    const entry = entries.find((candidate) => number(candidate.value) === week);
    const label = entry ? text(entry.label) : '';
    if (label) return label;
    // Right section, wrong number — the fallback below is still correct.
    break;
  }

  return `Week ${week}`;
}

type ParsedBoard = {
  season: number | null;
  week: number | null;
  seasonType: number | null;
  weekLabel: string | null;
  byes: string[];
  games: ParsedGame[];
};

export function parseNflBoard(payload: unknown): ParsedBoard {
  const empty: ParsedBoard = {
    season: null,
    week: null,
    seasonType: null,
    weekLabel: null,
    byes: [],
    games: [],
  };
  if (!isRecord(payload)) return empty;

  const seasonRecord = isRecord(payload.season) ? payload.season : {};
  const weekRecord = isRecord(payload.week) ? payload.week : {};
  const season = number(seasonRecord.year);
  const seasonType = number(seasonRecord.type);
  const week = number(weekRecord.number);

  const byes = (Array.isArray(weekRecord.teamsOnBye) ? weekRecord.teamsOnBye : [])
    .filter(isRecord)
    .map((team) => text(team.shortDisplayName) || text(team.name))
    .filter(Boolean);

  const events = Array.isArray(payload.events) ? payload.events : [];
  const games = events.map(gameOf).filter((game): game is ParsedGame => game !== null);

  return { season, week, seasonType, weekLabel: weekLabelOf(payload, week, seasonType), byes, games };
}

/** Order helpers: finals newest first, fixtures soonest first. */
const kickoffMs = (iso: string): number => {
  const value = new Date(iso).getTime();
  return Number.isNaN(value) ? Number.MAX_SAFE_INTEGER : value;
};

/**
 * The current week's slate: finals, the games still to come, and how many were
 * running when the build looked. Resolves to `null` — never throws — when the
 * board yields nothing usable.
 */
export async function fetchNflSnapshot(options: NflSnapshotOptions = {}): Promise<NflSnapshot | null> {
  const fetchImpl = options.fetchImpl ?? (globalThis.fetch as unknown as FetchLike | undefined);
  if (!fetchImpl) return null;

  const now = options.now ?? new Date();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  try {
    let payload: unknown = null;
    try {
      const response = await fetchImpl(options.endpoint ?? NFL_SCOREBOARD_URL, {
        signal: controller.signal,
      });
      payload = response.ok ? await response.json() : null;
    } catch {
      // Timeout, DNS failure, bad JSON: "nothing" is always an acceptable
      // answer for a block that is decoration on someone else's page.
      payload = null;
    }

    const board = parseNflBoard(payload);
    if (board.games.length === 0) return null;

    const finals = board.games
      .filter((game): game is Extract<ParsedGame, { state: 'post' }> => game.state === 'post')
      .sort((a, b) => kickoffMs(b.kickoff) - kickoffMs(a.kickoff))
      .slice(0, MAX_GAMES)
      .map((game) => game.game);

    const fixtures = board.games
      .filter((game): game is Extract<ParsedGame, { state: 'pre' }> => game.state === 'pre')
      .sort((a, b) => kickoffMs(a.kickoff) - kickoffMs(b.kickoff))
      .slice(0, MAX_GAMES)
      .map((game) => game.game);

    const inProgress = board.games.filter((game) => game.state === 'in').length;

    return {
      builtAt: now.toISOString(),
      season: board.season,
      week: board.week,
      weekLabel: board.weekLabel,
      results: finals,
      schedule: fixtures,
      inProgress,
      byes: board.byes,
    };
  } finally {
    clearTimeout(timeout);
  }
}

/** "Week 8" — the heading subject, or a neutral phrase when the feed was vague. */
function subject(snapshot: NflSnapshot): string {
  return snapshot.weekLabel ? `NFL ${snapshot.weekLabel}` : 'NFL';
}

/**
 * The snapshot section, for `renderSeoFallback`. Escapes every value and stamps
 * itself as a build-time snapshot: it must never read as live scores.
 */
export function renderNflSnapshotSection(snapshot: NflSnapshot): string {
  const list = (heading: string, games: NflSnapshotGame[]) =>
    games.length
      ? `<h3>${escapeHtml(heading)}</h3>
        <ul>${games
          .map(
            (game) =>
              `<li>${escapeHtml(game.scoreline)} <span>(${escapeHtml(game.status)})</span></li>`,
          )
          .join('')}</ul>`
      : '';

  const running =
    snapshot.inProgress > 0
      ? `<p>${snapshot.inProgress} game${
          snapshot.inProgress === 1 ? ' was' : 's were'
        } in progress when this page was built.</p>`
      : '';

  const byes = snapshot.byes.length
    ? `<h3>On bye</h3>
        <p>${escapeHtml(snapshot.byes.join(', '))}</p>`
    : '';

  const body = `${list('Most recent results', snapshot.results)}${list(
    'Still to play',
    snapshot.schedule,
  )}${running}${byes}`;

  // A snapshot with nothing but a heading would be noise; the builder returns
  // null when the board is empty, and this guards the hand-built case.
  if (!body) return '';

  return `<section aria-labelledby="seo-nfl-snapshot-heading" class="seo-prerender__section">
        <h2 id="seo-nfl-snapshot-heading">${escapeHtml(subject(snapshot))} snapshot</h2>
        <p class="seo-prerender__note">Taken from the NFL scoreboard when this page was last built, ${escapeHtml(
          snapshotStamp(snapshot),
        )}. The live board replaces it as soon as the page loads, so the games above are always fresher than this list.</p>
        ${body}
      </section>`;
}

/**
 * One-paragraph freshness summary: the week, how much of it is left to play,
 * and the first kick-off. This is the line a crawler reads above the fold.
 */
export function renderNflScheduleLine(snapshot: NflSnapshot): string {
  const week = snapshot.weekLabel ? `${snapshot.weekLabel}: ` : '';
  const first = snapshot.schedule[0];
  const pending = snapshot.schedule.length;

  let line: string;
  if (pending > 0 && snapshot.inProgress > 0) {
    line = `${week}${snapshot.inProgress} game${
      snapshot.inProgress === 1 ? '' : 's'
    } under way and ${pending} still to play, starting ${first.scoreline} (${first.status}).`;
  } else if (pending > 0) {
    line = `${week}${pending} game${pending === 1 ? '' : 's'} still to play, starting ${
      first.scoreline
    } (${first.status}).`;
  } else if (snapshot.inProgress > 0) {
    line = `${week}${snapshot.inProgress} game${
      snapshot.inProgress === 1 ? ' is' : 's are'
    } under way.`;
  } else {
    line = `${week}every game on this slate has finished.`;
  }

  return `<p class="seo-prerender__tonight">${escapeHtml(line)}</p>`;
}
