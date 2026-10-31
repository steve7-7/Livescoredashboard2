// ESPN odds — browser side of the keyless feed.
//
// The prices are ESPN's own scoreboard-embedded odds, aggregated server-side
// by `/api/matches/odds` from ESPN's public boards. The browser never talks to
// ESPN directly — same-origin only.
//
// The client maps the aggregator's snake_case rows onto the app's `MatchOdds`
// shape (plus spread/total/American detail), and exposes the core-API betting
// detail reads (probabilities, predictor, futures, ATS) through the
// `/api/espn` proxy. See ESPN_ODDS.md.

import { espnApiUrl } from './espnProxy';
import type { MatchOdds, OddsResponse } from './matchOdds';
// Shared with the aggregator: builders, maths and row types. The module is
// runtime-safe in the browser (pure functions only — no fetch/DOM/Deno).
import {
  coreProbabilitiesPath,
  decimalToAmerican,
  parseWinProbabilities,
  type CoreEventRef,
  type EspnOddsRow,
  type MappedOdds,
  type WinProbabilities,
} from '../../../shared/espnOdds';

/** Point-spread market. Structurally identical to `DkSpread` by design. */
export interface EspnSpread {
  line: number | null;
  homeOdds: number | null;
  awayOdds: number | null;
  homeAmerican: string | null;
  awayAmerican: string | null;
}

/** Over/under market. Structurally identical to `DkTotal` by design. */
export interface EspnTotal {
  line: number | null;
  overOdds: number | null;
  underOdds: number | null;
  overAmerican: string | null;
  underAmerican: string | null;
  /**
   * Opening line and payouts, when ESPN published a snapshot — the only
   * honest source of line movement. Null everywhere they were not published.
   */
  openLine?: number | null;
  openOverOdds?: number | null;
  openUnderOdds?: number | null;
}

/**
 * ESPN fixture, as mapped from the aggregator. A superset of the app's
 * `MatchOdds` — every extra field is ignored by consumers that predate it.
 */
export interface EspnMatchOdds extends MatchOdds {
  sport: string;
  homeLogo: string | null;
  awayLogo: string | null;
  venue: string | null;
  eventId: string;
  competitionId: string | null;
  leaguePath: string;
  providerName: string;
  american: { home: string | null; draw: string | null; away: string | null };
  spread: EspnSpread | null;
  total: EspnTotal | null;
  /** Recent results, oldest first (`['D','L','W','W','L']`); empty when unpublished. */
  homeForm: string[];
  awayForm: string[];
  /** Season record verbatim as ESPN spells it — sport-dependent, never parsed. */
  homeRecord: string | null;
  awayRecord: string | null;
  /** Flag-only freemium marker from the server (see `FREE_MATCHES`). */
  isPremium: boolean;
}

export interface EspnOddsResponse extends OddsResponse {
  matches: EspnMatchOdds[];
  provider: 'espn';
  /** Board paths that actually produced fixtures. */
  leagues?: string[];
  /** Non-fatal notes (unknown values ignored, boards that failed). */
  warnings?: string[];
}

export interface EspnOddsOptions {
  /** ESPN board paths (`football/nfl`) or short league keys (`nfl`, `epl`). */
  leagues?: string[];
  /** App `Sport` value — narrows the slate server-side when `leagues` is empty. */
  sport?: string;
  /** Cap rows per board (1-12), enabling multi-day backfill. */
  perLeague?: number;
  /** Day offsets to scan when `perLeague` is set (1-10). */
  days?: number;
  /** Cap total rows (default 48). */
  limit?: number;
  /** Accepted for provider symmetry; ESPN serves pre-match odds only. */
  oddsType?: 'prematch' | 'live';
  /** Abort after this many ms (default 15000 — the server fans out). */
  timeoutMs?: number;
}

export const ESPN_ODDS_ENDPOINT = '/api/matches/odds';
const BOOKMAKER = 'ESPN';

