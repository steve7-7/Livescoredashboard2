/**
 * Build-time club snapshot for the prerendered `/team/*` documents.
 *
 * A club page is a client-rendered board: before JavaScript runs, the document
 * Google reads carried a heading, one sentence and the same four link cards as
 * every other club. Thirty of those are near-identical — measured at 95% shared
 * wording — which is exactly the shape Search Console reports as "Crawled –
 * currently not indexed".
 *
 * This module gives the build real, club-specific material instead: the club's
 * most recent results, its next fixtures, and the headlines ESPN currently
 * carries for it. Every string it emits is unique to the club, so two club
 * pages can no longer read as the same page with a different name in it.
 *
 * Rules it must keep — the same three `nbaSnapshot.ts` keeps:
 *
 *   1. **Never invented.** Every scoreline, fixture and headline comes from
 *      ESPN's public site API. A feed that is unreachable, slow or empty
 *      contributes nothing at all; the build never fills the gap with seeds.
 *   2. **Never presented as live.** Each block is stamped with the instant the
 *      snapshot was taken and says the live board replaces it on load.
 *   3. **Never load-bearing.** Every fetcher resolves to empty rather than
 *      throwing, and the whole step is bounded by a deadline, so a flaky
 *      upstream can only make a page thinner — never fail a deploy.
 */
import { escapeHtml } from './escapeHtml';
import type { TeamHub } from '../app/data/teamHubs';

export type TeamResult = 'W' | 'D' | 'L';

export interface TeamHeadline {
  title: string;
  /** Absolute ESPN article URL, or '' when the feed supplied none. */
  url: string;
  /** ISO instant the story was published. */
  published: string;
}

export interface TeamMatch {
  /** ISO kickoff instant, when the feed supplied one. */
  date: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number | null;
  awayScore: number | null;
  /** This club's opponent. */
  opponent: string;
  homeAway: 'H' | 'A';
  /** This club's outcome; null for a game that has not been played. */
  result: TeamResult | null;
  completed: boolean;
}

export interface TeamSnapshot {
  slug: string;
  name: string;
  /** ISO instant the snapshot was taken (build time), not a kickoff time. */
  builtAt: string;
  /** Completed games, most recent first. */
  results: TeamMatch[];
  /** Not-yet-played games, soonest first. */
  fixtures: TeamMatch[];
  /** Newest stories first. */
  headlines: TeamHeadline[];
}

/** Slug → snapshot. Clubs with nothing to say are absent, not empty. */
export type TeamSnapshotMap = Record<string, TeamSnapshot>;

/** Keep each block a summary of the club, not a second copy of its schedule. */
const MAX_RESULTS = 5;
const MAX_FIXTURES = 3;
const MAX_HEADLINES = 5;
/** ESPN's own page size; more than this is crawl-bait, not coverage. */
const NEWS_LIMIT = 40;
/** Per-request budget: one slow feed must not hold the whole build. */
const DEFAULT_TIMEOUT_MS = 5_000;
/** Overall budget for the step, across every club and league. */
const DEFAULT_DEADLINE_MS = 15_000;
/** Polite ceiling on parallel requests to one upstream. */
const DEFAULT_CONCURRENCY = 5;

/** The public, keyless ESPN site API the app already reads in the browser. */
export const ESPN_SITE_BASE = 'https://site.api.espn.com/apis/site/v2/sports';

interface FetchLike {
  (
    input: string,
    init?: { signal?: AbortSignal; headers?: Record<string, string> },
  ): Promise<{ ok: boolean; json: () => Promise<unknown> }>;
}

