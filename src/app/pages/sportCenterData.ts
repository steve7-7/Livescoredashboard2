import { matchUrlPath } from '../../nba-nfl/seo/matchUrl';
// Real-feed data for the two sport centres (`/basketball-center`, `/nfl-center`).
//
// The centres arrived as a standalone design with its own demonstration rows.
// This module is the seam between that design and the app's existing data: it
// takes the normalised rows the rest of ScoreHub already renders — `LiveMatch`
// from the scoreboard services, ESPN conference tables from `espnStandings`,
// players from `/api/leaders` — and returns exactly the prop shapes the pages
// in `src/nba-nfl` declare.
//
// Nothing here talks to the network and nothing here invents a row: every
// function is a pure mapping, which is what makes it testable with fixtures
// instead of a live feed. The fetching lives in `useSportCenterData`.

import type { LiveMatch, MatchStatus } from '@/app/data/sportsData';
import type { ConferenceGroup } from '@/app/services/espnStandings';
import type { LeadersData, LeaderPlayer } from '@/app/hooks/useLeagueLeaders';

export type CentreSport = 'basketball' | 'nfl';

/** One row on the board, in the shape the centre pages render. */
export interface CentreGame {
  id: number | string;
  competitionId: string;
  competition: string;
  country: string;
  /** NFL only: the conference the home team plays in, when the table knows. */
  conference?: string;
  status: 'LIVE' | 'UPCOMING' | 'FINAL';
  clock: string;
  home: string;
  away: string;
  homeCode: string;
  awayCode: string;
  homeScore: number | null;
  awayScore: number | null;
  venue: string;
  dateKey?: string;
  kickoffAt?: string;
  detailHref?: string;
  leagueLogo?: string;
  region?: string;
  homeLogo?: string;
  awayLogo?: string;
}

export interface CentreCompetition {
  logo?: string;
  id: string;
  name: string;
  country: string;
  region: string;
}

export interface CentreStandingRow {
  team: string;
  code: string;
  p: number;
  w: number;
  l: number;
  t?: number;
  pct: string;
  pf?: number;
  pa?: number;
  gb?: string;
  streak?: string;
}

export interface CentreStandingGroup {
  group: string;
  rows: CentreStandingRow[];
}

export interface CentreLeader {
  name: string;
  team: string;
  /** The category, short — "PPG", "Pass yds". */
  metric: string;
  /** The number, as the feed formats it. */
  value: string;
  initials: string;
  headshot?: string | null;
  position?: string | null;
  /** Whether `value` is a per-game average or a season total. */
  valueLabel: 'Avg' | 'Total';
}

export interface CentreStat {
  label: string;
  value: string;
  foot: string;
}

/** Everything a centre page can be handed. Every field is optional: a page
 *  with no feed props renders its demonstration set, exactly as it shipped. */
export interface CentreData {
  games?: CentreGame[];
  competitions?: CentreCompetition[];
  countries?: string[];
  regions?: string[];
  conferences?: string[];
  standings?: CentreStandingGroup[];
  leaders?: CentreLeader[];
  stats?: CentreStat[];
  lastUpdated?: string;
}

export type CentreSource = 'loading' | 'live' | 'empty' | 'demo' | 'error';

/** A competition the app's basketball feed serves, by the label it carries. */
interface Rule {
  id: string;
  name: string;
  country: string;
  region: string;
  test: RegExp;
}

/**
 * Basketball competitions, matched on the league label the scoreboard
 * normaliser stores on `match.league`.
 *
 * The list is the app's own coverage — the same eight groups the `/nba-scores`
 * chips use — not the demo design's EuroLeague/ACB/PBA roster. A centre that
 * listed a competition the feed does not serve would offer a filter that can
 * only ever return an empty board.
 */
