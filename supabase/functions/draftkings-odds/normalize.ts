// ─────────────────────────────────────────────────────────────────────────────
// DraftKings → ScoreHub odds normalizer.
//
// ⚠️  UNOFFICIAL FEED — READ DRAFTKINGS_ODDS.md BEFORE TOUCHING THIS.
//
// DraftKings has no public API. This module parses the same JSON that powers
// sportsbook.draftkings.com (`/sites/{site}/api/v5/eventgroups/{id}`), which is
// undocumented, unversioned, geo-gated and against DraftKings' Terms of Service.
// Everything here is therefore written to degrade instead of throw:
//
//   • Field names are read through optional chains and never assumed present.
//   • Market kinds are matched by *label text* first and category id second —
//     the numeric ids (487 moneyline, 488 spread, 489 total) have moved before.
//   • Teams are resolved by name, with the position of a team inside
//     `event.name` as the fallback, because DraftKings abbreviates side names
//     inconsistently ("WAS Wizards" for "Washington Wizards").
//   • Anything unrecognised is dropped and reported in `warnings` rather than
//     silently producing a wrong price. A missing line is recoverable; a
//     mislabelled one is not.
//
// The module is deliberately free of Deno globals so the exact same code is
// exercised by vitest from src/app/services/draftKingsNormalize.test.ts. Keep
// it that way: `npm run typecheck` follows that import into this file.
// ─────────────────────────────────────────────────────────────────────────────

/** Market kinds ScoreHub surfaces. Player props are parsed out and ignored. */
export type DkMarketKind = 'moneyline' | 'spread' | 'total';

export interface DkLeague {
  /** Route/param key, e.g. `nfl`. */
  key: string;
  /**
   * DraftKings `eventGroupId`. These are *not* stable identifiers — DraftKings
   * has renumbered leagues before, so a 404/empty payload for one of them is a
   * "go look at the sportsbook URL and update this table" signal, not a bug in
   * the normalizer. Override at runtime with `?eventGroupId=` to test a new one
   * without redeploying.
   */
  eventGroupId: number;
  /** Display label used for `MatchOdds.league`. */
  label: string;
  /** The app's `Sport` value this league belongs to. */
  sport: string;
  /**
   * True when `teamName1` is the home side. US leagues list fixtures as
   * "Away at Home" (so teamName1 is the visitor); soccer lists "Home v Away".
   * Only used as a fallback when `event.name` cannot be split.
   */
  homeIsTeamName1: boolean;
}

/**
 * League table. Ids cross-checked against several independent scrapers; they
 * agree on the US four, which are the highest-volume leagues for this app.
 */
export const DK_LEAGUES: Record<string, DkLeague> = {
  nfl: { key: 'nfl', eventGroupId: 88808, label: 'NFL', sport: 'football', homeIsTeamName1: false },
  nba: { key: 'nba', eventGroupId: 42648, label: 'NBA', sport: 'basketball', homeIsTeamName1: false },
  nhl: { key: 'nhl', eventGroupId: 42133, label: 'NHL', sport: 'hockey', homeIsTeamName1: false },
  mlb: { key: 'mlb', eventGroupId: 84240, label: 'MLB', sport: 'baseball', homeIsTeamName1: false },
  epl: { key: 'epl', eventGroupId: 40253, label: 'Premier League', sport: 'soccer', homeIsTeamName1: true },
  ucl: { key: 'ucl', eventGroupId: 40685, label: 'Champions League', sport: 'soccer', homeIsTeamName1: true },
  laliga: { key: 'laliga', eventGroupId: 40031, label: 'La Liga', sport: 'soccer', homeIsTeamName1: true },
  bundesliga: { key: 'bundesliga', eventGroupId: 40481, label: 'Bundesliga', sport: 'soccer', homeIsTeamName1: true },
  seriea: { key: 'seriea', eventGroupId: 40030, label: 'Serie A', sport: 'soccer', homeIsTeamName1: true },
};

/**
 * Leagues fetched when the caller does not name any. Kept deliberately short:
 * every entry is one upstream request to a host that rate-limits and bot-gates,
 * so the default slate trades coverage for not getting the function's IP burnt.
 */