export function buildEspnOddsUrl(opts: EspnOddsOptions = {}): string {
  const params = new URLSearchParams();
  if (opts.leagues?.length) params.set('leagues', opts.leagues.join(','));
  else if (opts.sport && opts.sport !== 'all') params.set('sports', opts.sport);
  if (opts.perLeague != null) params.set('perLeague', String(opts.perLeague));
  if (opts.days != null) params.set('days', String(opts.days));
  if (opts.limit != null) params.set('limit', String(opts.limit));
  const qs = params.toString();
  return qs ? `${ESPN_ODDS_ENDPOINT}?${qs}` : ESPN_ODDS_ENDPOINT;
}

const inflight = new Map<string, Promise<EspnOddsResponse>>();

function failure(oddsType: string, error: string, warnings?: string[]): EspnOddsResponse {
  return {
    success: false,
    bookmaker: BOOKMAKER,
    provider: 'espn',
    oddsType,
    matches: [],
    error,
    warnings,
  };
}

function decimalOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 1 ? value : null;
}

function lineOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

/**
 * Map one aggregator row onto the app's odds shape. Returns null when the row
 * is unusable (missing sides, or no market at all survived) so a reshaped
 * upstream degrades to "fewer rows" instead of a crash.
 */
/**
 * Form string → per-match letters. The aggregator already normalises to `W`/`D`
 * /`L`; this re-checks so a stale or third-party payload cannot put junk on the
 * card, and keeps the array empty (not `['']`) when there is nothing to show.
 */
function formToArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  return raw.toUpperCase().match(/[WDL]/g)?.slice(-5) ?? [];
}

export function espnRowToMatchOdds(row: EspnOddsRow): EspnMatchOdds | null {
  if (!row || typeof row.home_team !== 'string' || !row.home_team || typeof row.away_team !== 'string' || !row.away_team) {
    return null;
  }
  // Partial at runtime: the payload is cast, not validated, so a reshaped
  // upstream may omit the whole `odds` node.
  const odds: Partial<MappedOdds> = row.odds ?? {};
  const homeOdds = decimalOrNull(odds.home);
  const drawOdds = decimalOrNull(odds.draw);
  const awayOdds = decimalOrNull(odds.away);
  const spreadLine = lineOrNull(odds.spread);
  const spreadHome = decimalOrNull(odds.spread_home_odds);
  const spreadAway = decimalOrNull(odds.spread_away_odds);
  const totalLine = lineOrNull(odds.over_under);
  const overOdds = decimalOrNull(odds.over_odds);
  const underOdds = decimalOrNull(odds.under_odds);
  // Opening snapshot — carried through so the panel can show movement
  // instead of recomputing it from the current price.
  const totalOpenLine = lineOrNull(odds.over_under_open);
  const overOpenOdds = decimalOrNull(odds.over_odds_open);
  const underOpenOdds = decimalOrNull(odds.under_odds_open);

  if (homeOdds == null && awayOdds == null && spreadLine == null && totalLine == null) return null;

  const spread: EspnSpread | null =
    spreadLine == null && spreadHome == null && spreadAway == null
      ? null
      : {
          line: spreadLine,
          homeOdds: spreadHome,
          awayOdds: spreadAway,
          homeAmerican: decimalToAmerican(spreadHome),
          awayAmerican: decimalToAmerican(spreadAway),
        };
  const total: EspnTotal | null =
    totalLine == null && overOdds == null && underOdds == null
      ? null
      : {
          line: totalLine,
          overOdds,
          underOdds,
          overAmerican: decimalToAmerican(overOdds),
          underAmerican: decimalToAmerican(underOdds),
          openLine: totalOpenLine,
          openOverOdds: overOpenOdds,
          openUnderOdds: underOpenOdds,
        };

  return {
    id: String(row.event_id ?? `${row.home_team}|${row.away_team}`),
    sport: String(row.sport ?? ''),
    homeTeam: row.home_team,
    awayTeam: row.away_team,
    league: typeof row.league === 'string' && row.league ? row.league : 'ESPN',
    leaguePath: String(row.league_path ?? ''),
    kickoffAt: typeof row.kickoff === 'string' ? row.kickoff : undefined,
    venue: textOrNull(row.venue),
    homeLogo: textOrNull(row.home_logo),
    awayLogo: textOrNull(row.away_logo),
    eventId: String(row.event_id ?? ''),
    competitionId: textOrNull(row.competition_id),
    providerName: typeof odds.provider === 'string' && odds.provider ? odds.provider : BOOKMAKER,
    homeOdds,
    drawOdds,
    awayOdds,
    american: {
      home: decimalToAmerican(homeOdds),
      draw: decimalToAmerican(drawOdds),
      away: decimalToAmerican(awayOdds),
    },
    spread,
    total,
    homeForm: formToArray(row.home_form),
    awayForm: formToArray(row.away_form),
    homeRecord: textOrNull(row.home_record),
    awayRecord: textOrNull(row.away_record),
    isPremium: row.is_premium === true,
  };
}