const BASKETBALL_RULES: Rule[] = [
  { id: 'euroleague', name: 'EuroLeague', country: 'Europe', region: 'Europe', test: /euroleague|euro league/i },
  { id: 'eurocup', name: 'EuroCup', country: 'Europe', region: 'Europe', test: /eurocup/i },
  { id: 'acb', name: 'Liga ACB', country: 'Spain', region: 'Europe', test: /liga acb|liga endesa|^acb$/i },
  { id: 'bbl', name: 'BBL', country: 'Germany', region: 'Europe', test: /bundesliga|^bbl$/i },
  { id: 'bal', name: 'Basketball Africa League', country: 'Africa', region: 'Africa', test: /basketball africa league|^bal$|wbl africa/i },
  { id: 'cba', name: 'CBA', country: 'China', region: 'Asia', test: /chinese basketball|^cba$/i },
  { id: 'b-league', name: 'B.LEAGUE', country: 'Japan', region: 'Asia', test: /b\.league|japan.*b.league/i },
  { id: 'pba', name: 'PBA', country: 'Philippines', region: 'Asia', test: /philippine basketball|^pba$/i },
  { id: 'nba', name: 'NBA', country: 'United States', region: 'North America', test: /national basketball association|^nba$|^nba basketball$/i },
  { id: 'wnba', name: 'WNBA', country: 'United States', region: 'North America', test: /\bwnba\b/i },
  { id: 'g-league', name: 'G League', country: 'United States', region: 'North America', test: /g league|development/i },
  { id: 'summer-league', name: 'Summer League', country: 'United States', region: 'North America', test: /summer league|california classic|salt lake/i },
  { id: 'ncaam', name: "NCAA Men's", country: 'United States', region: 'North America', test: /ncaa men|men['’]s college|mens-college/i },
  { id: 'ncaaw', name: "NCAA Women's", country: 'United States', region: 'North America', test: /ncaa wom|women['’]s college|womens-college/i },
  { id: 'nbl', name: 'NBL', country: 'Australia', region: 'Oceania', test: /\bnbl\b/i },
  { id: 'fiba', name: 'FIBA', country: 'International', region: 'International', test: /fiba|world cup/i },
  { id: 'olympics', name: 'Olympics', country: 'International', region: 'International', test: /olympic/i },
];

/** Same idea for the NFL: one league, two labels. */
const NFL_RULES: Rule[] = [
  { id: 'nfl', name: 'NFL', country: 'United States', region: 'North America', test: /national football league|^nfl\b/i },
];

/** A slug stable enough to key a filter on, for a label no rule matched. */
export function competitionSlug(label: string): string {
  return (
    (label || 'unnamed')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'unnamed'
  );
}

/** Which competition a feed label belongs to. */
export function competitionFor(sport: CentreSport, label: string): CentreCompetition {
  const rules = sport === 'nfl' ? NFL_RULES : BASKETBALL_RULES;
  for (const rule of rules) {
    if (rule.test.test(label || '')) {
      return { id: rule.id, name: rule.name, country: rule.country, region: rule.region };
    }
  }
  // A league the rules do not cover keeps the feed's own name and is grouped as
  // international — the label is real, the grouping is the dashboard's own
  // coarse geography, and both are visible to the reader.
  return { id: competitionSlug(label), name: label || 'Other', country: 'International', region: 'International' };
}

function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function statusOf(status: MatchStatus): CentreGame['status'] {
  if (status === 'live' || status === 'halftime') return 'LIVE';
  if (status === 'final') return 'FINAL';
  return 'UPCOMING';
}

/** A timed score like 84–79 must not print as 0–0 before tip-off. */
function scoreOrNull(score: number, status: CentreGame['status']): number | null {
  return status === 'UPCOMING' ? null : score;
}

function clockOf(match: LiveMatch, status: CentreGame['status']): string {
  if (status === 'FINAL') return 'Final';
  return match.time || match.minute || match.scheduleDate || '—';
}

/**
 * One normalised match as a centre row.
 *
 * `conferenceByTeam` is the NFL's conference map derived from its own standings
 * tables; a team missing from it simply has no conference, and the page's
 * conference filter is only offered when at least one row has one.
 */
export function toCentreGame(
  sport: CentreSport,
  match: LiveMatch,
  conferenceByTeam?: Map<string, string>,
): CentreGame {
  const competition = competitionFor(sport, match.league);
  const status = statusOf(match.status);
  const conference =
    sport === 'nfl' ? conferenceByTeam?.get(match.homeTeam.trim().toLowerCase()) : undefined;

  return {
    id: match.id,
    kickoffAt: match.kickoffAt,
    detailHref: match.espnEventId != null && match.espnLeagueSlug
      ? `${matchUrlPath(sport === "nfl" ? "nfl" : "basketball",match.espnLeagueSlug.split("/").pop() ?? "",String(match.espnEventId),match.homeTeam,match.awayTeam)}?from=center`
      : undefined,
    dateKey: match.kickoffAt ? localDayKey(new Date(match.kickoffAt)) : undefined,
    leagueLogo: match.leagueLogo,
    homeLogo: match.homeLogo,
    awayLogo: match.awayLogo,
    competitionId: competition.id,
    competition: competition.name,
    country: competition.country,
    region: competition.region,
    ...(conference ? { conference } : {}),
    status,
    clock: clockOf(match, status),
    home: match.homeTeam,
    away: match.awayTeam,
    homeCode: match.homeAbbr,
    awayCode: match.awayAbbr,
    homeScore: scoreOrNull(match.homeScore, status),
    awayScore: scoreOrNull(match.awayScore, status),
    venue: match.venue ?? '',
  };
}

/** The competitions actually present on the board, in the page's reading order. */
export function competitionsFrom(games: CentreGame[]): CentreCompetition[] {
  const seen = new Map<string, CentreCompetition>();
  for (const game of games) {
    if (seen.has(game.competitionId)) continue;
    // `competitionFor` is the single source of the name/region, so re-deriving
    // here would be a second rule to keep in step.
    seen.set(game.competitionId, {
      id: game.competitionId,
      name: game.competition,
      logo: game.leagueLogo,
      country: game.country,
      region: game.region ?? (game.country === 'Australia' ? 'Oceania' : game.country === 'United States' ? 'North America' : game.country),
    });
  }
  return [...seen.values()];
}

/** Countries present on the board, home nation first. */
export function countriesFrom(competitions: CentreCompetition[]): string[] {
  const order = ['United States', 'Australia', 'International'];
  const present = [...new Set(competitions.map((competition) => competition.country))];
  return present.sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a.localeCompare(b);
  });
}

/** `.744` — the way a record table writes a win percentage. */
export function formatPct(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1) return '1.000';
  return value.toFixed(3).replace(/^0/, '');
}

/**
 * ESPN's conference tables as the centre's standings.
 *
 * Basketball keeps games behind and drops the tie column; the NFL is the
 * reverse. Both keep points for/against, which the football board prints and
 * the basketball board does not.
 */
export function standingsFrom(groups: ConferenceGroup[] | null | undefined, sport: CentreSport): CentreStandingGroup[] {
  if (!groups?.length) return [];
  return groups.map((group) => ({
    group: group.name,
    rows: group.table.rows.map((row) => ({
      team: row.team,
      code: row.abbr || row.shortName?.slice(0, 3).toUpperCase() || '',
      p: row.played,
      w: row.won,
      ...(sport === 'nfl' ? { l: row.lost, t: row.drawn } : { l: row.lost }),
      pct: formatPct(row.pct ?? (row.played > 0 ? row.won / row.played : 0)),
      ...(sport === 'nfl'
        ? { pf: row.gf, pa: row.ga }
        : { gb: row.gb != null ? row.gb.toFixed(1) : '—' }),
    })),
  }));
}

/** Team → conference, from the NFL's own tables. */
export function conferenceMapFrom(groups: ConferenceGroup[] | null | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const group of groups ?? []) {
    const conference = /afc|american football conference/i.test(group.name) ? 'AFC' : /nfc|national football conference/i.test(group.name) ? 'NFC' : group.name;
    for (const row of group.table.rows) map.set(row.team.trim().toLowerCase(), conference);
  }
  return map;
}