export const DEFAULT_DK_LEAGUES = ['nfl', 'nba', 'nhl', 'mlb', 'epl', 'ucl'] as const;

/** App `Sport` → DraftKings leagues. Tennis has no confirmed event group. */
export const SPORT_TO_DK_LEAGUES: Record<string, string[]> = {
  football: ['nfl'],
  basketball: ['nba'],
  hockey: ['nhl'],
  baseball: ['mlb'],
  soccer: ['epl', 'ucl', 'laliga', 'bundesliga', 'seriea'],
  all: [...DEFAULT_DK_LEAGUES],
};

// ── Odds maths ───────────────────────────────────────────────────────────────

/**
 * American → decimal. `-105` → 1.952, `+145` → 2.45.
 * DraftKings usually also sends `oddsDecimal`, so this is the fallback for
 * payloads that omit it (older `v3` event responses do).
 */
export function americanToDecimal(american: string | number | null | undefined): number | null {
  if (american == null || american === '') return null;
  const n = typeof american === 'number' ? american : parseInt(String(american).replace('+', ''), 10);
  if (!Number.isFinite(n) || n === 0) return null;
  const decimal = n > 0 ? n / 100 + 1 : 100 / Math.abs(n) + 1;
  return round(decimal, 3);
}

function round(value: number, places: number): number {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

/**
 * Trust `oddsDecimal` when it is a plausible price, else convert the American
 * string. Guards against the `0` / `null` DraftKings emits for a suspended
 * selection, which would otherwise render as a 0.00 "price".
 */
export function toDecimal(outcome: RawOutcome): number | null {
  const decimal = Number(outcome?.oddsDecimal);
  if (Number.isFinite(decimal) && decimal > 1) return round(decimal, 3);
  return americanToDecimal(outcome?.oddsAmerican);
}

// ── Raw payload shapes (all optional — nothing here is guaranteed) ───────────

export interface RawOutcome {
  label?: string;
  participant?: string;
  oddsAmerican?: string | number;
  oddsDecimal?: number;
  oddsFractional?: string;
  line?: number | null;
  oddsNormalized?: number;
  probability?: number;
}

export interface RawOffer {
  offerId?: number | string;
  providerOfferId?: number | string;
  eventId?: number | string;
  /** Market label, e.g. "Moneyline", "Point Spread", "Game Total". */
  label?: string;
  market?: string;
  isSuspended?: boolean;
  isOpen?: boolean;
  outcomes?: RawOutcome[];
}

export interface RawEvent {
  eventId?: number | string;
  name?: string;
  teamName1?: string;
  teamName2?: string;
  startDate?: string;
  state?: string;
  venue?: string;
}

export interface RawEventGroup {
  name?: string;
  categoryId?: number;
  isLive?: boolean;
  events?: RawEvent[];
  offerCategories?: unknown;
  offers?: unknown;
}

// ── Normalized output ────────────────────────────────────────────────────────

/** Point-spread market for one fixture. `line` is the home side's handicap. */
export interface DkSpread {
  line: number | null;
  homeOdds: number | null;
  awayOdds: number | null;
  homeAmerican: string | null;
  awayAmerican: string | null;
}

/** Over/under market for one fixture. */
export interface DkTotal {
  line: number | null;
  overOdds: number | null;
  underOdds: number | null;
  overAmerican: string | null;
  underAmerican: string | null;
}

/**
 * Superset of the app's `MatchOdds`: the three moneyline prices the existing
 * UI already renders, plus the American-format and spread/total detail that
 * only DraftKings supplies. Extra fields are ignored by older consumers.
 */
export interface DkMatchOdds {
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  kickoffAt?: string;
  homeOdds: number | null;
  drawOdds: number | null;
  awayOdds: number | null;
  /** DraftKings' own event id — stable enough to deep-link to the fixture. */
  dkEventId: string;
  deepLink: string;
  state?: string;
  /** American-format moneyline, for users who read -110 rather than 1.91. */
  american: { home: string | null; draw: string | null; away: string | null };
  spread: DkSpread | null;
  total: DkTotal | null;
  /** Which of `moneyline` / `spread` / `total` were actually found. */
  markets: DkMarketKind[];
  /** ISO timestamp of the offer's own `lastUpdate` when DraftKings sent one. */
  updatedAt?: string;
}

export interface NormalizeResult {
  matches: DkMatchOdds[];
  /** Non-fatal problems, surfaced to the client for the odds footnote/logs. */
  warnings: string[];
}

// ── Team-name matching ───────────────────────────────────────────────────────

const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();

/** Words long enough to identify a side; drops "fc", "was", "okc", "la". */
const tokens = (s: string) => norm(s).split(' ').filter((t) => t.length >= 4);

/**
 * Are two team strings the same side?
 *
 * DraftKings abbreviates freely ("WAS Wizards", "OKC Thunder", "Man City"), so
 * equality and containment are not enough. Token overlap is, but the threshold
 * has to be strict: at 0.5 "Los Angeles Lakers" would match "Los Angeles
 * Clippers" on the shared city, which is exactly the kind of silent wrong-price
 * bug this module exists to avoid. 0.6 rejects that pair (1 shared of 2) while
 * still accepting "LA Lakers" ↔ "Los Angeles Lakers".
 */
export function sameTeam(a?: string | null, b?: string | null): boolean {
  const na = norm(a ?? '');
  const nb = norm(b ?? '');
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const ta = tokens(na);
  const tb = tokens(nb);
  if (!ta.length || !tb.length) return false;
  const shared = ta.filter((t) => tb.includes(t)).length;
  return shared > 0 && shared >= Math.min(ta.length, tb.length) * 0.6;
}

interface SplitName {
  /** Teams in the order they appear in the fixture title. */
  order: [string, string];
  /** `at` → "Away at Home" (US); `vs` → "Home v Away" (soccer). */
  sep: 'at' | 'vs';
}

/** Split "Patriots at Seahawks" / "Arsenal v Chelsea" into its two sides. */
export function splitEventName(name?: string | null): SplitName | null {
  if (!name) return null;
  const at = name.split(/\s+at\s+/i);
  if (at.length === 2 && at[0].trim() && at[1].trim()) {
    return { order: [at[0].trim(), at[1].trim()], sep: 'at' };
  }
  const vs = name.split(/\s+v(?:s\.?)?\s+/i);
  if (vs.length === 2 && vs[0].trim() && vs[1].trim()) {
    return { order: [vs[0].trim(), vs[1].trim()], sep: 'vs' };
  }
  return null;
}

interface ResolvedTeams {
  home: string;
  away: string;
  /** Title order — used as the positional fallback for unlabelled outcomes. */
  order: [string, string];
}

/**
 * Which side is home?
 *
 * The fixture title is the authority: US sports read "Away at Home", soccer
 * reads "Home v Away". `teamName1`/`teamName2` are preferred for *spelling*
 * (they are the canonical names the rest of the app joins on) but not for
 * ordering, because their order follows the title, not a fixed home-first rule.
 */
export function resolveTeams(event: RawEvent, league: DkLeague): ResolvedTeams {
  const t1 = event.teamName1 ?? '';
  const t2 = event.teamName2 ?? '';
  const split = splitEventName(event.name);

  if (split) {
    const [first, second] = split.order;
    const homeTitle = split.sep === 'at' ? second : first;
    const awayTitle = split.sep === 'at' ? first : second;
    // Prefer the canonical spelling when one of teamName1/2 clearly is that side.
    const canonical = (title: string, other: string) =>
      sameTeam(title, t1) && !sameTeam(title, t2) ? t1
      : sameTeam(title, t2) && !sameTeam(title, t1) ? t2
      : title || other;
    return {
      home: canonical(homeTitle, awayTitle),
      away: canonical(awayTitle, homeTitle),
      order: split.order,
    };
  }

  // No parseable title — fall back to the league's naming convention.
  const home = league.homeIsTeamName1 ? t1 : t2;
  const away = league.homeIsTeamName1 ? t2 : t1;
  return {
    home: home || away || t1 || t2,
    away: away || home || t2 || t1,
    order: [t1 || home, t2 || away],
  };
}

// ── Market classification ────────────────────────────────────────────────────

/** Player-prop offers carry event ids too, so they must be rejected by name. */
const PROP_PATTERN =
  /player|prop|passing|rushing|receiving|rebounds|assists|strikeouts|\bhits?\b|yards|batter|pitcher|home runs|\brbis?\b|shots|goalscorer|anytime|first scorer|cards|corner/i;

const MONEYLINE_PATTERN = /money ?line|match result|\b1x2\b|\b3-?way\b/i;
const SPREAD_PATTERN = /point spread|\bspread\b|puck line|run line|goal line|handicap/i;
const TOTAL_PATTERN = /game total|\btotals?\b|over\/?under|\bo\/u\b/i;

/**
 * Classify an offer as moneyline / spread / total, or null to drop it.
 *
 * The offer's own `label` is tested first and on its own. That ordering matters:
 * DraftKings wraps all three markets in a category called "Game Lines", so
 * matching against `label + category` would classify a "Total" offer as a
 * moneyline on the strength of the word "line" in its parent. The category is
 * only consulted when the label says nothing, and the numeric category id only
 * when neither does — the ids have moved before (player props have been 492,
 * then 583, then 1215) while the labels have not.
 */
export function classifyMarket(
  label: string | undefined,
  category: string | undefined,
  categoryId?: number | null,
): DkMarketKind | null {
  // Props are rejected on the combined text on purpose: a prop offer is often
  // labelled just "Total Points" or "Spread", and only its parent category
  // ("Player Props") gives it away.
  if (PROP_PATTERN.test(`${label ?? ''} ${category ?? ''}`)) return null;

  for (const text of [label, category]) {
    if (!text?.trim()) continue;
    if (MONEYLINE_PATTERN.test(text)) return 'moneyline';
    if (SPREAD_PATTERN.test(text)) return 'spread';
    if (TOTAL_PATTERN.test(text)) return 'total';
  }

  if (categoryId === 487) return 'moneyline';
  if (categoryId === 488) return 'spread';
  if (categoryId === 489) return 'total';
  return null;
}

// ── Offer extraction ─────────────────────────────────────────────────────────

interface CollectedOffer {
  offer: RawOffer;
  market: DkMarketKind;
  category: string;
  /** Event id from the offer itself, or inherited from its position. */
  eventId?: string;
  /** Index within its per-event group, for the positional fallback. */
  position?: number;
}

/**
 * Find the `eventGroup` object. DraftKings has served this both bare and nested
 * under `eventGroupsResp`, so look for the node that actually carries the two
 * arrays we need instead of hardcoding a path.
 */
export function findEventGroup(payload: unknown): RawEventGroup | null {
  const seen = new Set<unknown>();
  const stack: unknown[] = [payload];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== 'object' || seen.has(node)) continue;
    seen.add(node);
    const record = node as Record<string, unknown>;
    if (Array.isArray(record.events) && (record.offerCategories || record.offers)) {
      return record as unknown as RawEventGroup;
    }
    for (const value of Object.values(record)) {
      if (value && typeof value === 'object') stack.push(value);
    }
  }
  return null;
}

