/**
 * Build-time NBA snapshot for the prerendered document (roadmap item 3.3).
 *
 * `/nba-scores` is a client-rendered board: before JavaScript runs, the page
 * Google (and a slow phone) reads contains copy and links but no games. This
 * module gives the build a small, honest snapshot — the most recent completed
 * games plus today's schedule line — so the prerendered document carries
 * basketball content as well as prose.
 *
 * Rules it must keep:
 *
 *   1. **Never invented.** Every scoreline comes from ESPN's NBA scoreboard.
 *      If the feed is unreachable, slow or empty, the build renders nothing at
 *      all rather than filling the gap with seeds or placeholders.
 *   2. **Never presented as live.** The section is stamped with the instant it
 *      was taken and says the live board replaces it once the page loads.
 *   3. **Never load-bearing.** A failure here can only remove the section —
 *      `fetchNbaSnapshot` resolves to `null` instead of throwing, so a flaky
 *      build cannot fail the deploy.
 *
 * Only the NBA board is used: the page is headed "NBA Scores", and pulling the
 * WNBA/college boards into a crawler-visible snapshot would speak for
 * competitions the heading does not promise.
 */
import { escapeHtml } from './escapeHtml';

export interface NbaSnapshotGame {
  /** "Boston Celtics 112, New York Knicks 104" — away first, as boards read. */
  scoreline: string;
  /** "Final" or "Final/OT", straight from the feed's own status label. */
  status: string;
}

export interface NbaSnapshot {
  /** ISO instant the snapshot was taken (build time), not a game time. */
  builtAt: string;
  /** Most recent completed games, newest first, capped by MAX_RESULTS. */
  results: NbaSnapshotGame[];
  /** Today's not-yet-played games and the first tip-off, when known. */
  schedule: { count: number; firstTip: string | null };
}

/** Keep the block small enough to stay a summary, not a second page. */
const MAX_RESULTS = 5;
/** Build-time budget: the snapshot must never hold a deploy up. */
const DEFAULT_TIMEOUT_MS = 4_000;

export const NBA_SCOREBOARD_URL =
  'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard';

interface FetchLike {
  (input: string, init?: { signal?: AbortSignal }): Promise<{
    ok: boolean;
    json: () => Promise<unknown>;
  }>;
}

export interface NbaSnapshotOptions {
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

/** `YYYYMMDD` for the given instant in US Eastern — the NBA's own day boundary. */
function etDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return parts.replace(/-/g, '');
}

/** "7:00 PM ET" for an ISO tip-off instant. */
function etClock(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const clock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
  return `${clock} ET`;
}

/** One event → a scoreline, or null when the feed entry is incomplete. */
function gameOf(event: unknown): { game: NbaSnapshotGame; completed: boolean; tip?: string } | null {
  if (!isRecord(event)) return null;
  const comp = Array.isArray(event.competitions) ? event.competitions[0] : null;
  if (!isRecord(comp)) return null;

  const competitors = Array.isArray(comp.competitors) ? comp.competitors.filter(isRecord) : [];
  if (competitors.length < 2) return null;

  const away = competitors.find((c) => text(c.homeAway) === 'away');
  const home = competitors.find((c) => text(c.homeAway) === 'home');
  if (!away || !home) return null;

  const nameOf = (side: Record<string, unknown>) => {
    const team = isRecord(side.team) ? side.team : {};
    return text(team.shortDisplayName) || text(team.displayName) || text(team.name);
  };
  const awayName = nameOf(away);
  const homeName = nameOf(home);
  if (!awayName || !homeName) return null;

  const status = isRecord(comp.status) ? comp.status : {};
  const type = isRecord(status.type) ? status.type : {};
  const state = text(type.state);
  const statusLabel = text(type.shortDetail) || text(type.detail) || 'Final';
  const awayScore = text(away.score);
  const homeScore = text(home.score);

  if (state === 'post') {
    if (!awayScore || !homeScore) return null;
    return {
      completed: true,
      game: { scoreline: `${awayName} ${awayScore}, ${homeName} ${homeScore}`, status: statusLabel },
    };
  }

  if (state === 'pre') {
    return {
      completed: false,
      game: { scoreline: `${awayName} at ${homeName}`, status: statusLabel },
    };
  }

  return null;
}

interface ParsedGame {
  game: NbaSnapshotGame;
  completed: boolean;
  tip?: string;
}

function gamesFrom(payload: unknown): ParsedGame[] {
  if (!isRecord(payload)) return [];
  const events = Array.isArray(payload.events) ? payload.events : [];
  const parsed: ParsedGame[] = [];
  for (const event of events) {
    const game = gameOf(event);
    if (!game) continue;
    const iso = isRecord(event) ? text(event.date) : '';
    parsed.push(iso ? { ...game, tip: iso } : game);
  }
  return parsed;
}