export interface TeamSnapshotOptions {
  /** Injectable for tests; defaults to the global fetch. */
  fetchImpl?: FetchLike;
  /** Overrides the ESPN origin — used to point the build at an offline fixture. */
  baseUrl?: string;
  /** Injectable clock for deterministic tests. */
  now?: Date;
  timeoutMs?: number;
  deadlineMs?: number;
  concurrency?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Lowercase, alphanumerics only — "Man Utd" and "man united" both survive. */
function normaliseName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * ESPN sends a score as a string, a number, or an object carrying both
 * `value` and `displayValue` depending on the endpoint and sport.
 */
function scoreValue(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    if (!value.trim()) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (isRecord(value)) {
    for (const key of ['value', 'displayValue', 'score']) {
      const parsed = scoreValue(value[key]);
      if (parsed !== null) return parsed;
    }
  }
  return null;
}

/** League key shared by every club that reads the same news feed. */
function leagueKey(hub: Pick<TeamHub, 'sportPath' | 'leagueSlug'>): string {
  return `${hub.sportPath}/${hub.leagueSlug}`;
}

/** One club's season schedule (completed and upcoming games). */
export function teamScheduleUrl(
  hub: Pick<TeamHub, 'sportPath' | 'leagueSlug' | 'espnTeamId'>,
  baseUrl: string = ESPN_SITE_BASE,
): string {
  return `${baseUrl}/${hub.sportPath}/${hub.leagueSlug}/teams/${encodeURIComponent(hub.espnTeamId)}/schedule`;
}

/** The league news feed every club in that league is filtered out of. */
export function leagueNewsUrl(
  hub: Pick<TeamHub, 'sportPath' | 'leagueSlug'>,
  baseUrl: string = ESPN_SITE_BASE,
): string {
  return `${baseUrl}/${hub.sportPath}/${hub.leagueSlug}/news?limit=${NEWS_LIMIT}`;
}

interface ParsedCompetitor {
  homeAway: 'home' | 'away';
  isClub: boolean;
  name: string;
  score: number | null;
}

/**
 * Does this competitor record describe the club we asked about?
 *
 * The ESPN team id is authoritative — it is what the registry stores and what
 * live story tags carry. The name comparison only exists for feeds that omit
 * ids, and it compares whole normalised names so "Manchester United" can never
 * match "Manchester City".
 */
function isClubCompetitor(team: Record<string, unknown>, hub: TeamHub): boolean {
  const id = team.id != null ? String(team.id) : '';
  if (id && hub.espnTeamId && id === hub.espnTeamId) return true;
  const name = text(team.displayName) || text(team.name) || text(team.shortDisplayName);
  return Boolean(name) && normaliseName(name) === normaliseName(hub.name);
}

/**
 * One schedule event → a match row, or null when the event is incomplete or
 * cannot be tied to this club.
 *
 * Refusing to guess matters: a schedule feed occasionally carries neutral-site
 * or cup fixtures for other teams, and attributing one of those to the club
 * would put a wrong scoreline on a page about that club.
 */
export function parseScheduleEvent(event: unknown, hub: TeamHub): TeamMatch | null {
  if (!isRecord(event)) return null;
  const competitions = Array.isArray(event.competitions) ? event.competitions : [];
  const competition = competitions.find(isRecord);
  if (!competition) return null;
  const rawCompetitors = Array.isArray(competition.competitors) ? competition.competitors : [];

  const parsed: ParsedCompetitor[] = [];
  for (const competitor of rawCompetitors) {
    if (!isRecord(competitor)) continue;
    const team = isRecord(competitor.team) ? competitor.team : {};
    const name = text(team.displayName) || text(team.shortDisplayName) || text(team.name);
    if (!name) continue;
    parsed.push({
      homeAway: text(competitor.homeAway) === 'away' ? 'away' : 'home',
      isClub: isClubCompetitor(team, hub),
      name,
      score: scoreValue(competitor.score),
    });
  }
  if (parsed.length < 2) return null;

  const club = parsed.find((entry) => entry.isClub);
  if (!club) return null;
  const opponent = parsed.find((entry) => entry !== club);
  if (!opponent) return null;

  const home = parsed.find((entry) => entry.homeAway === 'home') ?? parsed[0];
  const away = parsed.find((entry) => entry.homeAway === 'away') ?? parsed[1];

  const status = isRecord(competition.status) ? competition.status : null;
  const statusType = status && isRecord(status.type) ? status.type : null;
  const state = text(statusType?.state);
  const completed =
    state === 'post' || statusType?.completed === true || status?.completed === true;

  const played = completed && club.score !== null && opponent.score !== null;
  const result: TeamResult | null = played
    ? club.score! > opponent.score!
      ? 'W'
      : club.score! < opponent.score!
        ? 'L'
        : 'D'
    : null;

  return {
    date: text(event.date),
    homeTeam: home.name,
    awayTeam: away.name,
    homeScore: home.score,
    awayScore: away.score,
    opponent: opponent.name,
    homeAway: club.homeAway === 'home' ? 'H' : 'A',
    result,
    completed,
  };
}

function byDate(a: { date: string }, b: { date: string }): number {
  return a.date.localeCompare(b.date);
}

/** Split a club's schedule payload into most-recent results and next fixtures. */
export function parseSchedule(
  payload: unknown,
  hub: TeamHub,
): { results: TeamMatch[]; fixtures: TeamMatch[] } {
  const events = isRecord(payload) && Array.isArray(payload.events) ? payload.events : [];
  const matches: TeamMatch[] = [];
  for (const event of events) {
    const match = parseScheduleEvent(event, hub);
    if (match) matches.push(match);
  }

  const results = matches
    .filter((match) => match.completed && match.result !== null)
    .sort(byDate)
    .reverse()
    .slice(0, MAX_RESULTS);

  const fixtures = matches
    .filter((match) => !match.completed)
    .sort(byDate)
    .slice(0, MAX_FIXTURES);

  return { results, fixtures };
}

interface ParsedHeadline extends TeamHeadline {
  /** ESPN team ids the story is tagged with. */
  teamIds: string[];
  /** Title + standfirst, lowercased, for keyword fallback. */
  searchText: string;
}

/** One ESPN news article → a headline, or null when it carries no title. */
export function parseHeadline(article: unknown): ParsedHeadline | null {
  if (!isRecord(article)) return null;
  const title = text(article.headline) || text(article.title);
  if (!title) return null;

  const links = isRecord(article.links) ? article.links : null;
  const web = links && isRecord(links.web) ? links.web : null;
  const self = web && isRecord(web.self) ? web.self : null;
  const url = text(web?.href) || text(self?.href);

  const categories = Array.isArray(article.categories)
    ? article.categories.filter(isRecord)
    : [];
  const teamIds = categories
    .filter((category) => text(category.type) === 'team')
    .map((category) => {
      const team = isRecord(category.team) ? category.team : null;
      const id = team?.id ?? category.teamId;
      return id == null ? '' : String(id);
    })
    .filter(Boolean);

  return {
    title,
    url,
    published: text(article.published) || text(article.lastModified),
    teamIds,
    searchText: `${title} ${text(article.description)}`.toLowerCase(),
  };
}

export function parseNews(payload: unknown): ParsedHeadline[] {
  const articles = isRecord(payload) && Array.isArray(payload.articles) ? payload.articles : [];
  const parsed: ParsedHeadline[] = [];
  for (const article of articles) {
    const headline = parseHeadline(article);
    if (headline) parsed.push(headline);
  }
  return parsed;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Word-boundary phrase test, matching the live page's own rule. */
function mentions(textToSearch: string, phrase: string): boolean {
  if (!phrase) return false;
  return new RegExp(`\\b${escapeRegExp(phrase.toLowerCase())}\\b`).test(textToSearch);
}

/**
 * The stories this club owns, newest first.
 *
 * Deliberately the same rule `services/teamNews.ts` applies in the browser —
 * a team tag wins, and an untagged story still counts when it names the club —
 * so the prerendered list and the hydrated list can never disagree about which
 * stories belong to the club. Without the fallback, a feed that simply omits
 * team tags would leave every club page empty and the duplicate problem intact.
 */
export function headlinesFor(hub: TeamHub, articles: ParsedHeadline[]): TeamHeadline[] {
  const owned = articles.filter(
    (article) =>
      article.teamIds.includes(hub.espnTeamId) ||
      hub.keywords.some((keyword) => mentions(article.searchText, keyword)),
  );

  owned.sort((a, b) => b.published.localeCompare(a.published));

  return owned.slice(0, MAX_HEADLINES).map(({ title, url, published }) => ({
    title,
    url,
    published,
  }));
}

/** Run `worker` over `items` with at most `limit` in flight, never rejecting. */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<(R | null)[]> {
  const results: (R | null)[] = new Array(items.length).fill(null);
  let cursor = 0;

  const run = async () => {
    for (;;) {
      const index = cursor++;
      if (index >= items.length) return;
      try {
        results[index] = await worker(items[index]);
      } catch {
        // A single failed club contributes nothing; the rest still render.
        results[index] = null;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, () => run()),
  );
  return results;
}

async function getJson(
  url: string,
  fetchImpl: FetchLike,
  signal: AbortSignal,
): Promise<unknown | null> {
  // Do not hand a dead signal to `fetch` and hope it bails: an implementation
  // that registers its abort listener lazily would never settle on an already
  // aborted signal, and the build would hang past its own deadline.
  if (signal.aborted) return null;
  try {
    const response = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    // Timeout, DNS failure, bad JSON, abort: "nothing" is always acceptable.
    return null;
  }
}

/**
 * Snapshots for every hub, keyed by slug.
 *
 * News is fetched once per league (six requests for thirty clubs) and shared;
 * schedules are one request per club. Resolves to `{}` — never throws — when
 * the upstream is unreachable, which is the normal case for an offline build.
 */
export async function fetchTeamSnapshots(
  hubs: TeamHub[],
  options: TeamSnapshotOptions = {},
): Promise<TeamSnapshotMap> {
  const fetchImpl = options.fetchImpl ?? (globalThis.fetch as unknown as FetchLike | undefined);
  if (!fetchImpl || hubs.length === 0) return {};

  const baseUrl = (options.baseUrl ?? ESPN_SITE_BASE).replace(/\/+$/, '');
  const now = options.now ?? new Date();
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  // A second, per-request cap keeps one hanging socket from consuming the whole
  // deadline and starving every club after it in the queue.
  const withTimeout = async <T,>(run: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    const inner = new AbortController();
    const onAbort = () => inner.abort();
    // Once the deadline has passed, every request still queued must fail
    // immediately. Registering the listener alone would not do it: `abort` does
    // not fire again for a signal that is already aborted, so each remaining
    // club would sit out its own timeout and the deadline would not be one.
    if (controller.signal.aborted) inner.abort();
    else controller.signal.addEventListener('abort', onAbort, { once: true });
    const local = setTimeout(() => inner.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    try {
      return await run(inner.signal);
    } finally {
      clearTimeout(local);
      controller.signal.removeEventListener('abort', onAbort);
    }
  };

  timer = setTimeout(() => controller.abort(), options.deadlineMs ?? DEFAULT_DEADLINE_MS);

  try {
    const leagueOffsets = new Map<string, TeamHub>();
    for (const hub of hubs) {
      const key = leagueKey(hub);
      if (!leagueOffsets.has(key)) leagueOffsets.set(key, hub);
    }

    const leagueHubs = [...leagueOffsets.values()];
    const newsResults = await mapLimit(leagueHubs, concurrency, (hub) =>
      withTimeout(async (signal) =>
        parseNews(await getJson(leagueNewsUrl(hub, baseUrl), fetchImpl, signal)),
      ),
    );

    const newsByLeague = new Map<string, ParsedHeadline[]>();
    leagueHubs.forEach((hub, index) => {
      newsByLeague.set(leagueKey(hub), newsResults[index] ?? []);
    });

    const entries = await mapLimit(hubs, concurrency, async (hub) => {
      const [schedule, headlines] = await Promise.all([
        withTimeout(async (signal) =>
          parseSchedule(await getJson(teamScheduleUrl(hub, baseUrl), fetchImpl, signal), hub),
        ),
        Promise.resolve(headlinesFor(hub, newsByLeague.get(leagueKey(hub)) ?? [])),
      ]);

      if (
        schedule.results.length === 0 &&
        schedule.fixtures.length === 0 &&
        headlines.length === 0
      ) {
        return null;
      }

      const snapshot: TeamSnapshot = {
        slug: hub.slug,
        name: hub.name,
        builtAt: now.toISOString(),
        results: schedule.results,
        fixtures: schedule.fixtures,
        headlines,
      };
      return [hub.slug, snapshot] as const;
    });

    const snapshots: TeamSnapshotMap = {};
    for (const entry of entries) {
      if (!entry) continue;
      const [slug, snapshot] = entry;
      snapshots[slug] = snapshot;
    }
    return snapshots;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** "25 Oct 2026" — the calendar date of a match, in UTC. */
export function matchDateLabel(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/** "Thursday, 27 October 2026 at 09:14 UTC" — when the snapshot was taken. */
export function snapshotLabel(builtAt: string): string {
  const date = new Date(builtAt);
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

/** One scoreline row: "Liverpool 3–1 Arsenal", the club's outcome, the date. */
function renderResultRow(match: TeamMatch): string {
  const scored =
    match.homeScore !== null && match.awayScore !== null
      ? `${match.homeTeam} ${match.homeScore}–${match.awayScore} ${match.awayTeam}`
      : `${match.homeTeam} v ${match.awayTeam}`;
  const date = matchDateLabel(match.date);
  return `<li><span class="seo-prerender__outcome">${escapeHtml(match.result ?? '')}</span> <span>${escapeHtml(
    scored,
  )}</span>${date ? ` <time datetime="${escapeHtml(match.date)}">${escapeHtml(date)}</time>` : ''}</li>`;
}

/** One fixture row: "Arsenal v Chelsea (H)", plus the date. */
function renderFixtureRow(match: TeamMatch): string {
  const fixture =
    match.homeAway === 'H'
      ? `${match.homeTeam} v ${match.awayTeam}`
      : `${match.awayTeam} at ${match.homeTeam}`;
  const date = matchDateLabel(match.date);
  return `<li><span>${escapeHtml(fixture)}</span> <span>(${escapeHtml(
    match.homeAway,
  )})</span>${date ? ` <time datetime="${escapeHtml(match.date)}">${escapeHtml(date)}</time>` : ''}</li>`;
}

/**
 * The club's results and fixtures, for the prerendered document.
 *
 * Returns '' when the club has neither, so a page with no schedule data keeps
 * the exact markup it had before this module existed.
 */
export function renderTeamScheduleSection(snapshot: TeamSnapshot): string {
  const { results, fixtures } = snapshot;
  if (results.length === 0 && fixtures.length === 0) return '';

  const resultsBlock = results.length
    ? `<h3>${escapeHtml(snapshot.name)} recent results</h3>
        <ul class="seo-prerender__ledger">${results.map(renderResultRow).join('')}</ul>`
    : '';

  const fixturesBlock = fixtures.length
    ? `<h3>${escapeHtml(snapshot.name)} next fixtures</h3>
        <ul class="seo-prerender__ledger">${fixtures.map(renderFixtureRow).join('')}</ul>`
    : '';

  return `<section aria-labelledby="seo-club-form-heading" class="seo-prerender__section">
        <h2 id="seo-club-form-heading">${escapeHtml(snapshot.name)} form and fixtures</h2>
        <p class="seo-prerender__note">Taken from ESPN's club schedule when this page was last built, ${escapeHtml(
          snapshotLabel(snapshot.builtAt),
        )}. The live match rail replaces it as soon as the page loads, so the list above is a snapshot rather than a live score.</p>
        ${resultsBlock}
        ${fixturesBlock}
      </section>`;
}

/**
 * The club's current headlines, for the prerendered document.
 *
 * Returns '' when the feed carried nothing for this club — the same
 * never-fabricate rule the rest of the snapshot keeps.
 */
export function renderTeamNewsSection(snapshot: TeamSnapshot): string {
  if (snapshot.headlines.length === 0) return '';

  const items = snapshot.headlines
    .map((headline) => {
      const date = matchDateLabel(headline.published);
      const time = date ? ` <time datetime="${escapeHtml(headline.published)}">${escapeHtml(date)}</time>` : '';
      // A story with no URL is still a real headline: render the text, drop the
      // link rather than inventing a destination.
      const body = headline.url
        ? `<a href="${escapeHtml(headline.url)}" rel="noopener noreferrer">${escapeHtml(headline.title)}</a>`
        : escapeHtml(headline.title);
      return `<li class="seo-prerender__link">${body}${time}</li>`;
    })
    .join('');

  return `<section aria-labelledby="seo-club-news-heading" class="seo-prerender__section">
        <h2 id="seo-club-news-heading">${escapeHtml(snapshot.name)} headlines</h2>
        <p class="seo-prerender__note">Reported by ESPN. Every story links to the original publisher; ScoreHub aggregates the feed rather than rewriting it.</p>
        <ul>${items}</ul>
      </section>`;
}

/** Both blocks, in the order a reader wants them: results first, news second. */
export function renderTeamSnapshotSection(snapshot: TeamSnapshot): string {
  return `${renderTeamScheduleSection(snapshot)}${renderTeamNewsSection(snapshot)}`;
}
