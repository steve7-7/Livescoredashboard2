// DraftKings odds — browser side of the unofficial feed.
//
// ⚠️  UNOFFICIAL. DraftKings has no public API; these prices are scraped from
//     the JSON that powers sportsbook.draftkings.com by the
//     `draftkings-odds` Supabase edge function. See DRAFTKINGS_ODDS.md for the
//     ToS/geo-blocking caveats and the kill switches.
//
// The browser never talks to DraftKings directly: the host sends no
// Access-Control-Allow-Origin header, and the request would also fail DraftKings'
// US-only geo-gate for most visitors. Everything goes through the function.

import { projectId, publicAnonKey } from '/utils/supabase/info';
import type { MatchOdds, OddsResponse } from './matchOdds';
// Type-only, so the browser bundle carries none of the function's code — but
// the contract stays defined in exactly one place (supabase/functions/
// draftkings-odds/normalize.ts) instead of being re-declared and drifting.
import type { DkMatchOdds, DkMarketKind } from '../../../supabase/functions/draftkings-odds/normalize';

/** DraftKings fixture, as normalized by the edge function. */
export type DraftKingsMatchOdds = DkMatchOdds;

export interface DraftKingsOddsResponse extends OddsResponse {
  matches: DraftKingsMatchOdds[];
  provider: 'draftkings';
  /** Leagues that actually produced fixtures. */
  leagues?: string[];
  /** Non-fatal parse problems, e.g. a league whose event-group id moved. */
  warnings?: string[];
}

export interface DraftKingsOddsOptions {
  /** League keys (`nfl`, `epl`, …). Omit to use the app-level default slate. */
  leagues?: string[];
  /** App `Sport` value — mapped to leagues server-side when `leagues` is empty. */
  sport?: string;
  /** Restrict markets. Defaults to moneyline + spread + total. */
  markets?: DkMarketKind[];
  limit?: number;
  oddsType?: 'prematch' | 'live';
  /** Abort after this many ms (default 12000 — the function's own timeout). */
  timeoutMs?: number;
}

export const DRAFTKINGS_FUNCTION = 'draftkings-odds';
const BOOKMAKER = 'DraftKings';

/**
 * Operator kill switch, mirroring VITE_ENABLE_LIVE_SPORTS_API and friends.
 * Off by default: this feed breaches DraftKings' ToS, so it must be switched on
 * deliberately per environment rather than inherited by accident.
 */
export function draftKingsEnabled(): boolean {
  return import.meta.env.VITE_ENABLE_DRAFTKINGS_ODDS === 'true';
}

export function buildDraftKingsUrl(opts: DraftKingsOddsOptions = {}): string {
  const params = new URLSearchParams();
  if (opts.leagues?.length) params.set('leagues', opts.leagues.join(','));
  else if (opts.sport) params.set('sport', opts.sport);
  if (opts.markets?.length) params.set('markets', opts.markets.join(','));
  if (opts.limit != null) params.set('limit', String(opts.limit));
  if (opts.oddsType) params.set('oddsType', opts.oddsType);
  const qs = params.toString();
  const base = `https://${projectId}.supabase.co/functions/v1/${DRAFTKINGS_FUNCTION}`;
  return qs ? `${base}?${qs}` : base;
}

const inflight = new Map<string, Promise<DraftKingsOddsResponse>>();

function failure(oddsType: string, error: string): DraftKingsOddsResponse {
  return {
    success: false,
    bookmaker: BOOKMAKER,
    provider: 'draftkings',
    oddsType: oddsType as DraftKingsOddsResponse['oddsType'],
    matches: [],
    error,
  };
}

/**
 * Fetch DraftKings odds for a slate.
 *
 * Never throws — an unreachable, blocked or reshaped upstream resolves to
 * `{ success: false }` so the caller can fall back to the next odds provider
 * instead of rendering an error where prices are decorative.
 */