/**
 * Is this node an offer?
 *
 * Deliberately a plain boolean rather than a `node is RawOffer` guard: every
 * RawOffer property is optional, so a type predicate makes TypeScript narrow the
 * *negative* branch to `never` and the rest of the walker stops typechecking.
 */
const isOffer = (node: unknown): boolean => {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return false;
  const record = node as Record<string, unknown>;
  return Array.isArray(record.outcomes) && (record.outcomes as unknown[]).length > 0;
};

/**
 * Walk the payload collecting classified offers.
 *
 * Two shapes are handled:
 *  1. Flat — each offer carries its own `eventId`.
 *  2. Nested — `offerSubcategory.offers` is an array *of arrays*, where the
 *     outer index is the position of the event in `eventGroup.events` and the
 *     inner array holds that event's markets. This is the shape the live
 *     endpoint actually returns, and it carries no event id on the offers, so
 *     the index is the only join available.
 */
export function collectOffers(group: RawEventGroup, events: RawEvent[]): CollectedOffer[] {
  const out: CollectedOffer[] = [];
  const eventIds = events.map((e) => (e.eventId == null ? undefined : String(e.eventId)));

  const push = (offer: RawOffer, category: string, categoryId: number | null, position?: number) => {
    const market = classifyMarket(offer.label ?? offer.market, category, categoryId);
    if (!market) return;
    if (offer.isSuspended === true || offer.isOpen === false) return;
    const own = offer.eventId == null ? undefined : String(offer.eventId);
    const inherited = position != null ? eventIds[position] : undefined;
    const eventId = own ?? inherited;
    if (!eventId) return;
    out.push({ offer, market, category, eventId, position });
  };

  const walk = (node: unknown, category: string, categoryId: number | null): void => {
    if (!node || typeof node !== 'object') return;

    if (Array.isArray(node)) {
      for (const item of node) walk(item, category, categoryId);
      return;
    }

    const record = node as Record<string, unknown>;

    if (isOffer(record)) {
      push(record as RawOffer, category, categoryId);
      return; // never descend into an offer's own outcomes
    }

    // A category/subcategory node refines the context for everything below it.
    const nextCategory =
      record.name != null || record.offerCategory != null
        ? String(record.name ?? record.offerCategory ?? category)
        : category;
    const nextCategoryId = record.offerCategoryId != null ? Number(record.offerCategoryId) : categoryId;

    for (const [key, value] of Object.entries(record)) {
      // Shape 2: array-of-arrays keyed by event position.
      if (key === 'offers' && Array.isArray(value) && value.length && Array.isArray(value[0])) {
        value.forEach((inner, index) => {
          const list = Array.isArray(inner) ? inner : [inner];
          for (const item of list) {
            if (isOffer(item)) push(item as RawOffer, nextCategory, nextCategoryId, index);
            else walk(item, nextCategory, nextCategoryId);
          }
        });
        continue;
      }
      walk(value, nextCategory, nextCategoryId);
    }
  };

  walk(group.offerCategories ?? group.offers, group.name ?? '', null);
  // Some payloads hang offers directly off the group with no category wrapper.
  if (!out.length && group.offers) walk(group.offers, group.name ?? '', null);
  return out;
}

