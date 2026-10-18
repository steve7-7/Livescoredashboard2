// Match preview — an original, auto-generated preview for one fixture, shown
// on `/previews/:league/:eventId`. Ported from the standalone preview.js:
//
//   • the narrative is deterministic (the same fixture always reads the same),
//   • the verdict is a stats-based lean built from league position and form,
//   • every number comes from ESPN, read through same-origin proxies.
//
// Pure helpers are top-level and side-effect free so they can be unit-tested
// (matchPreview.test.ts). The fetchers only call `/api/espn` and
// `/api/matches/scoreboard`-style proxies, never `*.espn.com`, so no ESPN
// request originates in the browser (see AGENTS.md, "ESPN transport").

import { mapOdds, priceToDecimal, type MappedOdds } from '../../../shared/espnOdds';
import { espnApiUrl } from './espnProxy';
import {
  HUB_LEAGUES,
  cleanLeagueSlug,
  extractStandingsEntries,
  hubMatchRow,
  hubNorm,
  ord,
} from './previewsHub';

type AnyRecord = Record<string, unknown>;

function isRecord(v: unknown): v is AnyRecord {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
/** Narrow to a record, or an empty one, so optional chains stay readable. */
function rec(v: unknown): AnyRecord {
  return isRecord(v) ? v : {};
}
function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export interface PreviewTeam {
  name: string;
  /** Short code, e.g. "ARS". */
  code: string;
  logo: string;
}

export interface PreviewScorer {
  name: string;
  goals: number;
}

/** Decimal prices for one fixture. Totals and BTTS are optional extras. */
export interface MatchPreviewOdds extends MappedOdds {
  bttsYes: number | null;
  bttsNo: number | null;
}

/** One ESPN fixture, reduced to what the preview reads. */
export interface PreviewEvent {
  id: string;
  /** ISO kickoff, or '' when ESPN omits it. */
  date: string;
  venue: string;
  city: string;
  state: 'pre' | 'in' | 'post';
  home: PreviewTeam;
  away: PreviewTeam;
  homeScore: string;
  awayScore: string;
  homeScorer: PreviewScorer | null;
  awayScorer: PreviewScorer | null;
  odds: MatchPreviewOdds | null;
}

/** One standings row with the stats the comparison table needs. */
export interface PreviewTableRow {
  rank: number;
  team: string;
  abbrev: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  pts: number;
}

/** One finished game from a team's recent form (newest first). */
export interface FormGame {
  res: 'W' | 'D' | 'L';
  gf: number;
  ga: number;
  opp: string;
  oppName: string;
  /** Whether the team in question was at home for this game. */
  ha: 'H' | 'A';
  date: string;
  t: number;
}

export interface PreviewSide extends PreviewTeam {
  pos: number | null;
  pts: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  form: FormGame[];
  scorer: PreviewScorer | null;
}

export interface PreviewVerdict {
  pick: string;
  confidence: string;
  reason: string;
}

export interface PreviewCopy {
  headline: string;
  standfirst: string;
  paragraphs: string[];
  verdict: PreviewVerdict;
}

export interface PreviewModel extends PreviewCopy {
  home: PreviewSide;
  away: PreviewSide;
  odds: MatchPreviewOdds | null;
  favourite: 'H' | 'D' | 'A' | null;
  venue: string;
  city: string;
  kickoff: string;
}

/* ------------------------------------------------------------------ */
/* Small pure helpers                                                  */
/* ------------------------------------------------------------------ */

/** Deterministic string hash (same input → same output, always). */
export function hashStr(s: unknown): number {
  let h = 0;
  const str = String(s == null ? '' : s);
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/** Pick one of `arr` from a seed, so copy varies between fixtures but never between reloads. */
export function pickSeeded<T>(options: T[], seed: string): T {
  return options[hashStr(seed) % options.length];
}

export function formPoints(form: FormGame[], n = 5): number {
  return form.slice(0, n).reduce((s, g) => s + (g.res === 'W' ? 3 : g.res === 'D' ? 1 : 0), 0);
}

export function summarizeForm(form: FormGame[]): string {
  if (!form.length) return 'no recent results on record';
  const last5 = form.slice(0, 5);
  const w = last5.filter((g) => g.res === 'W').length;
  const d = last5.filter((g) => g.res === 'D').length;
  const l = last5.filter((g) => g.res === 'L').length;
  const n = last5.length;
  const tally = `W${w} D${d} L${l}`;
  if (l === 0) return n >= 5 ? `unbeaten in five (${tally})` : `unbeaten in ${n} (${tally})`;
  if (w === 0) return `winless in ${n} (${tally})`;
  return `${tally} in their last ${n}`;
}

/** Shortest decimal price wins — H, D or A — or null when no usable price exists. */
export function oddsFavourite(odds: { home: number | null; draw: number | null; away: number | null } | null): 'H' | 'D' | 'A' | null {
  if (!odds) return null;
  const lines: Array<['H' | 'D' | 'A', number | null]> = [
    ['H', odds.home],
    ['D', odds.draw],
    ['A', odds.away],
  ];
  let best: 'H' | 'D' | 'A' | null = null;
  let bestVal = 0;
  for (const [key, value] of lines) {
    if (value == null || !Number.isFinite(value)) continue;
    if (best === null || value < bestVal) {
      best = key;
      bestVal = value;
    }
  }
  return best;
}

/** "in 3 hours", "in 1 day", or "kicking off soon" once the kickoff has passed. */
export function countdownText(iso: string, nowMs: number): string {
  const ms = new Date(iso).getTime() - nowMs;
  if (Number.isNaN(ms) || ms <= 0) return 'kicking off soon';
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `in ${mins} minute${mins === 1 ? '' : 's'}`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `in ${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.floor(hours / 24);
  return `in ${days} day${days === 1 ? '' : 's'}`;
}

/** Display name for a league slug; falls back to "Football" for leagues outside the hub list. */
export function previewLeagueName(slug: string): string {
  const clean = cleanLeagueSlug(slug);
  return HUB_LEAGUES.find((l) => l.slug === clean)?.name ?? 'Football';
}

/**
 * Local yyyymmdd keys for the most recent `sats` Saturdays and `weds`
 * Wednesdays before `fromDate` — the days a league's recent results most
 * likely sit on. Used to build the form window.
 */
export function lastFormDates(fromDate: Date, sats: number, weds: number): string[] {
  const p = (n: number) => String(n).padStart(2, '0');
  const ymd = (d: Date) => `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  const out: string[] = [];
  const d = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  d.setDate(d.getDate() - 1);
  let s = 0;
  let w = 0;
  let guard = 0;
  while ((s < sats || w < weds) && guard++ < 150) {
    const day = d.getDay();
    if (day === 6 && s < sats) {
      out.push(ymd(d));
      s++;
    } else if (day === 3 && w < weds) {
      out.push(ymd(d));
      w++;
    }
    d.setDate(d.getDate() - 1);
  }
  return out;
}

/** The yyyymmdd day plus the day either side (ESPN's board is UTC-dated). [] when invalid. */
export function dateWindow(ymdKey: string): string[] {
  if (!/^\d{8}$/.test(ymdKey)) return [];
  const y = Number(ymdKey.slice(0, 4));
  const m = Number(ymdKey.slice(4, 6)) - 1;
  const d = Number(ymdKey.slice(6, 8));
  const p = (n: number) => String(n).padStart(2, '0');
  const fmt = (dt: Date) => `${dt.getUTCFullYear()}${p(dt.getUTCMonth() + 1)}${p(dt.getUTCDate())}`;
  return [ymdKey, fmt(new Date(Date.UTC(y, m, d - 1))), fmt(new Date(Date.UTC(y, m, d + 1)))];
}

/* ------------------------------------------------------------------ */
/* ESPN payload parsing                                                */
/* ------------------------------------------------------------------ */

function teamLogo(team: AnyRecord): string {
  const first = rec(arr(team.logos)[0]);
  if (typeof first.href === 'string' && first.href) return first.href;
  return str(team.logo);
}

function teamOf(c: AnyRecord, nameFallback: string, codeFallback: string): PreviewTeam {
  const team = rec(c.team);
  return {
    name: str(team.displayName) || str(team.shortDisplayName) || nameFallback,
    code: str(team.abbreviation) || str(team.shortDisplayName) || codeFallback,
    logo: teamLogo(team),
  };
}

/** The goals leader for one side, from the competitor's `leaders` block. */
export function topScorerOf(competitor: AnyRecord): PreviewScorer | null {
  const leaders = arr(competitor.leaders).filter(isRecord);
  const category = leaders.find((l) => l.name === 'goals' || l.name === 'goalsLeaders');
  const lead = category ? rec(arr(category.leaders)[0]) : {};
  const athlete = rec(lead.athlete);
  const name = str(athlete.displayName) || str(athlete.shortName);
  if (!name) return null;
  const raw =
    lead.displayValue != null && lead.displayValue !== ''
      ? parseInt(String(lead.displayValue), 10)
      : Math.round(Number(lead.value) || 0);
  return { name, goals: Number.isFinite(raw) ? raw : 0 };
}

/**
 * A market price we can display: decimal and plausible. Probabilities
 * (45.31) and stray lines are dropped rather than shown as odds.
 */
function marketPrice(v: unknown): number | null {
  const d = priceToDecimal(v);
  return d !== null && d > 1 && d < 25 ? d : null;
}

function moneyline(side: unknown): number | null {
  const s = rec(side);
  return priceToDecimal(s.moneyLine ?? s.summary);
}

/** Both-teams-to-score prices: entry-level fields first, then a BTTS-labelled moneyline entry. */
function bttsPrices(rows: AnyRecord[]): { yes: number | null; no: number | null } {
  let yes: number | null = null;
  let no: number | null = null;
  for (const x of rows) {
    yes ??= marketPrice(x.bttsYes);
    no ??= marketPrice(x.bttsNo);
  }
  if (yes === null && no === null) {
    for (const x of rows) {
      const details = str(x.details).toLowerCase();
      if (!/both teams? to score|btts|yes\s*\/\s*no/.test(details)) continue;
      yes = moneyline(x.homeTeamOdds);
      no = moneyline(x.awayTeamOdds);
      break;
    }
  }
  return { yes, no };
}

/**
 * Over/under prices. ESPN puts `overOdds`/`underOdds` on the odds entry as
 * American moneylines; an entry that only carries a bare line (`ARS -0.5`
 * with `overUnder: 2.5`) says nothing about the totals market, so its 1X2
 * prices are NOT used for it. Only an entry that names the totals market
 * ("Over/Under", "O/U", "Total goals") falls back to its moneyline prices.
 */
function totalsPrices(rows: AnyRecord[]): { over: number | null; under: number | null } {
  let over: number | null = null;
  let under: number | null = null;
  for (const x of rows) {
    over ??= marketPrice(x.overOdds);
    under ??= marketPrice(x.underOdds);
  }
  if (over === null && under === null) {
    for (const x of rows) {
      const details = str(x.details).toLowerCase();
      if (!/over|under|total goals|o\/u/.test(details)) continue;
      const home = moneyline(x.homeTeamOdds);
      const away = moneyline(x.awayTeamOdds);
      const overIsHome = /over/.test(details) || !/under/.test(details);
      over = (overIsHome ? home : away) ?? (overIsHome ? away : home);
      under = (overIsHome ? away : home) ?? (overIsHome ? home : away);
      break;
    }
  }
  return { over, under };
}

/** Decimal odds for the fixture, or null when ESPN sent nothing we can use. */
export function previewOddsOf(comp: AnyRecord): MatchPreviewOdds | null {
  const rows = arr(comp.odds).filter(isRecord);
  const mapped = mapOdds(comp);
  const totals = totalsPrices(rows);
  const btts = bttsPrices(rows);
  const hasOneX2 = mapped.home != null || mapped.draw != null || mapped.away != null;
  const hasTotals = mapped.over_under != null || totals.over != null || totals.under != null;
  if (!hasOneX2 && !hasTotals && !mapped.details && btts.yes == null && btts.no == null) return null;
  return {
    ...mapped,
    over_odds: totals.over,
    under_odds: totals.under,
    bttsYes: btts.yes,
    bttsNo: btts.no,
  };
}

/**
 * Normalize one raw ESPN scoreboard event (or a summary-derived stand-in)
 * into a PreviewEvent. Returns null when either side is missing.
 */
export function toPreviewEvent(raw: unknown): PreviewEvent | null {
  const ev = rec(raw);
  const comp = rec(arr(ev.competitions)[0]);
  const cs = arr(comp.competitors).filter(isRecord);
  const hc = cs.find((c) => c.homeAway === 'home');
  const ac = cs.find((c) => c.homeAway === 'away');
  if (!hc || !ac) return null;

  const statusHolder = isRecord(ev.status) ? ev.status : rec(comp.status);
  const type = rec(statusHolder.type);
  const rawState = str(type.state);
  const state: PreviewEvent['state'] =
    rawState === 'in' ? 'in' : rawState === 'post' || type.completed === true ? 'post' : 'pre';

  const venue = rec(comp.venue);
  const address = rec(venue.address);

  return {
    id: String(ev.id ?? ''),
    date: str(ev.date) || str(comp.date),
    venue: str(venue.fullName) || str(venue.shortName),
    city: str(address.city),
    state,
    home: teamOf(hc, 'Home', 'HOM'),
    away: teamOf(ac, 'Away', 'AWY'),
    homeScore: hc.score != null ? String(hc.score) : '',
    awayScore: ac.score != null ? String(ac.score) : '',
    homeScorer: topScorerOf(hc),
    awayScorer: topScorerOf(ac),
    odds: previewOddsOf(comp),
  };
}

/** Standings rows with the stat columns the comparison table needs, best rank first. */
export function parsePreviewTable(data: unknown): PreviewTableRow[] {
  if (!isRecord(data)) return [];
  const entries = extractStandingsEntries(data, []);
  const stat = (entry: AnyRecord, names: string[]): number => {
    const stats = arr(entry.stats).filter(isRecord);
    for (const name of names) {
      const s = stats.find((x) => x.name === name);
      if (!s) continue;
      const raw = s.displayValue !== undefined && s.displayValue !== '' ? s.displayValue : s.value;
      const n = parseInt(String(raw), 10);
      return Number.isFinite(n) ? n : 0;
    }
    return 0;
  };
  const rows = entries.map((entry, i) => {
    const team = rec(entry.team);
    return {
      rank: stat(entry, ['rank']) || i + 1,
      team: str(team.displayName) || str(team.shortDisplayName) || str(team.name) || '?',
      abbrev: str(team.abbreviation),
      played: stat(entry, ['gamesPlayed', 'played']),
      won: stat(entry, ['wins', 'won']),
      drawn: stat(entry, ['ties', 'draws', 'drawn']),
      lost: stat(entry, ['losses', 'lost']),
      gf: stat(entry, ['pointsFor', 'goalsFor', 'goals']),
      ga: stat(entry, ['pointsAgainst', 'goalsAgainst']),
      pts: stat(entry, ['points', 'pts']),
    };
  });
  return rows.sort((a, b) => a.rank - b.rank);
}

/** Two teams are the same club when their normalized names or codes match. */
function sameClub(a: { name: string; code: string }, b: { name: string; code: string }): boolean {
  if (hubNorm(a.name) && hubNorm(a.name) === hubNorm(b.name)) return true;
  return !!hubNorm(a.code) && hubNorm(a.code) === hubNorm(b.code);
}

/** A team's most recent completed games from a set of scoreboard events, newest first. */
export function collectForm(events: unknown[], team: { name: string; code: string }, maxN = 8): FormGame[] {
  const games: FormGame[] = [];
  for (const raw of events) {
    const ev = rec(raw);
    if (rec(rec(ev.status).type).completed !== true) continue;
    const comp = rec(arr(ev.competitions)[0]);
    const cs = arr(comp.competitors).filter(isRecord);
    const mine = cs.find((c) => {
      const t = rec(c.team);
      return sameClub(team, {
        name: str(t.displayName) || str(t.shortDisplayName),
        code: str(t.abbreviation),
      });
    });
    if (!mine) continue;
    const other: AnyRecord = cs.find((c) => c !== mine) ?? {};
    const gf = parseInt(String(mine.score), 10);
    const ga = parseInt(String(other.score), 10);
    if (Number.isNaN(gf) || Number.isNaN(ga)) continue;
    const otherTeam = rec(other.team);
    const date = str(ev.date);
    games.push({
      res: gf > ga ? 'W' : gf === ga ? 'D' : 'L',
      gf,
      ga,
      opp: str(otherTeam.abbreviation) || str(otherTeam.shortDisplayName) || 'OPP',
      oppName: str(otherTeam.displayName) || str(otherTeam.shortDisplayName) || 'Opponents',
      ha: mine.homeAway === 'away' ? 'A' : 'H',
      date,
      t: new Date(date).getTime() || 0,
    });
  }
  games.sort((a, b) => b.t - a.t);
  return games.slice(0, maxN);
}

/* ------------------------------------------------------------------ */
/* Narrative and verdict (deterministic)                               */
/* ------------------------------------------------------------------ */

function sideParagraph(side: PreviewSide, ha: 'H' | 'A', venueWord: string, seed: string): string {
  const bits: string[] = [];
  const form = summarizeForm(side.form);
  bits.push(
    pickSeeded(
      [`${side.name} come into this ${form}.`, `${side.name} arrive ${form}.`],
      `${seed}${side.code}form`,
    ),
  );

  if (side.played > 0) {
    const gpg = (side.gf / side.played).toFixed(1);
    const cpg = (side.ga / side.played).toFixed(1);
    bits.push(
      pickSeeded(
        [
          `They have scored ${side.gf} in ${side.played} league games (${gpg} per game) and conceded ${side.ga} (${cpg} per game).`,
          `Across ${side.played} league games they average ${gpg} scored and ${cpg} conceded.`,
        ],
        `${seed}${side.code}goals`,
      ),
    );
  } else if (side.form.length >= 3) {
    const recent = side.form.slice(0, 5);
    const gf = recent.reduce((s, g) => s + g.gf, 0);
    const ga = recent.reduce((s, g) => s + g.ga, 0);
    bits.push(`Their last ${recent.length} have produced ${gf} goals scored and ${ga} conceded.`);
  }

  const split = side.form.filter((g) => g.ha === ha);
  if (split.length >= 2) {
    const wins = split.filter((g) => g.res === 'W').length;
    const where = ha === 'H' ? `at ${venueWord}` : 'on the road';
    const label = ha === 'H' ? 'Home' : 'Road';
    bits.push(
      pickSeeded(
        [
          `They have won ${wins} of their last ${split.length} ${where}.`,
          `${label} form: ${wins} wins from the last ${split.length}.`,
        ],
        `${seed}${side.code}split`,
      ),
    );
  }

  const recent = side.form.slice(0, 5);
  const cleanSheets = recent.filter((g) => g.ga === 0).length;
  if (cleanSheets >= 2 && side.form.length >= 3) {
    bits.push(`They have kept ${cleanSheets} clean sheets in their last ${recent.length}.`);
  }
  return bits.join(' ');
}

/** The lean: a combined form-and-position score, with home advantage added to the home side. */
export function buildVerdict(h: PreviewSide, a: PreviewSide): PreviewVerdict {
  const hf = formPoints(h.form);
  const af = formPoints(a.form);
  const haveForm = h.form.length >= 2 && a.form.length >= 2;
  const haveTable = !!(h.pos && a.pos);
  if (!haveForm && !haveTable) {
    return {
      pick: 'Too close to call',
      confidence: 'No data',
      reason: 'Not enough recent results or table data to lean either way.',
    };
  }
  const hp = h.pos ?? 0;
  const ap = a.pos ?? 0;
  const posEdge = haveTable ? (ap - hp) * 0.6 : 0;
  const homeScore = (haveForm ? hf : 7) + 1.5 + posEdge;
  const awayScore = haveForm ? af : 7;
  const diff = homeScore - awayScore;

  let pick: string;
  let confidence: string;
  if (diff >= 4) {
    pick = `${h.name} to win`;
    confidence = 'Strong';
  } else if (diff >= 1.5) {
    pick = `${h.name} to win`;
    confidence = 'Moderate';
  } else if (diff <= -3) {
    pick = `${a.name} to win`;
    confidence = diff <= -5 ? 'Strong' : 'Moderate';
  } else {
    pick = 'Draw';
    confidence = 'Lean';
  }

  const reasons: string[] = [];
  if (haveForm) reasons.push(`${h.code} have ${hf} form points from five, ${a.code} have ${af}`);
  if (haveTable) {
    reasons.push(
      hp === ap
        ? 'they sit level in the table'
        : `${hp < ap ? h.code : a.code} sit higher (${ord(hp)} vs ${ord(ap)})`,
    );
  }
  if (pick.startsWith(h.name)) reasons.push('home advantage tips it');
  return {
    pick,
    confidence,
    reason: reasons.length ? `${reasons.join(', ')}.` : 'On the balance of the numbers.',
  };
}

/** Headline, standfirst, body paragraphs and verdict for one fixture. */
export function buildPreview(input: {
  seed: string;
  leagueName: string;
  venue: string;
  home: PreviewSide;
  away: PreviewSide;
  favourite: 'H' | 'D' | 'A' | null;
}): PreviewCopy {
  const { home: h, away: a, seed, leagueName } = input;
  const headline = pickSeeded(
    [
      `${h.name} vs ${a.name}: ${leagueName} preview`,
      `${h.name} host ${a.name} in the ${leagueName}`,
      `${a.name} travel to ${h.name} — ${leagueName} preview`,
    ],
    `${seed}h`,
  );

  let standfirst: string;
  if (h.pos && a.pos) {
    const gap = Math.abs(h.pts - a.pts);
    const gapText = gap === 0 ? `level on ${h.pts} points` : `${gap} point${gap === 1 ? '' : 's'} between them`;
    standfirst = pickSeeded(
      [
        `${ord(h.pos)} hosts ${ord(a.pos)} — ${gapText}.`,
        `${h.name} (${ord(h.pos)}) welcome ${a.name} (${ord(a.pos)}), with ${gapText}.`,
      ],
      `${seed}s`,
    );
  } else if (h.pos || a.pos) {
    const side = h.pos ? h : a;
    standfirst = `${side.name} sit ${ord(side.pos ?? 0)} on ${side.pts} points.`;
  } else {
    standfirst = `Two sides meet${input.venue ? ` at ${input.venue}` : ''} — table data is unavailable, so this one is all about form.`;
  }

  const venueWord = input.venue || 'home';
  const paragraphs = [
    sideParagraph(h, 'H', venueWord, `${seed}h`),
    sideParagraph(a, 'A', venueWord, `${seed}a`),
  ];

  const watch: string[] = [];
  if (h.scorer) {
    watch.push(`${h.scorer.name} (${h.scorer.goals} goal${h.scorer.goals === 1 ? '' : 's'}) leads the line for ${h.name}`);
  }
  if (a.scorer) {
    watch.push(`${a.scorer.name} (${a.scorer.goals} goal${a.scorer.goals === 1 ? '' : 's'}) for ${a.name}`);
  }
  if (input.favourite === 'H') watch.push(`bookmakers make ${h.name} favourites`);
  else if (input.favourite === 'A') watch.push(`bookmakers make ${a.name} favourites`);
  else if (input.favourite === 'D') watch.push('bookmakers can barely split them');
  if (watch.length) paragraphs.push(`Players to watch: ${watch.join('; ')}.`);

  return { headline, standfirst, paragraphs, verdict: buildVerdict(h, a) };
}

/* ------------------------------------------------------------------ */
/* Model assembly                                                      */
/* ------------------------------------------------------------------ */

export function buildPreviewModel(input: {
  slug: string;
  id: string;
  leagueName: string;
  event: PreviewEvent;
  table: PreviewTableRow[];
  formEvents: unknown[];
}): PreviewModel {
  const { event: ev } = input;
  const hr = hubMatchRow(ev.home, input.table);
  const ar = hubMatchRow(ev.away, input.table);
  const side = (team: PreviewTeam, row: PreviewTableRow | null, scorer: PreviewScorer | null): PreviewSide => ({
    ...team,
    pos: row ? row.rank : null,
    pts: row?.pts ?? 0,
    played: row?.played ?? 0,
    won: row?.won ?? 0,
    drawn: row?.drawn ?? 0,
    lost: row?.lost ?? 0,
    gf: row?.gf ?? 0,
    ga: row?.ga ?? 0,
    form: collectForm(input.formEvents, team, 8),
    scorer,
  });
  const home = side(ev.home, hr, ev.homeScorer);
  const away = side(ev.away, ar, ev.awayScorer);
  const favourite = oddsFavourite(ev.odds);
  const copy = buildPreview({
    seed: `${input.slug}:${input.id}`,
    leagueName: input.leagueName,
    venue: ev.venue,
    home,
    away,
    favourite,
  });
  return {
    ...copy,
    home,
    away,
    odds: ev.odds,
    favourite,
    venue: ev.venue,
    city: ev.city,
    kickoff: ev.date,
  };
}

/* ------------------------------------------------------------------ */
/* Fetchers (same-origin proxies only)                                 */
/* ------------------------------------------------------------------ */

async function fetchJson(url: string): Promise<unknown> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

/** One league's raw scoreboard events for a day ([] on any failure). */
async function fetchBoard(slug: string, dateYmd = ''): Promise<unknown[]> {
  const body = rec(
    await fetchJson(espnApiUrl(`site/v2/sports/soccer/${slug}/scoreboard`, { dates: dateYmd, limit: 100 })),
  );
  return arr(body.events);
}

/**
 * Find one fixture: the requested day and its neighbours (ESPN's UTC day
 * boundary can move a late kickoff), then the default board, then the event
 * summary. Null when none of them knows the id.
 */
export async function fetchPreviewEvent(slug: string, id: string, dateYmd = ''): Promise<PreviewEvent | null> {
  const clean = cleanLeagueSlug(slug);
  const boards = await Promise.all([...dateWindow(dateYmd).map((d) => fetchBoard(clean, d)), fetchBoard(clean)]);
  for (const events of boards) {
    const hit = events.find((ev) => isRecord(ev) && String(ev.id) === String(id));
    if (hit) return toPreviewEvent(hit);
  }

  if (!/^\d{1,15}$/.test(id)) return null;
  const summary = rec(await fetchJson(espnApiUrl(`site/v2/sports/soccer/${clean}/summary`, { event: id })));
  const header = rec(summary.header);
  const comp = rec(arr(header.competitions)[0]);
  if (!Object.keys(comp).length) return null;
  return toPreviewEvent({
    id,
    date: str(comp.date) || str(header.date),
    competitions: [comp],
    status: comp.status,
  });
}

/** Standings for one league, trying both ESPN mirrors through the proxy ([] on failure). */
export async function fetchPreviewTable(slug: string): Promise<PreviewTableRow[]> {
  const clean = cleanLeagueSlug(slug);
  const params = { region: 'us', lang: 'en', contentorigin: 'espn' };
  for (const host of ['web', 'site'] as const) {
    const rows = parsePreviewTable(await fetchJson(espnApiUrl(`v2/sports/soccer/${clean}/standings`, params, host)));
    if (rows.length) return rows;
  }
  return [];
}

/** De-duplicated scoreboard events across several days. */
export async function fetchFormEvents(slug: string, dates: string[]): Promise<unknown[]> {
  const clean = cleanLeagueSlug(slug);
  const boards = await Promise.all(dates.map((d) => fetchBoard(clean, d)));
  const seen = new Set<string>();
  const out: unknown[] = [];
  for (const events of boards) {
    for (const ev of events) {
      if (!isRecord(ev)) continue;
      const key = String(ev.id);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(ev);
    }
  }
  return out;
}

export type MatchPreviewLoad =
  | { kind: 'missing' }
  | { kind: 'result'; event: PreviewEvent; leagueName: string }
  | { kind: 'preview'; event: PreviewEvent; leagueName: string; model: PreviewModel };

/**
 * Everything the `/previews/:league/:eventId` page needs. A fixture that has
 * already started (or finished) gets a result view rather than a preview.
 */
export async function loadMatchPreview(slug: string, id: string, dateYmd = ''): Promise<MatchPreviewLoad> {
  const clean = cleanLeagueSlug(slug);
  const event = await fetchPreviewEvent(clean, id, dateYmd);
  if (!event) return { kind: 'missing' };
  const leagueName = previewLeagueName(clean);
  if (event.state !== 'pre') return { kind: 'result', event, leagueName };
  const [table, formEvents] = await Promise.all([
    fetchPreviewTable(clean),
    fetchFormEvents(clean, lastFormDates(new Date(), 5, 3)),
  ]);
  const model = buildPreviewModel({ slug: clean, id, leagueName, event, table, formEvents });
  return { kind: 'preview', event, leagueName, model };
}