export async function fetchDraftKingsOdds(
  opts: DraftKingsOddsOptions = {},
): Promise<DraftKingsOddsResponse> {
  if (!draftKingsEnabled()) {
    return failure(opts.oddsType ?? 'prematch', 'DraftKings odds are disabled');
  }

  const url = buildDraftKingsUrl(opts);
  const existing = inflight.get(url);
  if (existing) return existing;

  const promise = (async (): Promise<DraftKingsOddsResponse> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 12000);
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${publicAnonKey}` },
        credentials: 'omit',
        signal: controller.signal,
      });
      const text = await res.text();
      let payload: any = null;
      try {
        payload = text ? JSON.parse(text) : null;
      } catch {
        return failure(opts.oddsType ?? 'prematch', 'Invalid response from the DraftKings proxy');
      }
      if (!payload) {
        return failure(opts.oddsType ?? 'prematch', `Empty response from the DraftKings proxy (HTTP ${res.status})`);
      }
      if (!payload.success || !Array.isArray(payload.matches)) {
        return {
          ...failure(opts.oddsType ?? 'prematch', payload.error ?? `HTTP ${res.status}`),
          warnings: Array.isArray(payload.warnings) ? payload.warnings : undefined,
        };
      }
      return {
        success: true,
        bookmaker: payload.bookmaker || BOOKMAKER,
        provider: 'draftkings',
        oddsType: payload.oddsType ?? opts.oddsType ?? 'prematch',
        matches: payload.matches,
        leagues: Array.isArray(payload.leagues) ? payload.leagues : undefined,
        warnings: Array.isArray(payload.warnings) ? payload.warnings : undefined,
      };
    } catch (e) {
      const timedOut = e instanceof Error && e.name === 'AbortError';
      return failure(
        opts.oddsType ?? 'prematch',
        timedOut ? 'DraftKings request timed out' : e instanceof Error ? e.message : 'Network error',
      );
    } finally {
      clearTimeout(timer);
      inflight.delete(url);
    }
  })();

  inflight.set(url, promise);
  return promise;
}

// ── Team-name joining ────────────────────────────────────────────────────────

const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s: string) => norm(s).split(' ').filter((t) => t.length >= 4);

/**
 * Fuzzy side-name equality.
 *
 * DraftKings spells teams its own way ("WAS Wizards", "Man City", "OKC
 * Thunder") while the fixtures this app joins against come from ESPN and the
 * seed data ("Washington Wizards", "Manchester City"). The exact
 * `matchJoinKey` equality used for the Stake.com feed therefore misses a lot of
 * DraftKings fixtures, so the hook falls back to this.
 *
 * ⚠️ This MUST stay in lockstep with `sameTeam()` in
 * supabase/functions/draftkings-odds/normalize.ts — the edge function cannot
 * import from src/ (a deploy uploads only its own folder), so the logic is
 * duplicated deliberately. draftKingsOdds.parity.test.ts asserts the two
 * implementations agree; if you change one, change both.
 */
export function teamFuzzyMatch(a?: string | null, b?: string | null): boolean {
  const na = norm(a ?? '');
  const nb = norm(b ?? '');
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const ta = words(na);
  const tb = words(nb);
  if (!ta.length || !tb.length) return false;
  const shared = ta.filter((t) => tb.includes(t)).length;
  return shared > 0 && shared >= Math.min(ta.length, tb.length) * 0.6;
}

/**
 * Find the remote odds row for a fixture when the exact key missed.
 *
 * Deliberately conservative: it only returns a row when *both* sides match and
 * exactly one candidate qualifies. Two candidates (e.g. a double-header between
 * the same clubs) resolves to nothing — an absent price is recoverable, a
 * swapped one is not.
 */
export function fuzzyFindOdds<T extends MatchOdds>(
  rows: T[],
  homeTeam: string,
  awayTeam: string,
): T | null {
  const hits = rows.filter((row) => teamFuzzyMatch(row.homeTeam, homeTeam) && teamFuzzyMatch(row.awayTeam, awayTeam));
  return hits.length === 1 ? hits[0] : null;
}
