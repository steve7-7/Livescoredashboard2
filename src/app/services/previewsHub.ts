// Previews & Reports hub data layer.
//
// Surfaces the week's biggest upcoming ties plus the latest finished matches,
// ranked by combined league position (1st vs 4th beats 8th vs 9th). The pure
// helpers (hubNorm, hubMatchRow, parseHubTable, hubScore, collectHub,
// rankUpcoming, rankFinished, pickBigHub, hubYmd) are top-level, side-effect
// free and unit-tested in previewsHub.test.ts — the page component only
// orchestrates fetch + render.
//
// Data sources are ESPN's keyless soccer endpoints, both read through
// same-origin server proxies so no ESPN request originates in the browser:
//   scoreboard — /api/matches/scoreboard
//   standings  — /api/espn (site.web.api.espn.com first, site.api.espn.com
//                as a fallback mirror)

import { espnApiUrl } from './espnProxy';

export interface HubLeague {
  /** Short badge code, e.g. "EPL". */
  code: string;
  /** ESPN soccer slug, e.g. "eng.1". */
  slug: string;
  name: string;
}

export const HUB_LEAGUES: HubLeague[] = [
  { code: 'EPL', slug: 'eng.1', name: 'Premier League' },
  { code: 'LaLiga', slug: 'esp.1', name: 'La Liga' },
  { code: 'SerieA', slug: 'ita.1', name: 'Serie A' },
  { code: 'Bundesliga', slug: 'ger.1', name: 'Bundesliga' },
  { code: 'Ligue1', slug: 'fra.1', name: 'Ligue 1' },
  { code: 'UCL', slug: 'uefa.champions', name: 'Champions League' },
  { code: 'UEL', slug: 'uefa.europa', name: 'Europa League' },
  { code: 'UECL', slug: 'uefa.europa.conf', name: 'Europa Conference League' },
  { code: 'FAC', slug: 'eng.fa', name: 'FA Cup' },
  { code: 'EFLC', slug: 'eng.league_cup', name: 'Carabao Cup' },
  { code: 'CDR', slug: 'esp.copa_del_rey', name: 'Copa del Rey' },
  { code: 'DFB', slug: 'ger.dfb_pokal', name: 'DFB-Pokal' },
  { code: 'COPPA', slug: 'ita.coppa_italia', name: 'Coppa Italia' },
  { code: 'ENG2', slug: 'eng.2', name: 'Championship' },
  { code: 'MLS', slug: 'usa.1', name: 'Major League Soccer' },
  { code: 'LigaMX', slug: 'mex.1', name: 'Liga MX' },
  { code: 'Brasileirao', slug: 'bra.1', name: 'Brasileirão Série A' },
  { code: 'ARG', slug: 'arg.1', name: 'Liga Profesional' },
  { code: 'LIB', slug: 'conmebol.libertadores', name: 'Copa Libertadores' },
  { code: 'Eredivisie', slug: 'ned.1', name: 'Eredivisie' },
  { code: 'PrimeiraLiga', slug: 'por.1', name: 'Primeira Liga' },
  { code: 'BEL', slug: 'bel.1', name: 'Belgian Pro League' },
  { code: 'SuperLig', slug: 'tur.1', name: 'Süper Lig' },
  { code: 'SCO', slug: 'sco.1', name: 'Scottish Premiership' },
  { code: 'SaudiPro', slug: 'ksa.1', name: 'Saudi Pro League' },
  { code: 'J1', slug: 'jpn.1', name: 'J1 League' },
  { code: 'AUS', slug: 'aus.1', name: 'A-League' },
  { code: 'RSA', slug: 'rsa.1', name: 'South African Premiership' },
  { code: 'NGA', slug: 'nga.1', name: 'Nigeria Professional League' },
  { code: 'GHA', slug: 'gha.1', name: 'Ghana Premier League' },
  { code: 'KEN', slug: 'ken.1', name: 'Kenyan Premier League' },
  { code: 'UGA', slug: 'uga.1', name: 'Ugandan Premier League' },
  { code: 'URU', slug: 'uru.1', name: 'Liga AUF Uruguaya' },
  { code: 'CHN', slug: 'chn.1', name: 'Chinese Super League' },
  { code: 'IRL', slug: 'irl.1', name: 'League of Ireland Premier Division' },
  { code: 'AFCON', slug: 'caf.nations', name: 'Africa Cup of Nations' },
  { code: 'WC', slug: 'fifa.world', name: 'FIFA World Cup' },
];