// ── Outcome → side assignment ────────────────────────────────────────────────

export type Side = 'home' | 'away' | 'draw';

/**
 * Assign each outcome to a side.
 *
 * Name matching wins; when a name is missing or ambiguous the outcome's
 * position falls back to the order the teams appear in the fixture title, which
 * is how DraftKings lists them. If two outcomes claim the same side the
 * assignment is discarded rather than guessed — an unknown line is better than
 * an inverted one.
 */
export function assignSides(
  outcomes: RawOutcome[],
  teams: ResolvedTeams,
): Map<number, Side> {
  const assigned = new Map<number, Side>();
  const used = new Set<Side>();

  const score = (name: string, side: Side) => {
    if (side === 'draw') return 0;
    const target = side === 'home' ? teams.home : teams.away;
    if (!name || !target) return 0;
    if (norm(name) === norm(target)) return 3;
    if (sameTeam(name, target)) return 2;
    return 0;
  };

  // Pass 1: confident name matches, best side first.
  const candidates = outcomes
    .map((outcome, index) => {
      const label = String(outcome?.participant ?? outcome?.label ?? '').trim();
      if (/^(draw|tie|x)$/i.test(label)) return { index, side: 'draw' as Side, score: 3 };
      const home = score(label, 'home');
      const away = score(label, 'away');
      if (home === away) return null;
      const side: Side = home > away ? 'home' : 'away';
      return { index, side, score: Math.max(home, away) };
    })
    .filter((c): c is { index: number; side: Side; score: number } => c != null && c.score >= 2)
    .sort((a, b) => b.score - a.score);

  for (const c of candidates) {
    if (used.has(c.side)) continue;
    assigned.set(c.index, c.side);
    used.add(c.side);
  }

  // Pass 2: positional fallback for anything still unassigned.
  const orderSides: Side[] = [
    sameTeam(teams.order[0], teams.away) ? 'away' : 'home',
    sameTeam(teams.order[0], teams.away) ? 'home' : 'away',
    'draw',
  ];
  outcomes.forEach((outcome, index) => {
    if (assigned.has(index)) return;
    const label = String(outcome?.participant ?? outcome?.label ?? '').trim();
    if (/^(draw|tie|x)$/i.test(label) && !used.has('draw')) {
      assigned.set(index, 'draw');
      used.add('draw');
      return;
    }
    const side = orderSides[index];
    if (side && !used.has(side)) {
      assigned.set(index, side);
      used.add(side);
    }
  });

  return assigned;
}

