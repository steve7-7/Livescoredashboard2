// ─────────────────────────────────────────────────────────────────────────────
// ESPN odds — shared pure helpers.
//
// Imported by the Vercel aggregator (`api/matches/odds.ts`) AND the browser
// client (`src/app/services/espnOdds.ts`), so this module must stay free of
// runtime globals: no fetch, no DOM, no Deno, no Node APIs. Pure functions,
// constants and types only.
//
// Both tsconfig programs typecheck it (the api program has no DOM lib), and
// vitest executes it directly from `shared/espnOdds.test.ts`.
// ─────────────────────────────────────────────────────────────────────────────

// ── League slate ─────────────────────────────────────────────────────────────

export interface OddsLeague {
  /** ESPN scoreboard path, e.g. `football/nfl`. */
  path: string;
  /**
   * App `Sport` value (`football`, `basketball`, `soccer`, …), so `?sports=`
   * filters directly against the vocabulary the UI already uses.
   */
  sport: string;
  /** Secondary boards are only fetched when their sport is explicitly requested. */
  secondary?: boolean;
}

/**
 * Every board the odds aggregator may read, in fetch order.
 *
 * The primary slate (everything without `secondary`) is deliberately short —
 * ten boards, one batch — because every entry is one upstream ESPN request per
 * day offset on each cache miss. Secondary boards ride along only when the
 * caller asks for their sport. A wrong or dormant slug degrades to zero rows
 * (the handler treats any non-OK upstream as empty), never to an error.
 */
export const ODDS_LEAGUES: OddsLeague[] = [
  // ── Primary slate: the default when the caller names nothing ──
  { path: 'football/nfl', sport: 'football' },
  { path: 'basketball/nba', sport: 'basketball' },
  { path: 'baseball/mlb', sport: 'baseball' },
  { path: 'hockey/nhl', sport: 'hockey' },
  { path: 'soccer/eng.1', sport: 'soccer' },
  { path: 'soccer/esp.1', sport: 'soccer' },
  { path: 'soccer/ger.1', sport: 'soccer' },
  { path: 'soccer/ita.1', sport: 'soccer' },
  { path: 'soccer/fra.1', sport: 'soccer' },
  { path: 'soccer/uefa.champions', sport: 'soccer' },
  // ── Secondary: only on explicit request ──
  { path: 'football/college-football', sport: 'football', secondary: true },
  { path: 'basketball/wnba', sport: 'basketball', secondary: true },
  { path: 'basketball/mens-college-basketball', sport: 'basketball', secondary: true },
  { path: 'soccer/usa.1', sport: 'soccer', secondary: true },
  { path: 'soccer/ned.1', sport: 'soccer', secondary: true },
  { path: 'soccer/por.1', sport: 'soccer', secondary: true },
  { path: 'soccer/uefa.europa', sport: 'soccer', secondary: true },
  { path: 'soccer/mex.1', sport: 'soccer', secondary: true },
  { path: 'soccer/bra.1', sport: 'soccer', secondary: true },
  { path: 'tennis/atp', sport: 'tennis', secondary: true },
  { path: 'tennis/wta', sport: 'tennis', secondary: true },
  { path: 'golf/pga', sport: 'golf', secondary: true },
  { path: 'mma/ufc', sport: 'mma', secondary: true },
  { path: 'racing/f1', sport: 'motorsport', secondary: true },
];

/** Every sport the slate covers, plus the `all` alias for the default slate. */
export const ODDS_SPORTS: string[] = Array.from(new Set(ODDS_LEAGUES.map((lg) => lg.sport)));

/**
 * Short league keys → ESPN board paths, so `?leagues=nfl` works wherever
 * `?leagues=football/nfl` does. These are convenience aliases for callers and
 * links; the ESPN path is always the canonical form.
 */
export const LEAGUE_KEY_TO_ESPN_PATH: Record<string, string> = {
  nfl: 'football/nfl',
  nba: 'basketball/nba',
  nhl: 'hockey/nhl',
  mlb: 'baseball/mlb',
  epl: 'soccer/eng.1',
  ucl: 'soccer/uefa.champions',
  laliga: 'soccer/esp.1',
  bundesliga: 'soccer/ger.1',
  seriea: 'soccer/ita.1',
};

// ── Dates ────────────────────────────────────────────────────────────────────

/**
 * ESPN `dates` parameter for a day offset: `dayStamp(0)` is today, `dayStamp(3)`
 * is three days out. UTC-based so the server (Vercel runs UTC) and the tests
 * agree regardless of timezone. `nowMs` exists for tests only.
 */
