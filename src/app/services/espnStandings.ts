// ESPN league tables.
//
// The classic v2 `/standings` endpoint (the site-v2 path returns `{}` for
// soccer) carries full rows — club, record, goals, points — plus the
// qualification-zone note ESPN paints on its own tables ("Champions League",
// "Relegation", …). Cached briefly: tables move on matchdays, not seconds.

import type { EspnLeagueRef } from './espnLeagueMeta';
import { espnApiUrl } from './espnProxy';

export interface StandingRow {
  rank: number;
  team: string;
  shortName: string;
  abbr: string;
  logo?: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  /** Overtime/shootout losses — hockey boards only; absent elsewhere. */
  otl?: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
  /**
   * Win percentage (0–1) when the league publishes one, and games behind the
   * leader. Both are optional because only the North American boards carry
   * them: football and basketball rank by record, soccer ranks by points.
   */
  pct?: number;
  gb?: number;
  zone?: string;
  zoneColor?: string;
}

export interface LeagueTable {
  seasonLabel: string;
  rows: StandingRow[];
}

/** Leagues offered by the standings tabs. Single-group tables only — cup
 *  group stages (UCL etc.) and conference-style leagues (MLS, USL, Liga MX,
 *  and the NHL, whose API splits the table by conference) need a group
 *  picker the UI doesn't have yet, so they're left out. The NCAA hockey
 *  boards answer with a single at-large table at the payload root, on the
 *  same generic standingStats names as soccer (pointsFor/Against = goals,
 *  OTLosses = overtime losses). An offseason board parses to null and the UI
 *  shows its honest "table unavailable" note. */