async function fetchBoard(
  url: string,
  { fetchImpl, signal }: { fetchImpl: FetchLike; signal: AbortSignal },
): Promise<unknown | null> {
  try {
    const response = await fetchImpl(url, { signal });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    // Timeout, DNS failure, bad JSON: the caller decides what to render, and
    // "nothing" is always an acceptable answer here.
    return null;
  }
}

/**
 * Most recent completed games (from yesterday's board) plus today's schedule.
 * Resolves to `null` — never throws — when the feed yields nothing usable.
 */
export async function fetchNbaSnapshot(options: NbaSnapshotOptions = {}): Promise<NbaSnapshot | null> {
  const fetchImpl = options.fetchImpl ?? (globalThis.fetch as unknown as FetchLike | undefined);
  if (!fetchImpl) return null;

  const endpoint = options.endpoint ?? NBA_SCOREBOARD_URL;
  const now = options.now ?? new Date();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  try {
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const [todayBoard, yesterdayBoard] = await Promise.all([
      fetchBoard(endpoint, { fetchImpl, signal: controller.signal }),
      fetchBoard(`${endpoint}?dates=${etDateKey(yesterday)}`, { fetchImpl, signal: controller.signal }),
    ]);

    const today = gamesFrom(todayBoard);
    const yesterdayGames = gamesFrom(yesterdayBoard);

    // Newest first: yesterday's finals are the most recent completed games,
    // topped up with anything that already finished today.
    const finished = [
      ...today.filter((entry) => entry.completed),
      ...yesterdayGames.filter((entry) => entry.completed),
    ].slice(0, MAX_RESULTS);

    const upcoming = today.filter((entry) => !entry.completed);
    const tips = upcoming
      .map((entry) => entry.tip)
      .filter((iso): iso is string => Boolean(iso))
      .sort();
    const firstTip = tips.length ? etClock(tips[0]) : null;

    if (finished.length === 0 && upcoming.length === 0) return null;

    return {
      builtAt: now.toISOString(),
      results: finished.map((entry) => entry.game),
      schedule: { count: upcoming.length, firstTip },
    };
  } finally {
    clearTimeout(timeout);
  }
}

/** "Thursday, 8 October 2026 at 14:03 UTC" — the moment the snapshot was taken. */
export function snapshotStamp(snapshot: NbaSnapshot): string {
  const date = new Date(snapshot.builtAt);
  if (Number.isNaN(date.getTime())) return 'build time';
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${day} at ${time} UTC`;
}

/**
 * The snapshot section, for `renderSeoFallback`. Escapes every value and
 * stamps itself as a build-time snapshot: it must never read as live scores.
 */
export function renderNbaSnapshotSection(snapshot: NbaSnapshot): string {
  const results = snapshot.results.length
    ? `<h3>Most recent results</h3>
        <ul>${snapshot.results
          .map(
            (game) =>
              `<li>${escapeHtml(game.scoreline)} <span>(${escapeHtml(game.status)})</span></li>`,
          )
          .join('')}</ul>`
    : '';

  const scheduleText = snapshot.schedule.count
    ? `${snapshot.schedule.count} game${snapshot.schedule.count === 1 ? '' : 's'} scheduled today${
        snapshot.schedule.firstTip ? `, first tip-off ${escapeHtml(snapshot.schedule.firstTip)}` : ''
      }`
    : 'No games scheduled today';

  return `<section aria-labelledby="seo-snapshot-heading" class="seo-prerender__section">
        <h2 id="seo-snapshot-heading">NBA snapshot</h2>
        <p class="seo-prerender__note">Taken from the NBA scoreboard when this page was last built, ${escapeHtml(
          snapshotStamp(snapshot),
        )}. The live board replaces it as soon as the page loads, so the games above are always fresher than this list.</p>
        ${results}
        <h3>Today’s schedule</h3>
        <p>${scheduleText}</p>
      </section>`;
}

/**
 * One-paragraph freshness summary (roadmap item 3.5): what a crawler can read
 * without JavaScript, and what a reader without a loaded feed can still use.
 */
export function renderNbaTonightLine(snapshot: NbaSnapshot): string {
  const line = snapshot.schedule.count
    ? `Tonight: ${snapshot.schedule.count} NBA game${
        snapshot.schedule.count === 1 ? '' : 's'
      } on the board${snapshot.schedule.firstTip ? `, first tip-off ${snapshot.schedule.firstTip}` : ''}.`
    : 'No NBA games are scheduled today.';
  return `<p class="seo-prerender__tonight">${escapeHtml(line)}</p>`;
}