/**
 * Fetch ESPN odds for a slate.
 *
 * Never throws — an unreachable aggregator or a reshaped payload resolves to
 * `{ success: false }` so the caller falls back to the next odds provider.
 */
export async function fetchEspnOdds(opts: EspnOddsOptions = {}): Promise<EspnOddsResponse> {
  const oddsType = 'prematch';
  const url = buildEspnOddsUrl(opts);
  const existing = inflight.get(url);
  if (existing) return existing;

  const promise = (async (): Promise<EspnOddsResponse> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 15000);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        signal: controller.signal,
      });
      const text = await res.text();
      let payload: any = null;
      try {
        payload = text ? JSON.parse(text) : null;
      } catch {
        return failure(oddsType, 'Invalid response from the ESPN odds endpoint');
      }
      const warnings = Array.isArray(payload?.warnings) ? payload.warnings : undefined;
      if (!payload?.success || !Array.isArray(payload.matches)) {
        return failure(oddsType, payload?.error ?? `HTTP ${res.status}`, warnings);
      }
      const matches = (payload.matches as EspnOddsRow[])
        .map((row) => espnRowToMatchOdds(row))
        .filter((m): m is EspnMatchOdds => m != null);
      if (!matches.length) {
        return failure(oddsType, 'No usable ESPN odds rows', warnings);
      }
      return {
        success: true,
        bookmaker: payload.bookmaker || BOOKMAKER,
        provider: 'espn',
        oddsType,
        matches,
        leagues: Array.isArray(payload.leagues) ? payload.leagues : undefined,
        warnings,
      };
    } catch (e) {
      const timedOut = e instanceof Error && e.name === 'AbortError';
      return failure(
        oddsType,
        timedOut ? 'ESPN odds request timed out' : e instanceof Error ? e.message : 'Network error',
      );
    } finally {
      clearTimeout(timer);
      inflight.delete(url);
    }
  })();

  inflight.set(url, promise);
  return promise;
}

// ── Core-API betting detail ──────────────────────────────────────────────────

/**
 * Thin read of one core-API betting resource. The path MUST come from a
 * `shared/espnOdds.ts` builder (`corePredictorPath`, `coreFuturesPath`,
 * `coreAtsPath`, `coreOddsRecordsPath`, …) — those are assertion-tested
 * against the `/api/espn` allowlist. Anything else 400s server-side and
 * resolves to null here. Never throws.
 */
export async function fetchCoreBetting(path: string, timeoutMs = 8000): Promise<unknown> {
  if (typeof path !== 'string' || !path) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(espnApiUrl(path, { lang: 'en' }, 'core'), {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export type { WinProbabilities };

/**
 * Win probabilities for one fixture, in whole percent. Resolves to null when
 * the ref is invalid, the read fails, or ESPN publishes nothing for the
 * fixture — the caller renders "no probabilities" rather than an error.
 */
export async function fetchWinProbabilities(
  ref: CoreEventRef & { timeoutMs?: number },
): Promise<WinProbabilities | null> {
  const path = coreProbabilitiesPath(ref);
  if (!path) return null;
  return parseWinProbabilities(await fetchCoreBetting(path, ref.timeoutMs));
}