export const TABLE_LEAGUES: EspnLeagueRef[] = [
  { sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' },
  { sportPath: 'soccer', slug: 'esp.1', label: 'La Liga' },
  { sportPath: 'soccer', slug: 'ger.1', label: 'Bundesliga' },
  { sportPath: 'soccer', slug: 'ita.1', label: 'Serie A' },
  { sportPath: 'soccer', slug: 'fra.1', label: 'Ligue 1' },
  { sportPath: 'soccer', slug: 'eng.2', label: 'Championship' },
  { sportPath: 'soccer', slug: 'esp.2', label: 'La Liga 2' },
  { sportPath: 'soccer', slug: 'ger.2', label: '2. Bundesliga' },
  { sportPath: 'soccer', slug: 'ita.2', label: 'Serie B' },
  { sportPath: 'soccer', slug: 'fra.2', label: 'Ligue 2' },
  { sportPath: 'soccer', slug: 'ned.1', label: 'Eredivisie' },
  { sportPath: 'soccer', slug: 'por.1', label: 'Primeira Liga' },
  { sportPath: 'soccer', slug: 'bel.1', label: 'Belgian Pro League' },
  { sportPath: 'soccer', slug: 'tur.1', label: 'Süper Lig' },
  { sportPath: 'soccer', slug: 'aut.1', label: 'Austrian Bundesliga' },
  { sportPath: 'soccer', slug: 'sco.1', label: 'Scottish Premiership' },
  { sportPath: 'soccer', slug: 'den.1', label: 'Danish Superliga' },
  { sportPath: 'soccer', slug: 'nor.1', label: 'Eliteserien' },
  { sportPath: 'soccer', slug: 'swe.1', label: 'Allsvenskan' },
  { sportPath: 'soccer', slug: 'gre.1', label: 'Greek Super League' },
  { sportPath: 'soccer', slug: 'bra.1', label: 'Brasileirão' },
  { sportPath: 'soccer', slug: 'arg.1', label: 'Liga Profesional' },
  { sportPath: 'soccer', slug: 'jpn.1', label: 'J.League' },
  { sportPath: 'soccer', slug: 'ksa.1', label: 'Saudi Pro League' },
  { sportPath: 'soccer', slug: 'aus.1', label: 'A-League' },
  { sportPath: 'soccer', slug: 'mex.1', label: 'Liga MX' },
  { sportPath: 'hockey', slug: 'mens-college-hockey', label: 'NCAA M Hockey' },
  { sportPath: 'hockey', slug: 'womens-college-hockey', label: 'NCAA W Hockey' },
];

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

interface RawStat {
  name?: unknown;
  value?: unknown;
}

interface RawEntry {
  team?: {
    displayName?: unknown;
    shortDisplayName?: unknown;
    abbreviation?: unknown;
    logos?: Array<{ href?: unknown }>;
  };
  note?: { description?: unknown; color?: unknown };
  stats?: RawStat[];
}

function statMap(stats: RawStat[] | undefined): Map<string, number> {
  // Key case isn't stable across sports — NHL says `otLosses`, college
  // hockey `OTLosses` — so everything is looked up case-insensitively.
  const map = new Map<string, number>();
  for (const s of stats ?? []) {
    const name = text(s?.name).toLowerCase();
    if (name) map.set(name, num(s?.value));
  }
  return map;
}

interface RawGroup {
  abbreviation?: unknown;
  name?: unknown;
  standings?: { entries?: RawEntry[]; seasonDisplayName?: unknown };
}

export function parseTable(data: unknown, fallbackLabel: string): LeagueTable | null {
  const root = data as (RawGroup & { children?: RawGroup[] }) | null;
  // Soccer answers with one child per group stage; college hockey answers
  // with the table at the ROOT (no children[]), so accept either shape.
  const child = root?.children?.[0] ?? root;
  const entries = child?.standings?.entries;
  if (!Array.isArray(entries) || entries.length === 0) return null;

  const rows: StandingRow[] = [];
  for (const entry of entries) {
    const team = entry?.team?.displayName ? text(entry.team.displayName) : '';
    if (!team) continue;
    const stats = statMap(entry?.stats);
    const logos = Array.isArray(entry?.team?.logos) ? entry.team.logos : [];
    const logo = logos.length > 0 ? text(logos[0]?.href) : '';
    rows.push({
      rank: stats.get('rank') ?? rows.length + 1,
      team,
      shortName: text(entry?.team?.shortDisplayName) || team,
      abbr: text(entry?.team?.abbreviation),
      logo: logo || undefined,
      played: stats.get('gamesplayed') ?? 0,
      won: stats.get('wins') ?? 0,
      drawn: stats.get('ties') ?? 0,
      lost: stats.get('losses') ?? 0,
      // Hockey standings add `otLosses` (capitalised differently by sport);
      // the UI renders the D column as 'OT' for hockey refs.
      otl: stats.has('otlosses') ? stats.get('otlosses') : undefined,
      gf: stats.get('pointsfor') ?? 0,
      ga: stats.get('pointsagainst') ?? 0,
      gd: stats.get('pointdifferential') ?? 0,
      points: stats.get('points') ?? 0,
      pct: stats.has('winpercent') ? stats.get('winpercent') : undefined,
      gb: stats.has('gamesbehind') ? stats.get('gamesbehind') : undefined,
      zone: text(entry?.note?.description) || undefined,
      zoneColor: text(entry?.note?.color) || undefined,
    });
  }
  if (rows.length === 0) return null;
  rows.sort((a, b) => a.rank - b.rank);
  return {
    seasonLabel:
      text(child?.standings?.seasonDisplayName) ||
      text(child?.abbreviation) ||
      text(child?.name) ||
      fallbackLabel,
    rows,
  };
}

const TABLE_TTL_MS = 15 * 60 * 1000;

/**
 * How long a failed read is remembered.
 *
 * A table is cached for 15 minutes, but a *failure* must not be: caching `null`
 * meant one dropped request left the page saying "table unavailable" until a
 * reload, and a reload during the same outage re-failed and re-cached. The same
 * mistake was fixed in `espnTeams`/`espnLeagueMeta`; this is the third copy.
 * Thirty seconds is long enough to collapse a burst of callers, short enough
 * that the next attempt is genuinely a new one.
 */
const FAILURE_TTL_MS = 30_000;

const tableCache = new Map<string, { at: number; table: LeagueTable }>();
const groupCache = new Map<string, { at: number; groups: ConferenceGroup[] }>();
/** key → when the last attempt failed. Never holds a result, only a timestamp. */
const failedAt = new Map<string, number>();

export function clearStandingsCache(): void {
  tableCache.clear();
  groupCache.clear();
  failedAt.clear();
}

/** True while a recent failure still applies; forgets the mark once it expires. */
function recentFailure(key: string): boolean {
  const at = failedAt.get(key);
  if (at === undefined) return false;
  if (Date.now() - at >= FAILURE_TTL_MS) {
    failedAt.delete(key);
    return false;
  }
  return true;
}

/** One attempt at a standings payload, shared by both readers. */
async function readStandingsPayload(key: string, force = false): Promise<unknown | null> {
  // `force` is the visitor asking again ("Try again"): the 30s backoff exists to
  // collapse a burst of callers, not to refuse a deliberate retry.
  if (!force && recentFailure(key)) return null;
  try {
    const res = await fetch(espnApiUrl(`v2/sports/${key}/standings`));
    if (!res.ok) throw new Error(`standings ${key}: HTTP ${res.status}`);
    return await res.json();
  } catch {
    // Remember the failure briefly so a burst of callers does not hammer a
    // struggling upstream — but never remember it as an answer.
    failedAt.set(key, Date.now());
    return null;
  }
}

export async function fetchLeagueTable(ref: EspnLeagueRef): Promise<LeagueTable | null> {
  const key = `${ref.sportPath}/${ref.slug}`;
  const cached = tableCache.get(key);
  if (cached && Date.now() - cached.at < TABLE_TTL_MS) return cached.table;
  const payload = await readStandingsPayload(key);
  if (payload === null) return null;
  const table = parseTable(payload, ref.label);
  if (!table) return null;
  tableCache.set(key, { at: Date.now(), table });
  return table;
}

/** Conference-split leagues (roadmap 2.3). Kept apart from TABLE_LEAGUES so the
 *  single-table parser, which reads children[0] for soccer group stages, is
 *  never asked to pick a conference. */
export const CONFERENCE_TABLE_LEAGUES: EspnLeagueRef[] = [
  { sportPath: 'basketball', slug: 'nba', label: 'NBA' },
];

export interface ConferenceGroup {
  /** ESPN's conference name, e.g. "Eastern Conference". */
  name: string;
  table: LeagueTable;
}

export interface ConferenceTables {
  groups: ConferenceGroup[];
}

/** One table per conference child. Returns null unless at least two conferences
 *  parse, so a single-table answer is never mistaken for a conference board. */
export function parseConferenceTables(data: unknown, fallbackLabel: string): ConferenceTables | null {
  const root = data as (RawGroup & { children?: RawGroup[] }) | null;
  const children: RawGroup[] = Array.isArray(root?.children) ? root.children : [];
  const groups: ConferenceGroup[] = [];
  for (const child of children) {
    const table = parseTable(child, fallbackLabel);
    if (!table) continue;
    const name = text(child?.name) || text(child?.abbreviation) || fallbackLabel;
    groups.push({ name, table });
  }
  return groups.length >= 2 ? { groups } : null;
}

const conferenceCache = new Map<string, { at: number; tables: ConferenceTables }>();

export function clearConferenceCache(): void {
  conferenceCache.clear();
  failedAt.clear();
}

export async function fetchConferenceTables(ref: EspnLeagueRef): Promise<ConferenceTables | null> {
  const key = `${ref.sportPath}/${ref.slug}`;
  const cached = conferenceCache.get(key);
  if (cached && Date.now() - cached.at < TABLE_TTL_MS) return cached.tables;
  const payload = await readStandingsPayload(key);
  if (payload === null) return null;
  const tables = parseConferenceTables(payload, ref.label);
  if (!tables) return null;
  conferenceCache.set(key, { at: Date.now(), tables });
  return tables;
}

/* ── League tables in whatever shape the league publishes ─────────────────── */

/** Conference name from the payload, falling back to the league's own label. */
function groupName(group: RawGroup, fallback: string): string {
  return text(group?.name) || text(group?.abbreviation) || fallback;
}

/**
 * Order rows the way a record table orders them — win percentage, then wins,
 * then point differential — and renumber the ranks.
 *
 * Only used when a league publishes divisions *and* no conference table, so
 * the ranks a division hands out (1–4, four times over) cannot leak into one
 * list as four rows ranked first. The order itself is computed from the
 * records the feed sent; nothing is invented.
 */
export function rankByRecord(rows: StandingRow[]): StandingRow[] {
  const pct = (row: StandingRow) => row.pct ?? winPct(row);
  return [...rows]
    .sort(
      (a, b) =>
        pct(b) - pct(a) ||
        b.won - a.won ||
        b.gd - a.gd ||
        a.team.localeCompare(b.team),
    )
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

/** Win percentage from a record, for leagues that do not publish one. */
export function winPct(row: Pick<StandingRow, 'won' | 'lost' | 'drawn'>): number {
  const played = row.won + row.lost + row.drawn;
  return played > 0 ? row.won / played : 0;
}

/**
 * A league's table in whatever shape it actually has.
 *
 *   • conferences — the NBA and NFL split their board (Eastern/Western,
 *     AFC/NFC) and the feed names the groups, so they come from the payload;
 *   • a single table — the WNBA, and any league whose payload is one list
 *     under the root;
 *   • divisions only — when a conference carries no table of its own but its
 *     divisions do, the divisions are merged into one list per conference.
 *
 * Returns null when there is no table to read, so the caller can say so
 * instead of rendering an empty frame.
 */
export function parseGroups(data: unknown, fallbackLabel: string): ConferenceGroup[] | null {
  const root = data as (RawGroup & { children?: RawGroup[] }) | null;
  const children = Array.isArray(root?.children) ? root.children : [];

  const groups: ConferenceGroup[] = [];
  for (const child of children) {
    // A conference with its own table answers directly (the NBA, and most
    // soccer group stages). `parseTable` is handed only this child's
    // `standings`, because its group-stage fallback would otherwise reach into
    // a division and report one division as the whole conference.
    const own = child?.standings ? parseTable({ standings: child.standings }, fallbackLabel) : null;
    if (own) {
      groups.push({ name: groupName(child, fallbackLabel), table: own });
      continue;
    }

    // A conference with no table but divisions that have one (the NFL).
    const divisions = (child as RawGroup & { children?: RawGroup[] }).children;
    if (!Array.isArray(divisions) || divisions.length === 0) continue;
    const rows: StandingRow[] = [];
    for (const division of divisions) {
      const table = parseTable(division, fallbackLabel);
      if (table) rows.push(...table.rows);
    }
    if (rows.length === 0) continue;
    groups.push({
      name: groupName(child, fallbackLabel),
      table: { seasonLabel: fallbackLabel, rows: rankByRecord(rows) },
    });
  }

  if (groups.length >= 2) return groups;

  // One table: the WNBA, a single-division league, or a root-level payload.
  const single = parseTable(data, fallbackLabel);
  return single ? [{ name: fallbackLabel, table: single }] : null;
}

export async function fetchLeagueGroups(
  ref: EspnLeagueRef,
  options: { force?: boolean } = {},
): Promise<ConferenceGroup[] | null> {
  const key = `${ref.sportPath}/${ref.slug}`;
  const cached = groupCache.get(key);
  if (cached && Date.now() - cached.at < TABLE_TTL_MS) return cached.groups;
  const payload = await readStandingsPayload(key, options.force);
  if (payload === null) return null;
  const groups = parseGroups(payload, ref.label);
  if (!groups) return null;
  groupCache.set(key, { at: Date.now(), groups });
  return groups;
}