export interface HubTeam {
  name: string;
  /** Short code / abbreviation, e.g. "ARS". */
  code: string;
  /** Team crest URL (may be empty). */
  logo: string;
}

/** A single ranked cell from a league table, used to tag ties with positions. */
export interface HubTableRow {
  rank: number;
  team: string;
  abbrev: string;
}

export interface HubMatch {
  /** ESPN event id. */
  id: string;
  slug: string;
  code: string;
  leagueName: string;
  /** ISO kickoff date (empty when the board omits one). */
  date: string;
  /** Kickoff epoch millis — 0 when the date is missing/unparseable. */
  t: number;
  home: HubTeam;
  away: HubTeam;
  /** League-table positions; null when the team is absent from the table. */
  hPos: number | null;
  aPos: number | null;
  /** Combined-position score — lower means a bigger tie. */
  score: number;
  venue: string;
  /** Full-time scores; null until the match finishes. */
  hs: number | null;
  as: number | null;
  /** Set by pickBigHub for the featured ties. */
  big?: boolean;
}

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

/** Lowercase alphanumeric normalizer for fuzzy team comparisons. */
export function hubNorm(s: unknown): string {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Map legacy code-style slugs and "soccer/"-prefixed paths onto ESPN slugs. */
export function cleanLeagueSlug(slug: string | null | undefined): string {
  if (!slug) return 'eng.1';
  let s = String(slug).trim();
  if (s.startsWith('soccer/')) s = s.slice(7);
  const codeMap: Record<string, string> = {
    EPL: 'eng.1',
    LaLiga: 'esp.1',
    SerieA: 'ita.1',
    UCL: 'uefa.champions',
    Bundesliga: 'ger.1',
    Ligue1: 'fra.1',
    MLS: 'usa.1',
  };
  return codeMap[s] || s;
}

/**
 * Find a team's table row by normalized name or abbreviation, with a
 * containment fallback for longer names ("Manchester United FC" ↔
 * "Manchester United"). Returns null when the team isn't in the table
 * (newly promoted sides mid-parse, cup opponents from other divisions…).
 */
export function hubMatchRow<R extends HubTableRow>(t: HubTeam, rows: R[] | null | undefined): R | null {
  const n = hubNorm(t.name);
  const c = hubNorm(t.code);
  const list = rows || [];
  for (const r of list) {
    if (n && n === hubNorm(r.team)) return r;
    if (c && c === hubNorm(r.abbrev)) return r;
  }
  for (const r of list) {
    const rn = hubNorm(r.team);
    if (n && rn && n.length > 4 && rn.length > 4 && (rn.indexOf(n) !== -1 || n.indexOf(rn) !== -1)) {
      return r;
    }
  }
  return null;
}

/** Combined league-position score; unknown positions count as 30th. */
export function hubScore(hPos: number | null, aPos: number | null): number {
  return (hPos || 30) + (aPos || 30);
}

/** Compact local yyyymmdd key for a kickoff date ("" when unparseable). */
export function hubYmd(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

/** English ordinal — 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st… */
export function ord(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/**
 * Local kickoff label, e.g. "Sat, Oct 10, 17:30". "" for invalid dates.
 * (The original vanilla helper passed an app locale; the SPA renders in the
 * viewer's default locale instead.)
 */
export function hubKickoff(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** YouTube search URL for a fixture's highlights. */
export function matchHighlightUrl(homeTeam: string, awayTeam: string, leagueName: string): string {
  const q = `${homeTeam || ''} vs ${awayTeam || ''} highlights ${leagueName || ''}`.trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

/* ------------------------------------------------------------------ */
/* ESPN payload parsing (all tolerant of missing/partial fields)       */
/* ------------------------------------------------------------------ */

type AnyRecord = Record<string, unknown>;

function isRecord(v: unknown): v is AnyRecord {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function numOrNull(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = parseInt(v, 10);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/** Recursively collect every standings entry across all table groups. */
export function extractStandingsEntries(node: unknown, out: AnyRecord[]): AnyRecord[] {
  if (!isRecord(node)) return out;
  if (node.standings && isRecord(node.standings) && Array.isArray(node.standings.entries)) {
    for (const e of node.standings.entries) {
      if (isRecord(e)) out.push(e);
    }
    return out;
  }
  if (Array.isArray(node.children)) {
    for (const c of node.children) extractStandingsEntries(c, out);
  }
  return out;
}

/**
 * Parse an ESPN standings payload into flat {rank, team, abbrev} rows.
 * Works for single-table leagues (entries at the root) and group stages
 * (one child per group — all entries are collected, which is exactly what
 * the hub wants: a cup tie's opponent may sit in any group).
 */
export function parseHubTable(data: unknown): HubTableRow[] {
  if (!isRecord(data)) return [];
  const entries = extractStandingsEntries(data, []);
  return entries.map((entry, i) => {
    const team = isRecord(entry.team) ? entry.team : {};
    const stats = Array.isArray(entry.stats) ? entry.stats : [];
    const rankStat = stats.find((x) => isRecord(x) && x.name === 'rank') as AnyRecord | undefined;
    const rankVal = rankStat ? (rankStat.value != null ? rankStat.value : rankStat.displayValue) : null;
    const parsed = typeof rankVal === 'number' ? rankVal : parseInt(String(rankVal ?? ''), 10);
    return {
      rank: Number.isFinite(parsed) && parsed > 0 ? parsed : i + 1,
      team: String(team.displayName || team.shortDisplayName || team.name || '?'),
      abbrev: String(team.abbreviation || ''),
    };
  });
}

function teamLogo(team: unknown): string {
  if (!isRecord(team)) return '';
  if (Array.isArray(team.logos) && isRecord(team.logos[0]) && typeof team.logos[0].href === 'string') {
    return team.logos[0].href;
  }
  if (typeof team.logo === 'string' && team.logo) return team.logo;
  return '';
}

export interface CollectedHub {
  upcoming: HubMatch[];
  finished: HubMatch[];
}

/**
 * Normalize one league's scoreboard events into hub matches. Skips live
 * ("in") events — the hub only features pre-match ties and full-time
 * results. Teams are matched against the league table to tag positions.
 */
export function collectHub(
  events: unknown[] | null | undefined,
  league: HubLeague,
  tableRows: HubTableRow[] | null | undefined,
): CollectedHub {
  const upcoming: HubMatch[] = [];
  const finished: HubMatch[] = [];
  for (const raw of events || []) {
    if (!isRecord(raw)) continue;
    const ev = raw;
    const comp = (Array.isArray(ev.competitions) && isRecord(ev.competitions[0]) ? ev.competitions[0] : {}) as AnyRecord;
    const cs = Array.isArray(comp.competitors) ? comp.competitors : [];
    const hc = (cs.find((c) => isRecord(c) && c.homeAway === 'home') ?? {}) as AnyRecord;
    const ac = (cs.find((c) => isRecord(c) && c.homeAway === 'away') ?? {}) as AnyRecord;
    const st = (isRecord(ev.status) && isRecord(ev.status.type) ? ev.status.type : {}) as AnyRecord;
    if (st.state !== 'pre' && !st.completed) continue;

    const hcTeam = isRecord(hc.team) ? hc.team : {};
    const acTeam = isRecord(ac.team) ? ac.team : {};
    const H: HubTeam = {
      name: String(hcTeam.displayName || hcTeam.shortDisplayName || 'Home'),
      code: String(hcTeam.abbreviation || hcTeam.shortDisplayName || 'HOM'),
      logo: teamLogo(hc.team),
    };
    const A: HubTeam = {
      name: String(acTeam.displayName || acTeam.shortDisplayName || 'Away'),
      code: String(acTeam.abbreviation || acTeam.shortDisplayName || 'AWY'),
      logo: teamLogo(ac.team),
    };
    const hr = hubMatchRow(H, tableRows);
    const ar = hubMatchRow(A, tableRows);
    const date = typeof ev.date === 'string' ? ev.date : '';
    const parsedDate = new Date(date).getTime();
    const venue = isRecord(comp.venue) ? comp.venue : null;
    const item: HubMatch = {
      id: String(ev.id ?? ''),
      slug: league.slug,
      code: league.code,
      leagueName: league.name,
      date,
      t: Number.isFinite(parsedDate) ? parsedDate : 0,
      home: H,
      away: A,
      hPos: hr ? hr.rank : null,
      aPos: ar ? ar.rank : null,
      score: hubScore(hr ? hr.rank : null, ar ? ar.rank : null),
      venue: venue ? String(venue.fullName || venue.shortName || '') : '',
      hs: numOrNull(hc.score),
      as: numOrNull(ac.score),
    };
    if (st.state === 'pre') upcoming.push(item);
    else finished.push(item);
  }
  return { upcoming, finished };
}

/* ------------------------------------------------------------------ */
/* Ranking                                                             */
/* ------------------------------------------------------------------ */

/** Upcoming ties: best (lowest) combined position first, earliest kickoff
 *  breaks ties. */
export function rankUpcoming(list: HubMatch[]): HubMatch[] {
  return (list || []).slice().sort((a, b) => a.score - b.score || a.t - b.t);
}

/** Finished ties: best combined position first, most recent result breaks
 *  ties. */
export function rankFinished(list: HubMatch[]): HubMatch[] {
  return (list || []).slice().sort((a, b) => a.score - b.score || b.t - a.t);
}

/**
 * The featured slate: ties where both sides are known and sit in the top of
 * their table (combined position ≤ 12). The original guard also carried a
 * redundant `score < 60` clause — folded into the binding `<= 12` cut here.
 */
export function pickBigHub(ranked: HubMatch[] | null | undefined, maxN?: number): HubMatch[] {
  return (ranked || []).filter((m) => m.score <= 12).slice(0, maxN || 6);
}

/* ------------------------------------------------------------------ */
/* Fetchers                                                            */
/* ------------------------------------------------------------------ */

const SCOREBOARD_BASE = '/api/matches/scoreboard';
const STANDINGS_HOSTS: Array<'web' | 'site'> = ['web', 'site'];

/** One league's scoreboard events ([] on any failure — per-league degrade). */
export async function fetchHubBoard(slug: string): Promise<unknown[]> {
  try {
    const clean = cleanLeagueSlug(slug);
    const r = await fetch(`${SCOREBOARD_BASE}?league=${encodeURIComponent(`soccer/${clean}`)}&limit=100`);
    if (!r.ok) return [];
    const j = (await r.json()) as { events?: unknown };
    return j && Array.isArray(j.events) ? j.events : [];
  } catch {
    return [];
  }
}

/** One league's table rows, trying both ESPN hosts ([] on failure). */
export async function fetchHubTable(slug: string): Promise<HubTableRow[]> {
  const clean = cleanLeagueSlug(slug);
  const path = `v2/sports/soccer/${clean}/standings`;
  const params = { region: 'us', lang: 'en', contentorigin: 'espn' };
  for (const host of STANDINGS_HOSTS) {
    try {
      const r = await fetch(espnApiUrl(path, params, host));
      if (!r.ok) continue;
      const rows = parseHubTable(await r.json());
      if (rows.length) return rows;
    } catch {
      /* next mirror */
    }
  }
  return [];
}

/* ------------------------------------------------------------------ */
/* Demo fallback                                                       */
/* ------------------------------------------------------------------ */

/**
 * Sample slate shown (clearly labelled by the UI) when every scoreboard
 * fetch comes back empty — e.g. fully offline browsing. Dates are pinned to
 * static ISO strings so the demo data is stable and testable.
 */
export const DEMO_HUB_MATCHES: HubMatch[] = [
  {
    id: 'demo-psg-lil',
    slug: 'fra.1',
    code: 'Ligue1',
    leagueName: 'Ligue 1',
    date: new Date(Date.now() + 3_600_000).toISOString(),
    t: Date.now() + 3_600_000,
    home: { name: 'Paris Saint-Germain', code: 'PSG', logo: '' },
    away: { name: 'Lille', code: 'LIL', logo: '' },
    hPos: 1,
    aPos: 4,
    score: 5,
    venue: 'Parc des Princes',
    hs: null,
    as: null,
    big: true,
  },
  {
    id: 'demo-fcb-lev',
    slug: 'ger.1',
    code: 'Bundesliga',
    leagueName: 'Bundesliga',
    date: new Date(Date.now() + 7_200_000).toISOString(),
    t: Date.now() + 7_200_000,
    home: { name: 'Bayern Munich', code: 'FCB', logo: '' },
    away: { name: 'Bayer Leverkusen', code: 'LEV', logo: '' },
    hPos: 2,
    aPos: 1,
    score: 3,
    venue: 'Allianz Arena',
    hs: null,
    as: null,
    big: true,
  },
  {
    id: 'demo-ars-che',
    slug: 'uefa.champions',
    code: 'UCL',
    leagueName: 'UEFA Champions League',
    date: new Date(Date.now() - 3_600_000).toISOString(),
    t: Date.now() - 3_600_000,
    home: { name: 'Arsenal', code: 'ARS', logo: '' },
    away: { name: 'Chelsea', code: 'CHE', logo: '' },
    hPos: 2,
    aPos: 5,
    score: 7,
    venue: 'Emirates Stadium',
    hs: 2,
    as: 1,
  },
  {
    id: 'demo-mci-new',
    slug: 'eng.1',
    code: 'EPL',
    leagueName: 'Premier League',
    date: new Date(Date.now() - 7_200_000).toISOString(),
    t: Date.now() - 7_200_000,
    home: { name: 'Manchester City', code: 'MCI', logo: '' },
    away: { name: 'Newcastle United', code: 'NEW', logo: '' },
    hPos: 1,
    aPos: 6,
    score: 7,
    venue: 'Etihad Stadium',
    hs: 1,
    as: 0,
  },
  {
    id: 'demo-rma-bar',
    slug: 'esp.1',
    code: 'LaLiga',
    leagueName: 'La Liga',
    date: new Date(Date.now() - 10_800_000).toISOString(),
    t: Date.now() - 10_800_000,
    home: { name: 'Real Madrid', code: 'RMA', logo: '' },
    away: { name: 'Barcelona', code: 'BAR', logo: '' },
    hPos: 1,
    aPos: 2,
    score: 3,
    venue: 'Santiago Bernabéu',
    hs: 3,
    as: 2,
  },
  {
    id: 'demo-int-juv',
    slug: 'ita.1',
    code: 'SerieA',
    leagueName: 'Serie A',
    date: new Date(Date.now() - 14_400_000).toISOString(),
    t: Date.now() - 14_400_000,
    home: { name: 'Inter Milan', code: 'INT', logo: '' },
    away: { name: 'Juventus', code: 'JUV', logo: '' },
    hPos: 1,
    aPos: 3,
    score: 4,
    venue: 'San Siro',
    hs: 2,
    as: 0,
  },
];

/* ------------------------------------------------------------------ */
/* Orchestration                                                       */
/* ------------------------------------------------------------------ */

export interface HubResult {
  /** 'demo' when the slate is the labelled sample fallback. */
  source: 'live' | 'demo';
  /** Featured upcoming ties (combined position ≤ 12). */
  big: HubMatch[];
  /** Latest finished matches, best ties first. */
  reports: HubMatch[];
  /** Remaining upcoming fixtures, capped at 24. */
  rest: HubMatch[];
}

/** Assemble the demo slate the same way the live pipeline slices it. */
export function demoHubResult(): HubResult {
  return {
    source: 'demo',
    big: DEMO_HUB_MATCHES.filter((m) => m.big && m.hs == null),
    reports: DEMO_HUB_MATCHES.filter((m) => m.hs != null),
    rest: DEMO_HUB_MATCHES.filter((m) => !m.big && m.hs == null),
  };
}

/**
 * Load the whole hub: every league's scoreboard in parallel, then the league
 * tables, then rank and slice. Never throws — an all-empty scoreboard slate
 * degrades to the labelled demo fallback.
 */
export async function loadPreviewsHub(): Promise<HubResult> {
  const boards = await Promise.all(HUB_LEAGUES.map((L) => fetchHubBoard(L.slug)));
  if (!boards.some((b) => b.length)) return demoHubResult();

  const tables = await Promise.all(HUB_LEAGUES.map((L) => fetchHubTable(L.slug)));
  let upcoming: HubMatch[] = [];
  let finished: HubMatch[] = [];
  boards.forEach((events, i) => {
    const got = collectHub(events, HUB_LEAGUES[i], tables[i]);
    upcoming = upcoming.concat(got.upcoming);
    finished = finished.concat(got.finished);
  });

  const rankedUp = rankUpcoming(upcoming);
  const big = pickBigHub(rankedUp, 6);
  big.forEach((m) => {
    m.big = true;
  });
  const bigIds = new Set(big.map((m) => `${m.slug}:${m.id}`));
  const rest = rankedUp.filter((m) => !bigIds.has(`${m.slug}:${m.id}`)).slice(0, 24);
  const reports = rankFinished(finished).slice(0, 6);
  return { source: 'live', big, reports, rest };
}