function initials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/**
 * The leaders payload as player cards.
 *
 * The rail prints what the table is on: the category's own label, the value the
 * feed formats, the player's headshot when ESPN ships one, and whether that
 * number is an average or a season total — basketball ranks per game, football
 * by volume, and a card must not call 3,678 passing yards an average.
 */
export function leadersFrom(data: LeadersData | null | undefined, sport: CentreSport): CentreLeader[] {
  if (!data?.players?.length) return [];
  return data.players.map((player: LeaderPlayer) => ({
    name: player.name,
    team: player.team ?? '',
    metric: data.label,
    value: player.display,
    initials: initials(player.name),
    headshot: player.headshot,
    position: player.position,
    valueLabel: sport === 'nfl' ? 'Total' : 'Avg',
  }));
}

/** Headline counts, computed from the rows on screen. */
export function statsFrom(games: CentreGame[], competitions: CentreCompetition[]): CentreStat[] {
  const live = games.filter((game) => game.status === 'LIVE').length;
  const countries = new Set(competitions.map((competition) => competition.country));
  return [
    { label: 'Games on the board', value: String(games.length), foot: 'From the live feed' },
    { label: 'Live now', value: String(live).padStart(2, '0'), foot: 'In play at this refresh' },
    { label: 'Competitions', value: String(competitions.length), foot: 'Present on the board' },
    { label: 'Countries / regions', value: String(countries.size), foot: 'Where those games are played' },
  ];
}

/** `Updated 20:41` — the clock the board was last refreshed. */
export function freshnessLabel(updatedAt: number | null): string {
  if (!updatedAt) return 'Waiting for the feed';
  return new Date(updatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Everything the pages need, from one board read plus the optional tables.
 *
 * Pure, so the mapping can be pinned in tests without a network or a router.
 */
export function centreDataFrom(
  sport: CentreSport,
  matches: LiveMatch[],
  options: {
    groups?: ConferenceGroup[] | null;
    leaders?: LeadersData | null;
    updatedAt?: number | null;
  } = {},
): CentreData {
  const conferenceByTeam = sport === 'nfl' ? conferenceMapFrom(options.groups) : undefined;
  const games = matches.map((match) => toCentreGame(sport, match, conferenceByTeam));
  const competitions = competitionsFrom(games);
  const conferences = [...new Set(games.map((game) => game.conference).filter(Boolean))] as string[];

  return {
    games,
    competitions,
    countries: ['All countries', ...countriesFrom(competitions)],
    regions: [...new Set(competitions.map((competition) => competition.region))],
    conferences,
    standings: standingsFrom(options.groups, sport),
    leaders: leadersFrom(options.leaders, sport),
    stats: statsFrom(games, competitions),
    lastUpdated: freshnessLabel(options.updatedAt ?? null),
  };
}