const americanLabel = (outcome?: RawOutcome): string | null => {
  const raw = outcome?.oddsAmerican;
  if (raw == null || raw === '') return null;
  const n = typeof raw === 'number' ? raw : parseInt(String(raw).replace('+', ''), 10);
  if (!Number.isFinite(n) || n === 0) return null;
  return n > 0 ? `+${n}` : String(n);
};

// ── Entry point ──────────────────────────────────────────────────────────────

export interface NormalizeOptions {
  league: DkLeague;
  /** `prematch` keeps not-yet-started fixtures; `live` keeps in-play ones. */
  oddsType?: 'prematch' | 'live';
  /** Cap events per league so one slate cannot balloon the payload. */
  limit?: number;
  /** Markets to keep. Defaults to all three. */
  markets?: DkMarketKind[];
}

/**
 * Turn one DraftKings event-group payload into ScoreHub fixtures.
 *
 * Never throws: a payload DraftKings has reshaped yields `{ matches: [], warnings: [...] }`
 * so the caller can fall back to the next odds provider instead of erroring.
 */
export function normalizeEventGroup(payload: unknown, options: NormalizeOptions): NormalizeResult {
  const warnings: string[] = [];
  const { league, oddsType = 'prematch', limit = 50 } = options;
  const wanted = options.markets?.length ? new Set(options.markets) : null;

  const group = findEventGroup(payload);
  if (!group) {
    return { matches: [], warnings: [`${league.key}: response had no eventGroup (shape changed or request was blocked)`] };
  }

  const events = Array.isArray(group.events) ? group.events : [];
  if (!events.length) {
    return { matches: [], warnings: [`${league.key}: eventGroup contained no events (off-season or wrong eventGroupId)`] };
  }

  const collected = collectOffers(group, events);
  if (!collected.length) {
    return { matches: [], warnings: [`${league.key}: no moneyline/spread/total offers recognised`] };
  }

  // Group offers by event id.
  const byEvent = new Map<string, CollectedOffer[]>();
  for (const item of collected) {
    const list = byEvent.get(item.eventId!) ?? [];
    list.push(item);
    byEvent.set(item.eventId!, list);
  }

  const matches: DkMatchOdds[] = [];
  let skippedState = 0;

  for (const event of events) {
    if (matches.length >= limit) break;
    const eventId = event.eventId == null ? undefined : String(event.eventId);
    if (!eventId) continue;
    const offers = byEvent.get(eventId);
    if (!offers?.length) continue;

    // DraftKings marks fixtures NOT_STARTED / STARTED / ENDED / SETTLED /
    // CANCELLED. Pre-match means "has not kicked off AND still will": an ended
    // or cancelled fixture must not be priced as upcoming just because it is
    // not in play. An absent state is treated as upcoming, because the
    // eventgroups endpoint is a pre-game feed.
    const state = String(event.state ?? '').toUpperCase();
    const started = state === 'STARTED' || state === 'IN_PROGRESS' || state === 'LIVE';
    const closed = ['ENDED', 'SETTLED', 'FINAL', 'COMPLETE', 'CANCELLED', 'CANCELED', 'POSTPONED', 'ABANDONED'].includes(state);
    if (oddsType === 'prematch' && (started || closed)) { skippedState++; continue; }
    if (oddsType === 'live' && !started) { skippedState++; continue; }

    const teams = resolveTeams(event, league);
    if (!teams.home || !teams.away || sameTeam(teams.home, teams.away)) {
      warnings.push(`${league.key}: could not resolve both sides of "${event.name ?? eventId}"`);
      continue;
    }

    const american = { home: null as string | null, draw: null as string | null, away: null as string | null };
    let homeOdds: number | null = null;
    let drawOdds: number | null = null;
    let awayOdds: number | null = null;
    let spread: DkSpread | null = null;
    let total: DkTotal | null = null;
    const found = new Set<DkMarketKind>();
    let updatedAt: string | undefined;

    for (const { offer, market } of offers) {
      if (wanted && !wanted.has(market)) continue;
      const outcomes = Array.isArray(offer.outcomes) ? offer.outcomes : [];
      if (!outcomes.length) continue;
      found.add(market);
      const stamp = (offer as Record<string, unknown>).lastUpdate ?? (offer as Record<string, unknown>).updatedAt;
      if (typeof stamp === 'string' && stamp) updatedAt = stamp;

      if (market === 'moneyline') {
        const sides = assignSides(outcomes, teams);
        outcomes.forEach((outcome, index) => {
          const side = sides.get(index);
          const price = toDecimal(outcome);
          if (!side || price == null) return;
          if (side === 'home' && homeOdds == null) { homeOdds = price; american.home = americanLabel(outcome); }
          else if (side === 'away' && awayOdds == null) { awayOdds = price; american.away = americanLabel(outcome); }
          else if (side === 'draw' && drawOdds == null) { drawOdds = price; american.draw = americanLabel(outcome); }
        });
        continue;
      }

      if (market === 'spread') {
        const sides = assignSides(outcomes, teams);
        const next: DkSpread = { line: null, homeOdds: null, awayOdds: null, homeAmerican: null, awayAmerican: null };
        let awayLine: number | null = null;
        outcomes.forEach((outcome, index) => {
          const side = sides.get(index);
          const price = toDecimal(outcome);
          if (!side || side === 'draw' || price == null) return;
          const line = Number(outcome.line);
          if (side === 'home') {
            next.homeOdds = price;
            next.homeAmerican = americanLabel(outcome);
            // The home handicap is what "the line" means for a fixture.
            if (Number.isFinite(line)) next.line = line;
          } else {
            next.awayOdds = price;
            next.awayAmerican = americanLabel(outcome);
            if (Number.isFinite(line)) awayLine = line;
          }
        });
        // DraftKings prices both sides of the handicap. If only the away side
        // survived normalization, mirror it: away +3.5 ⇒ home -3.5.
        if (next.line == null && awayLine != null) next.line = -awayLine;
        if (next.homeOdds != null || next.awayOdds != null) spread = next;
        continue;
      }

      // total
      const next: DkTotal = { line: null, overOdds: null, underOdds: null, overAmerican: null, underAmerican: null };
      for (const outcome of outcomes) {
        const label = String(outcome?.participant ?? outcome?.label ?? '').toLowerCase();
        const price = toDecimal(outcome);
        const line = Number(outcome.line);
        if (Number.isFinite(line) && next.line == null) next.line = line;
        if (price == null) continue;
        if (label.startsWith('over') || label === 'o') { next.overOdds = price; next.overAmerican = americanLabel(outcome); }
        else if (label.startsWith('under') || label === 'u') { next.underOdds = price; next.underAmerican = americanLabel(outcome); }
      }
      if (next.overOdds != null || next.underOdds != null) total = next;
    }

    // A fixture with no moneyline at all is not usable by the existing UI,
    // which renders exactly three prices.
    if (homeOdds == null && awayOdds == null) {
      warnings.push(`${league.key}: "${event.name ?? eventId}" had no usable moneyline`);
      continue;
    }

    matches.push({
      id: eventId,
      dkEventId: eventId,
      homeTeam: teams.home,
      awayTeam: teams.away,
      league: group.name?.trim() || league.label,
      kickoffAt: event.startDate || undefined,
      homeOdds,
      drawOdds,
      awayOdds,
      deepLink: `https://sportsbook.draftkings.com/event/${eventId}`,
      state: state || undefined,
      american,
      spread,
      total,
      markets: (['moneyline', 'spread', 'total'] as DkMarketKind[]).filter((m) => found.has(m)),
      updatedAt,
    });
  }

  if (skippedState) {
    warnings.push(`${league.key}: skipped ${skippedState} fixture(s) outside the requested oddsType`);
  }
  if (!matches.length) {
    warnings.push(`${league.key}: no fixtures survived normalization`);
  }

  return { matches, warnings };
}