export function dayStamp(offsetDays = 0, nowMs: number = Date.now()): string {
  const off = Number.isFinite(offsetDays) ? Math.trunc(offsetDays) : 0;
  const base = Number.isFinite(nowMs) ? nowMs : Date.now();
  const d = new Date(base + off * 86_400_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}`;
}

// ── Odds maths ───────────────────────────────────────────────────────────────

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * American → decimal. `-110` → 1.909, `+150` → 2.5.
 *
 * Values with a magnitude below 100 are NOT American odds (even money is
 * ±100) — they are lines or garbage, and parsing one as odds would invent a
 * price like 34.33 out of a `-3.5` spread. They resolve to null instead.
 */
export function americanToDecimal(american: unknown): number | null {
  if (american == null || american === '') return null;
  if (typeof american === 'string' && /^ev(en)?$/i.test(american.trim())) return 2;
  const n = typeof american === 'number' ? american : parseInt(String(american).replace('+', ''), 10);
  if (!Number.isFinite(n) || Math.abs(n) < 100) return null;
  const decimal = n > 0 ? n / 100 + 1 : 100 / Math.abs(n) + 1;
  return round3(decimal);
}

/**
 * Decimal → American label. `1.909` → `-110`, `2.5` → `+150`. The inverse of
 * `americanToDecimal` (modulo display rounding), so the client can show both
 * formats from the single decimal the aggregator ships.
 */
export function decimalToAmerican(decimal: unknown): string | null {
  const d = typeof decimal === 'number' ? decimal : Number(decimal);
  if (!Number.isFinite(d) || d <= 1) return null;
  if (d >= 2) return `+${Math.round((d - 1) * 100)}`;
  return `${Math.round(-100 / (d - 1))}`;
}

/**
 * Read a price that may be American (`-110`, `"+150"`, `"EV"`) or already
 * decimal (`1.91`). Non-integer numbers below 100 and dotted numeric strings
 * are decimal; integers and plain numeric strings are American.
 */
export function priceToDecimal(value: unknown): number | null {
  if (value == null || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) return value > 1 && value < 100 ? round3(value) : null;
    return americanToDecimal(value);
  }
  const s = String(value).trim();
  if (/^ev(en)?$/i.test(s)) return 2;
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return null;
  if (s.includes('.')) {
    const d = Number(s);
    return d > 1 && d < 100 ? round3(d) : null;
  }
  return americanToDecimal(s);
}

// ── Betting providers ────────────────────────────────────────────────────────

/**
 * Core-API betting provider ids → display names. ESPN's scoreboard embeds the
 * same ids on `competitions[].odds[].provider`, so one table serves both the
 * scoreboard aggregator and the core-API detail endpoints.
 */
export const BETTING_PROVIDERS: Record<string, string> = {
  '100': 'DraftKings',
  '38': 'Caesars',
  '37': 'FanDuel',
  '41': 'DraftKings',
  '58': 'BetMGM',
  '68': 'ESPN BET',
  '2000': 'Bet365',
};

/**
 * Preference order when one fixture carries several books. ESPN BET leads —
 * it is the board's own display price and the one most consistently present.
 */
export const BETTING_PROVIDER_PRIORITY = ['68', '37', '58', '38', '2000'];

/**
 * Book label shown for prices ESPN sources from a brand this app does not
 * publish. ESPN's public board is effectively a single-book feed, so the
 * alternative to a neutral label is no odds at all.
 */
export const NEUTRAL_BOOK_LABEL = 'ESPN';

const PROVIDER_NAME_MATCH: Array<[RegExp, string]> = [
  [/espn/i, 'ESPN BET'],
  [/draftkings/i, 'DraftKings'],
  [/fanduel/i, 'FanDuel'],
  [/betmgm|mgm/i, 'BetMGM'],
  [/caesars/i, 'Caesars'],
  [/bet365|365/i, 'Bet365'],
];

export interface ResolvedProvider {
  id: string | null;
  name: string;
}

/** Canonicalize a scoreboard odds `provider` node to an id + display name. */
export function resolveProvider(provider: unknown): ResolvedProvider {
  const rec = isRecord(provider) ? provider : {};
  const rawId = rec.id ?? rec.providerId;
  const id = rawId != null && String(rawId).trim() !== '' ? String(rawId).trim() : null;
  if (id && BETTING_PROVIDERS[id]) return { id, name: BETTING_PROVIDERS[id] };
  const rawName = typeof rec.name === 'string' ? rec.name.trim() : '';
  if (rawName) {
    for (const [pattern, canonical] of PROVIDER_NAME_MATCH) {
      if (pattern.test(rawName)) return { id, name: canonical };
    }
    return { id, name: rawName };
  }
  return { id, name: NEUTRAL_BOOK_LABEL };
}

// ── Scoreboard odds mapping ──────────────────────────────────────────────────

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** Normalized odds for one fixture, in decimal. Extra detail the UI ignores is fine. */
export interface MappedOdds {
  /** 1X2 / moneyline home price. */
  home: number | null;
  /** Draw price (soccer/hockey three-way markets). */
  draw: number | null;
  /** 1X2 / moneyline away price. */
  away: number | null;
  /** Over/under line magnitude (goals/points). */
  over_under: number | null;
  over_odds: number | null;
  under_odds: number | null;
  /**
   * Opening over/under line and payouts, when the book published a snapshot.
   * Null when it did not — movement is never inferred from a current price.
   * The site board nests these inside each leg (`total.over.open`); the core
   * shape keeps them in one `open` block. Both are read below.
   */
  over_under_open: number | null;
  over_odds_open: number | null;
  under_odds_open: number | null;
  /** Home-side handicap (negative means home is favoured). */
  spread: number | null;
  spread_home_odds: number | null;
  spread_away_odds: number | null;
  /**
   * Display name of the book the prices came from, or the neutral `ESPN` label
   * when ESPN only publishes a brand this app does not name.
   */
  provider: string;
  provider_id: string | null;
  /** Raw market label, e.g. `"LAL -5.5"`, when ESPN sent one. */
  details?: string;
}

/** Moneyline-ish keys, in the order ESPN has used them across sports. */
function sideMoney(side: unknown): number | null {
  if (!isRecord(side)) return null;
  return (
    priceToDecimal(side.moneyLine) ??
    priceToDecimal(side.moneyline) ??
    priceToDecimal(side.odds) ??
    priceToDecimal(side.price)
  );
}

/**
 * Spread payout for one side. Read ONLY from unambiguous odds keys — never
 * from `spread` itself, which is the line (`-3.5`), not a price.
 */
function sideSpreadOdds(side: unknown): number | null {
  if (!isRecord(side)) return null;
  return priceToDecimal(side.spreadOdds);
}

/**
 * The live site scoreboard (`site.api.espn.com/.../scoreboard`) nests each
 * market one level deeper than the core API and keeps the payouts there:
 *
 *   "moneyline":   { "home": { "close": { "odds": "-395" }, "open": … }, … }
 *   "pointSpread": { "home": { "close": { "line": "-7.5", "odds": "-108" } }, … }
 *   "total":       { "over": { "close": { "line": "o51.5", "odds": "-115" } }, … }
 *
 * `homeTeamOdds.moneyLine` / `spreadOdds` are absent in that shape, so without
 * this reader a scoreboard-sourced competition carries only the two bare line
 * values (spread + over/under) and every price stays null — which is exactly
 * what the live `/api/matches/odds` payload showed before this was added.
 * `close` is the current price; `current` is accepted for the core-API
 * spelling of the same idea.
 */
function marketClose(leg: unknown): Record<string, unknown> | null {
  if (!isRecord(leg)) return null;
  const close = leg.close ?? leg.current;
  return isRecord(close) ? close : null;
}

function marketPrice(leg: unknown): number | null {
  const close = marketClose(leg);
  return close ? priceToDecimal(close.odds) : null;
}

function marketLine(leg: unknown, maxAbs: number): number | null {
  const close = marketClose(leg);
  if (!close) return null;
  const raw = close.line;
  // Scoreboard lines arrive as "o51.5"/"u51.5"; the core shape is bare.
  const cleaned = typeof raw === 'string' ? raw.replace(/^[ou]\s*/i, '') : raw;
  return lineValue(cleaned, maxAbs);
}

/**
 * One leg's opening snapshot — the site board's
 * `total.over.open = { line: "o3.5", odds: "+125" }`.
 *
 * Read separately from `marketClose` because the opening line and the opening
 * price can come from different legs (a book may publish only one side's
 * open), and a card that showed "opened 3.5" next to a current 2.5 without an
 * opening price is still telling the truth.
 */
function openLeg(leg: unknown): Record<string, unknown> | null {
  if (!isRecord(leg)) return null;
  return isRecord(leg.open) ? leg.open : null;
}

function openPrice(leg: unknown): number | null {
  const open = openLeg(leg);
  return open ? priceToDecimal(open.odds) : null;
}

function openLine(leg: unknown, maxAbs: number): number | null {
  const open = openLeg(leg);
  if (!open) return null;
  const raw = open.line;
  const cleaned = typeof raw === 'string' ? raw.replace(/^[ou]\s*/i, '') : raw;
  return lineValue(cleaned, maxAbs);
}

/**
 * Core-shape opening total, e.g. `{ alternateDisplayValue: "3.5" }` — an
 * object rather than the site board's bare string, so `lineValue` cannot read
 * it directly.
 */
function openTotalLine(node: unknown, maxAbs: number): number | null {
  if (!isRecord(node)) return null;
  return (
    lineValue(node.value, maxAbs) ??
    lineValue(node.alternateDisplayValue, maxAbs) ??
    lineValue(node.american, maxAbs)
  );
}

function lineValue(value: unknown, maxAbs: number): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) && Math.abs(n) < maxAbs ? n : null;
}

const TOTAL_DETAILS = /over\s*\/\s*under|o\s*\/\s*u\b|\btotals?\b/i;
const OVER_DETAILS = /\bover\b|^\s*o\b|\bo\s*[\d.]/i;
const UNDER_DETAILS = /\bunder\b|^\s*u\b|\bu\s*[\d.]/i;
const BTTS_DETAILS = /both teams? to score|btts/i;

interface RankedEntry {
  entry: Record<string, unknown>;
  rank: number;
  priority: number;
  index: number;
  /** True when the entry is priced by a brand we display as plain `ESPN`. */
  neutral: boolean;
}

/**
 * Books whose prices arrive on ESPN's board but whose brand this app does not
 * publish.
 *
 * The app's own bookmaker integrations are gone, and ESPN's public feed is in
 * practice a DraftKings feed: every NFL/NBA/WNBA/NHL competition sampled on
 * 2026-10-19 carried provider `100` only (`41` is the older id for the same
 * book), with Bet365 (`2000`) joining on some soccer. Dropping those entries
 * empties the odds panel, so they are kept and shown under the neutral
 * `ESPN` label instead: the prices stay, the brand, logo and deep links do
 * not. The ids are ranked last so a genuinely open book always wins.
 */
const NEUTRAL_PROVIDER_IDS = new Set(['41', '100']);
const NEUTRAL_PROVIDER_NAME = /draftkings/i;

function isNeutralProvider(provider: unknown): boolean {
  const rec = isRecord(provider) ? provider : {};
  const { id } = resolveProvider(provider);
  if (id && NEUTRAL_PROVIDER_IDS.has(id)) return true;
  const name = typeof rec.name === 'string' ? rec.name : '';
  return NEUTRAL_PROVIDER_NAME.test(name);
}

function rankEntries(raw: unknown): RankedEntry[] {
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const ranked: RankedEntry[] = [];
  list.forEach((item, index) => {
    if (!isRecord(item)) return;
    const neutral = isNeutralProvider(item.provider);
    const { id } = resolveProvider(item.provider);
    const rank = id ? BETTING_PROVIDER_PRIORITY.indexOf(id) : -1;
    const espnPriority = Number(isRecord(item.provider) ? item.provider.priority : NaN);
    ranked.push({
      entry: item,
      // Neutral books sit behind both known and unknown books: a published
      // book's price is always preferred to one shown under a generic label.
      rank: neutral
        ? BETTING_PROVIDER_PRIORITY.length + 1
        : rank === -1
          ? BETTING_PROVIDER_PRIORITY.length
          : rank,
      priority: Number.isFinite(espnPriority) ? espnPriority : Number.MAX_SAFE_INTEGER,
      index,
      neutral,
    });
  });
  ranked.sort((a, b) => a.rank - b.rank || a.priority - b.priority || a.index - b.index);
  return ranked;
}

/**
 * Map one scoreboard competition's embedded `odds` array to decimal prices.
 *
 * Never throws and never invents a price: entries are read through optional
 * chains, books are preferred in `BETTING_PROVIDER_PRIORITY` order, and each
 * market is first-non-null-wins across entries so a moneyline from one book
 * can combine with an over/under payout another happened to carry. Anything
 * unrecognised stays null — the aggregator drops a fixture only when home,
 * away AND the over/under line are all missing.
 */
export function mapOdds(comp: unknown): MappedOdds {
  const empty: MappedOdds = {
    home: null,
    draw: null,
    away: null,
    over_under: null,
    over_odds: null,
    under_odds: null,
    over_under_open: null,
    over_odds_open: null,
    under_odds_open: null,
    spread: null,
    spread_home_odds: null,
    spread_away_odds: null,
    provider: NEUTRAL_BOOK_LABEL,
    provider_id: null,
  };
  if (!isRecord(comp)) return empty;
  const ranked = rankEntries(comp.odds);
  if (!ranked.length) return empty;

  const selected = ranked[0];
  const first = resolveProvider(selected.entry.provider);
  const out: MappedOdds = {
    ...empty,
    provider: selected.neutral ? NEUTRAL_BOOK_LABEL : first.name,
    provider_id: selected.neutral ? null : first.id,
  };
  const firstDetails = ranked[0].entry.details;
  if (typeof firstDetails === 'string' && firstDetails.trim()) out.details = firstDetails.trim();

  for (const { entry } of ranked) {
    const homeSide = entry.homeTeamOdds;
    const awaySide = entry.awayTeamOdds;
    const drawSide = entry.drawOdds;
    const homeMoney = sideMoney(homeSide);
    const awayMoney = sideMoney(awaySide);

    out.home ??= homeMoney;
    out.away ??= awayMoney;
    out.draw ??= sideMoney(drawSide);

    out.spread ??= lineValue(entry.spread, 100);
    out.spread_home_odds ??= sideSpreadOdds(homeSide);
    out.spread_away_odds ??= sideSpreadOdds(awaySide);

    const ouLine = lineValue(entry.overUnder ?? entry.over_under ?? entry.total, 1000);
    out.over_under ??= ouLine;

    // Over/under payouts: ESPN either keys them by `details` ("O 224.5") or
    // hangs them off an entry carrying the `overUnder` line. BTTS lines are
    // skipped — they are not over/under payouts.
    const details = String(entry.details ?? '');
    const ouEntry = !BTTS_DETAILS.test(details) &&
      (TOTAL_DETAILS.test(details) || OVER_DETAILS.test(details) || UNDER_DETAILS.test(details) || ouLine != null);
    if (ouEntry) {
      // An explicit total label ("O/U", "Over/Under", "Total") prices both
      // sides even though it also matches one of the single-side patterns.
      const isTotal = TOTAL_DETAILS.test(details);
      const hasOver = OVER_DETAILS.test(details);
      const hasUnder = UNDER_DETAILS.test(details);
      if (isTotal || (hasOver && hasUnder) || (!hasOver && !hasUnder)) {
        // "O/U", "Total", or a bare line entry: home money prices the over,
        // away money the under — the convention `extractOdds` uses. Strictly
        // one side each: cross-filling here would invent a price the book
        // never published.
        out.over_odds ??= homeMoney;
        out.under_odds ??= awayMoney;
      } else if (hasOver) {
        // "O 224.5" / "Over 2.5": this entry prices the over only.
        out.over_odds ??= homeMoney ?? awayMoney;
      } else {
        // "U 224.5" / "Under 2.5": this entry prices the under only.
        out.under_odds ??= awayMoney ?? homeMoney;
      }
    }

    // Site-scoreboard market blocks. Written after the core-shape reads so an
    // entry carrying both forms keeps the explicit team odds, and read per
    // market so a book that only publishes a moneyline still contributes it.
    const moneyline = isRecord(entry.moneyline) ? entry.moneyline : null;
    if (moneyline) {
      out.home ??= marketPrice(moneyline.home);
      out.away ??= marketPrice(moneyline.away);
      out.draw ??= marketPrice(moneyline.draw);
    }

    const pointSpread = isRecord(entry.pointSpread) ? entry.pointSpread : null;
    if (pointSpread) {
      out.spread_home_odds ??= marketPrice(pointSpread.home);
      out.spread_away_odds ??= marketPrice(pointSpread.away);
      out.spread ??= marketLine(pointSpread.home, 100);
    }

    const total = isRecord(entry.total) ? entry.total : null;
    if (total) {
      out.over_odds ??= marketPrice(total.over);
      out.under_odds ??= marketPrice(total.under);
      out.over_under ??= marketLine(total.over, 1000) ?? marketLine(total.under, 1000);

      // Opening snapshot, site-board shape. `open` sits inside each leg, so
      // the line and the payout are read from the leg that carries them.
      out.over_under_open ??= openLine(total.over, 1000) ?? openLine(total.under, 1000);
      out.over_odds_open ??= openPrice(total.over);
      out.under_odds_open ??= openPrice(total.under);
    }

    // Opening snapshot, core shape: one `open` block per book with
    // `{ over: { decimal }, under: { decimal }, total: { … } }`.
    const snapshot = isRecord(entry.open) ? entry.open : null;
    if (snapshot) {
      out.over_under_open ??= openTotalLine(snapshot.total, 1000);
      out.over_odds_open ??= blockPrice(snapshot.over);
      out.under_odds_open ??= blockPrice(snapshot.under);
    }
  }

  return out;
}

// ── Per-provider quotes ─────────────────────────────────────────────────────
//
// `mapOdds` answers "what is the price": one number per side, first-book-wins,
// which is right for a scoreboard row and useless for a comparison table. This
// keeps every published book instead, so a card can say "cheapest is 2.10 at
// one book, 2.25 at another" without inventing anything.
//
// Movement comes from the same payload: the core shape carries `open`,
// `close` and `current` blocks with the decimal price inside, so "opened 1.64,
// now 1.76" is a real reading, not a guess. Every field is nullable — a book
// that publishes only a moneyline still yields a quote with its O/U empty.

export interface ProviderQuote {
  /** Book id from ESPN's provider node; null when the payload omits it. */
  providerId: string | null;
  /** Display name — the neutral label when the brand is not publishable. */
  provider: string;
  neutral: boolean;
  home: number | null;
  draw: number | null;
  away: number | null;
  spreadLine: number | null;
  homeSpread: number | null;
  awaySpread: number | null;
  totalLine: number | null;
  over: number | null;
  under: number | null;
  /** Decimal home moneyline when the market opened (current − open = drift). */
  homeOpen: number | null;
  awayOpen: number | null;
  /** ESPN's own market label, e.g. "KC -2.5". */
  details: string | null;
}

/**
 * A price node that may be decimal (`{ value: 1.76 }`), American
 * (`{ american: "-130" }`) or a bare scoreboard spelling (`{ odds: "-130" }`).
 * Read in that order: decimal first, because a decimal 1.76 read as American
 * would be rejected as a line rather than silently inverted.
 */
function blockPrice(node: unknown): number | null {
  if (isRecord(node)) {
    return priceToDecimal(node.value) ?? priceToDecimal(node.american) ?? priceToDecimal(node.odds);
  }
  return priceToDecimal(node);
}

function snapshotValue(node: unknown, key: 'open' | 'close' | 'current'): number | null {
  if (!isRecord(node)) return null;
  const snap = node[key];
  if (!isRecord(snap)) return null;
  return blockPrice(snap.moneyLine ?? snap.moneyline ?? snap);
}

/**
 * Every book's quote for one competition, best-ranked first.
 *
 * `raw` accepts the core odds payload (`{ items: [...] }`), a bare array of
 * book entries, or a single competition node carrying an embedded `odds`
 * array — the three shapes the app already reads. Unknown shapes yield `[]`
 * rather than throwing, so a reshaped upstream degrades to "no comparison".
 */
export function listProviderQuotes(raw: unknown): ProviderQuote[] {
  const items = Array.isArray(raw)
    ? raw
    : isRecord(raw) && Array.isArray(raw.items)
      ? raw.items
      : isRecord(raw) && Array.isArray(raw.odds)
        ? raw.odds
        : isRecord(raw)
          ? [raw]
          : [];

  const out: ProviderQuote[] = [];
  const seen = new Set<string>();

  for (const { entry, neutral } of rankEntries(items)) {
    const resolved = resolveProvider(entry.provider);
    // One row per book: ESPN sometimes repeats a provider across markets.
    const key = resolved.id ?? resolved.name;
    if (seen.has(key)) continue;
    seen.add(key);

    const homeSide = entry.homeTeamOdds;
    const awaySide = entry.awayTeamOdds;
    const moneyline = isRecord(entry.moneyline) ? entry.moneyline : null;
    const pointSpread = isRecord(entry.pointSpread) ? entry.pointSpread : null;
    const total = isRecord(entry.total) ? entry.total : null;
    const details = typeof entry.details === 'string' ? entry.details.trim() : '';
    const ouLine = lineValue(entry.overUnder ?? entry.over_under, 1000);
    // A book that publishes only a total line (no label) is still pricing the
    // over/under — same "bare line entry" convention `mapOdds` documents.
    const totalish =
      !BTTS_DETAILS.test(details) &&
      (TOTAL_DETAILS.test(details) ||
        OVER_DETAILS.test(details) ||
        UNDER_DETAILS.test(details) ||
        ouLine != null);

    const quote: ProviderQuote = {
      providerId: resolved.id,
      provider: neutral ? NEUTRAL_BOOK_LABEL : resolved.name,
      neutral,
      home: sideMoney(homeSide) ?? (moneyline ? marketPrice(moneyline.home) : null),
      draw: sideMoney(entry.drawOdds) ?? (moneyline ? marketPrice(moneyline.draw) : null),
      away: sideMoney(awaySide) ?? (moneyline ? marketPrice(moneyline.away) : null),
      spreadLine:
        lineValue(entry.spread, 100) ?? (pointSpread ? marketLine(pointSpread.home, 100) : null),
      homeSpread: sideSpreadOdds(homeSide) ?? (pointSpread ? marketPrice(pointSpread.home) : null),
      awaySpread: sideSpreadOdds(awaySide) ?? (pointSpread ? marketPrice(pointSpread.away) : null),
      totalLine:
        ouLine ?? (total ? (marketLine(total.over, 1000) ?? marketLine(total.under, 1000)) : null),
      // Explicit O/U payouts first, then the site shape's total block, then the
      // bare-entry convention (home money prices the over, away money the under).
      over:
        priceToDecimal(entry.overOdds) ??
        (total ? marketPrice(total.over) : null) ??
        (totalish ? sideMoney(homeSide) : null),
      under:
        priceToDecimal(entry.underOdds) ??
        (total ? marketPrice(total.under) : null) ??
        (totalish ? sideMoney(awaySide) : null),
      homeOpen:
        snapshotValue(homeSide, 'open') ?? (moneyline ? snapshotValue(moneyline.home, 'open') : null),
      awayOpen:
        snapshotValue(awaySide, 'open') ?? (moneyline ? snapshotValue(moneyline.away, 'open') : null),
      details: details || null,
    };

    // A node that carried no price at all is not a quote — dropping it keeps
    // "one book publishes prices" from being reported as two.
    if (
      quote.home == null &&
      quote.draw == null &&
      quote.away == null &&
      quote.spreadLine == null &&
      quote.totalLine == null &&
      quote.over == null &&
      quote.under == null
    ) {
      continue;
    }
    out.push(quote);
  }

  return out;
}

/**
 * ESPN form string → `W`/`D`/`L` letters, oldest first, at most five.
 *
 * Anything that is not a result letter is dropped rather than mapped: a form
 * field that arrives as `"1"`, `"W-W-L"` or a number would otherwise render as
 * a row of meaningless chips. Empty input yields `null` so the card can skip
 * the strip entirely instead of drawing an empty one.
 */
export function normalizeForm(raw: unknown): string[] | null {
  if (typeof raw !== 'string') return null;
  const letters = raw.toUpperCase().replace(/[^WDL]/g, '').split('');
  if (!letters.length) return null;
  return letters.slice(-5);
}

/**
 * ESPN record summary → the string itself, or null.
 *
 * Deliberately unparsed: the same `4-1-3` means W-D-L in soccer, W-L-OTL in
 * hockey and W-L in basketball, so splitting it here would invite the UI to
 * caption the parts wrongly. The card prints it verbatim under "Record".
 */
export function normalizeRecord(raw: unknown): string | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return /^\d{1,3}(?:-\d{1,3}){1,2}$/.test(trimmed) ? trimmed : null;
  }
  return null;
}

// ── Aggregator response contract ─────────────────────────────────────────────

export interface EspnOddsRow {
  /** ESPN event id — also the row's stable id for client joins. */
  event_id: string;
  /** Competition id, for core-API detail reads (`…/events/{id}/competitions/{id}/odds`). */
  competition_id: string | null;
  sport: string;
  league: string;
  /** ESPN board path the row was read from, e.g. `soccer/eng.1`. */
  league_path: string;
  home_team: string;
  away_team: string;
  home_logo: string | null;
  away_logo: string | null;
  kickoff: string | null;
  venue: string | null;
  /**
   * Recent results as ESPN publishes them on the scoreboard: a short string of
   * `W` / `D` / `L` per side, **oldest first**. Verified against the schedule
   * feed (Chelsea's `DLWWL` ends on the 0-2 home defeat that is their latest
   * result), so the last character is the most recent match.
   */
  home_form: string | null;
  away_form: string | null;
  /** Season record exactly as ESPN spells it (`4-1-3`, `10-3`); never parsed here. */
  home_record: string | null;
  away_record: string | null;
  odds: MappedOdds;
  /**
   * Flag-only freemium marker: the first `FREE_MATCHES` rows of a slate are
   * free, the rest are premium. The server never withholds rows — the UI
   * decides what to blur or lock.
   */
  is_premium: boolean;
}

export interface EspnOddsPayload {
  success: boolean;
  bookmaker: string;
  provider: 'espn';
  oddsType: 'prematch';
  /** Board paths that actually produced fixtures. */
  leagues: string[];
  /** Board paths that were requested. */
  requestedLeagues: string[];
  matches: EspnOddsRow[];
  warnings: string[];
  fetchedAt: string;
  error?: string;
}

// ── Core-API betting endpoints ───────────────────────────────────────────────
//
// Base: `sports.core.api.espn.com/v2/sports/{sport}/leagues/{league}`
// Every builder below returns a path the `/api/espn` proxy allowlists for
// `host=core`, or null when a segment is invalid — so a caller can never
// smuggle a traversal into the proxy URL.

/** Must stay identical to `SPORTS` in `api/espn.ts`. */
const CORE_SPORTS = 'soccer|basketball|football|baseball|hockey|tennis|golf|mma|racing';

/** App sport → core-API sport segment (`motorsport` is `racing` upstream). */
export function coreSportSegment(sport: unknown): string | null {
  const s = String(sport ?? '').trim().toLowerCase();
  if (s === 'motorsport') return 'racing';
  return new RegExp(`^(?:${CORE_SPORTS})$`).test(s) ? s : null;
}

/** Must stay identical to `LEAGUE` in `api/espn.ts`. */
function validLeagueSlug(league: unknown): string | null {
  const s = String(league ?? '').trim();
  return /^[a-z0-9][a-z0-9._-]{0,79}$/.test(s) ? s : null;
}

function validNumericId(id: unknown): string | null {
  const s = String(id ?? '').trim();
  return /^\d{1,15}$/.test(s) ? s : null;
}

function validSeason(season: unknown): string | null {
  const s = String(season ?? '').trim();
  return /^\d{4}$/.test(s) ? s : null;
}

function validSeasonType(type: unknown): string | null {
  const s = String(type ?? '').trim();
  return /^\d{1,2}$/.test(s) ? s : null;
}

export interface CoreEventRef {
  sport: unknown;
  league: unknown;
  eventId: unknown;
  competitionId: unknown;
}

function coreEventBase(ref: CoreEventRef): string | null {
  const sport = coreSportSegment(ref.sport);
  const league = validLeagueSlug(ref.league);
  const eventId = validNumericId(ref.eventId);
  const competitionId = validNumericId(ref.competitionId);
  if (!sport || !league || !eventId || !competitionId) return null;
  return `v2/sports/${sport}/leagues/${league}/events/${eventId}/competitions/${competitionId}`;
}

/** Game odds for one event+competition. */
export function coreEventOddsPath(ref: CoreEventRef): string | null {
  const base = coreEventBase(ref);
  return base ? `${base}/odds` : null;
}

/** Win probabilities for one event+competition. */
export function coreProbabilitiesPath(ref: CoreEventRef): string | null {
  const base = coreEventBase(ref);
  return base ? `${base}/probabilities` : null;
}

/** ESPN game predictor for one event+competition. */
export function corePredictorPath(ref: CoreEventRef): string | null {
  const base = coreEventBase(ref);
  return base ? `${base}/predictor` : null;
}

export interface CoreSeasonRef {
  sport: unknown;
  league: unknown;
  season: unknown;
}

function coreSeasonBase(ref: CoreSeasonRef): string | null {
  const sport = coreSportSegment(ref.sport);
  const league = validLeagueSlug(ref.league);
  const season = validSeason(ref.season);
  if (!sport || !league || !season) return null;
  return `v2/sports/${sport}/leagues/${league}/seasons/${season}`;
}

/** Season futures (championship odds, …). */
export function coreFuturesPath(ref: CoreSeasonRef): string | null {
  const base = coreSeasonBase(ref);
  return base ? `${base}/futures` : null;
}

export interface CoreTeamOddsRef extends CoreSeasonRef {
  type: unknown;
  teamId: unknown;
}

function coreTeamOddsBase(ref: CoreTeamOddsRef): string | null {
  const base = coreSeasonBase(ref);
  const type = validSeasonType(ref.type);
  const teamId = validNumericId(ref.teamId);
  if (!base || !type || !teamId) return null;
  return `${base}/types/${type}/teams/${teamId}`;
}

/** Against-the-spread records for one team+season. */
export function coreAtsPath(ref: CoreTeamOddsRef): string | null {
  const base = coreTeamOddsBase(ref);
  return base ? `${base}/ats` : null;
}

/** Team odds records (over/under, …) for one team+season. */
export function coreOddsRecordsPath(ref: CoreTeamOddsRef): string | null {
  const base = coreTeamOddsBase(ref);
  return base ? `${base}/odds-records` : null;
}

// ── Win probabilities ────────────────────────────────────────────────────────

export interface WinProbabilities {
  home: number | null;
  draw: number | null;
  away: number | null;
}

function percentValue(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace('%', '').trim());
  if (!Number.isFinite(n)) return null;
  // Core payloads mix 0-1 shares and 0-100 percentages; normalize to percent.
  const pct = n > 0 && n <= 1 ? n * 100 : n;
  if (pct < 0 || pct > 100) return null;
  return Math.round(pct);
}

/**
 * Tolerant read of a core-API `probabilities` payload. The endpoint answers
 * either a single projection object or a time series — a bare array or a
 * core collection envelope (`{ items: [...] }`) whose entries run oldest to
 * latest. Series are scanned back to front so the freshest usable entry wins;
 * ESPN's key names vary by sport and season, so several spellings are tried
 * and anything missing stays null. Returns null only when no entry parsed
 * either side at all.
 */
export function parseWinProbabilities(payload: unknown): WinProbabilities | null {
  const entries = probabilityEntries(payload);
  for (let i = entries.length - 1; i >= 0; i--) {
    const parsed = readProbabilityEntry(entries[i]);
    if (parsed) return parsed;
  }
  return null;
}

/**
 * The `predictor` (Matchup Predictor) equivalent: same `{ home, draw, away }`
 * read, but the payload nests the chances under team objects (or a
 * `predictor`/`prediction` wrapper) with wider key variety
 * (`winPercentage`, `winChance`, `chance`, `probability`, …). Anything
 * unparseable is null — the caller falls back to `parseWinProbabilities`.
 */
export function parsePredictor(payload: unknown): WinProbabilities | null {
  const entries = probabilityEntries(payload);
  for (let i = entries.length - 1; i >= 0; i--) {
    const parsed = readPredictorEntry(entries[i]);
    if (parsed) return parsed;
  }
  return null;
}

/** Single object → itself; series/envelope → its entries; anything else → []. */
function probabilityEntries(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  const items = payload.items;
  if (Array.isArray(items)) return items.filter(isRecord);
  return [payload];
}

function teamChance(team: unknown): number | null {
  // Records only: a bare `homeTeam: "12"` is a team id, not a 12% chance.
  if (!isRecord(team)) return null;
  return (
    percentValue(team.winPercentage) ??
    percentValue(team.winChance) ??
    percentValue(team.chance) ??
    percentValue(team.probability) ??
    percentValue(team.winProbability) ??
    percentValue(team.prediction)
  );
}

function readProbabilityEntry(entry: Record<string, unknown>): WinProbabilities | null {
  const home =
    percentValue(entry.homeWinPercentage) ??
    percentValue(entry.home) ??
    teamChance(entry.homeTeam);
  const away =
    percentValue(entry.awayWinPercentage) ??
    percentValue(entry.away) ??
    teamChance(entry.awayTeam);
  const draw =
    percentValue(entry.tiePercentage) ??
    percentValue(entry.tieWinPercentage) ??
    percentValue(entry.drawPercentage) ??
    percentValue(entry.draw) ??
    teamChance(entry.tie);
  if (home == null && away == null) return null;
  return { home, draw, away };
}

function readPredictorEntry(entry: Record<string, unknown>): WinProbabilities | null {
  const inner = isRecord(entry.predictor)
    ? entry.predictor
    : isRecord(entry.prediction)
      ? entry.prediction
      : entry;
  const home = teamChance(inner.homeTeam) ?? percentValue(inner.homeWinPercentage) ?? percentValue(inner.home);
  const away = teamChance(inner.awayTeam) ?? percentValue(inner.awayWinPercentage) ?? percentValue(inner.away);
  const draw =
    teamChance(inner.tie) ??
    teamChance(inner.draw) ??
    percentValue(inner.tiePercentage) ??
    percentValue(inner.drawPercentage) ??
    percentValue(inner.tie) ??
    percentValue(inner.draw);
  if (home == null && away == null) return null;
  return { home, draw, away };
}
