import { projectId, publicAnonKey } from '/utils/supabase/info';
import {
  draftKingsEnabled,
  fetchDraftKingsOdds,
  teamFuzzyMatch,
  type DraftKingsOddsOptions,
} from './draftKingsOdds';

export interface MatchOdds {
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  kickoffAt?: string;
  homeOdds: number | null;
  drawOdds: number | null;
  awayOdds: number | null;
}

/**
 * Where a price came from.
 *
 * `stake` is the original Make-hosted feed; `draftkings` is the unofficial
 * sportsbook scrape (see DRAFTKINGS_ODDS.md). Both return the same
 * `MatchOdds` shape, so every consumer downstream of `fetchOdds` is
 * provider-agnostic — DraftKings rows simply carry extra optional fields
 * (`spread`, `total`, `american`) that older UI ignores.
 */
export type OddsProvider = 'draftkings' | 'stake';

export interface OddsResponse {
  success: boolean;
  bookmaker: string;
  oddsType: string;
  matches: MatchOdds[];
  error?: string;
  /** Providers that contributed at least one fixture. Absent for single-provider calls. */
  providersUsed?: OddsProvider[];
  /** Non-fatal upstream notes (e.g. a DraftKings league whose id moved). */
  warnings?: string[];
}

const ODDS_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-ed1dd9fb/odds`;
const inflight = new Map<string, Promise<OddsResponse>>();

/** Stake.com is the feed the UI was built against; these are its provider ids. */
const STAKE_BOOKMAKER = { bookmakerName: 'Stake.com', bookmakerId: 1 as number | string };

export interface OddsOptions {
  limit?: number;
  oddsType?: 'prematch' | 'live';
  bookmakerId?: number | string;
  bookmakerName?: string;
  matchId?: string | number;
  timezone?: string;
  /** Abort the request after this many ms (default 10000). */
  timeoutMs?: number;
  /**
   * Providers to query, in priority order. Defaults to
   * `['draftkings', 'stake']` when VITE_ENABLE_DRAFTKINGS_ODDS=true, else
   * `['stake']` — i.e. the pre-DraftKings behaviour.
   */
  providers?: OddsProvider[];
  /** App `Sport` value, used to narrow the DraftKings slate. Ignored by Stake. */
  sport?: string;
  /** DraftKings league keys (`nfl`, `epl`, …). Takes precedence over `sport`. */
  leagues?: string[];
}

/** Providers used when the caller does not choose. */
export function defaultOddsProviders(): OddsProvider[] {
  return draftKingsEnabled() ? ['draftkings', 'stake'] : ['stake'];
}

export function buildOddsUrl(opts: OddsOptions = {}): string {
  const params = new URLSearchParams();
  if (opts.limit != null) params.set('limit', String(opts.limit));
  if (opts.oddsType) params.set('oddsType', opts.oddsType);
  if (opts.bookmakerId != null) params.set('bookmakerId', String(opts.bookmakerId));
  if (opts.bookmakerName) params.set('bookmakerName', opts.bookmakerName);
  if (opts.matchId != null) params.set('matchId', String(opts.matchId));
  if (opts.timezone) params.set('timezone', opts.timezone);
  const qs = params.toString();
  return qs ? `${ODDS_BASE}?${qs}` : ODDS_BASE;
}

/**
 * Normalized "home|away" key used to de-duplicate across providers.
 *
 * Must mirror `matchJoinKey` in hooks/useSportPageMatches.ts — that one keys the
 * fixture side of the join, this one keys the odds side, and a drift between
 * them silently drops every remote price.
 *
 * Exact equality alone is not sufficient across providers (DraftKings says "SEA
 * Seahawks", Stake says "Seattle Seahawks"), so `fetchMerged` pairs this with
 * `teamFuzzyMatch`.
 */
export function teamPairKey(homeTeam: string, awayTeam: string): string {
  const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${norm(homeTeam)}|${norm(awayTeam)}`;
}

/** The original Make-hosted odds feed. Unchanged behaviour. */
function fetchStakeOdds(opts: OddsOptions = {}): Promise<OddsResponse> {
  const withDefaults: OddsOptions = {
    ...STAKE_BOOKMAKER,
    ...opts,
    bookmakerName: opts.bookmakerName ?? STAKE_BOOKMAKER.bookmakerName,
    bookmakerId: opts.bookmakerId ?? STAKE_BOOKMAKER.bookmakerId,
  };
  const url = buildOddsUrl(withDefaults);
  const key = url;
  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = (async (): Promise<OddsResponse> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 10000);
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${publicAnonKey}` },
        signal: controller.signal,
      });
      const text = await res.text();
      let payload: any = null;
      try { payload = text ? JSON.parse(text) : null; } catch {
        return { success: false, bookmaker: '', oddsType: opts.oddsType ?? 'prematch', matches: [], error: 'Invalid response' };
      }
      if (!payload?.success) {
        return { success: false, bookmaker: payload?.bookmaker ?? '', oddsType: opts.oddsType ?? 'prematch', matches: [], error: payload?.error ?? `HTTP ${res.status}` };
      }
      return {
        success: true,
        bookmaker: payload.bookmaker ?? opts.bookmakerName ?? '',
        oddsType: payload.oddsType ?? opts.oddsType ?? 'prematch',
        matches: Array.isArray(payload.matches) ? payload.matches : [],
      };
    } catch (e) {
      const timedOut = e instanceof Error && e.name === 'AbortError';
      return { success: false, bookmaker: '', oddsType: opts.oddsType ?? 'prematch', matches: [], error: timedOut ? 'Request timed out' : e instanceof Error ? e.message : 'Network error' };
    } finally {
      clearTimeout(timer);
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise;
}

function toDraftKingsOptions(opts: OddsOptions): DraftKingsOddsOptions {
  return {
    leagues: opts.leagues,
    sport: opts.sport,
    limit: opts.limit,
    oddsType: opts.oddsType,
    timeoutMs: opts.timeoutMs,
  };
}

function fetchFromProvider(provider: OddsProvider, opts: OddsOptions): Promise<OddsResponse> {
  return provider === 'draftkings' ? fetchDraftKingsOdds(toDraftKingsOptions(opts)) : fetchStakeOdds(opts);
}

/**
 * Query several providers and merge them into one response.
 *
 * DraftKings wins ties because it is listed first: its rows carry spread and
 * total detail the Stake feed does not, and its prices are the ones the UI
 * attributes. Stake.com then fills only the fixtures DraftKings did not cover,
 * which is what makes an outright DraftKings failure (geo-block, bot challenge,
 * renumbered league) invisible to the user rather than an empty odds panel.
 */
async function fetchMerged(providers: OddsProvider[], opts: OddsOptions): Promise<OddsResponse> {
  const oddsType = opts.oddsType ?? 'prematch';
  const results = await Promise.all(providers.map((provider) => fetchFromProvider(provider, opts)));

  const matches: MatchOdds[] = [];
  const seen = new Set<string>();
  const contributed = new Map<OddsProvider, number>();
  const errors: string[] = [];
  const warnings: string[] = [];
  let stakeBookmaker = '';

  results.forEach((result, index) => {
    const provider = providers[index];
    if (result.warnings?.length) warnings.push(...result.warnings);
    if (!result.success) {
      if (result.error) errors.push(`${provider}: ${result.error}`);
      return;
    }
    if (provider === 'stake') stakeBookmaker = result.bookmaker || 'Stake.com';
    let added = 0;
    for (const match of result.matches) {
      const key = teamPairKey(match.homeTeam, match.awayTeam);
      if (seen.has(key)) continue;
      // The exact key is not enough: DraftKings spells sides its own way ("SEA
      // Seahawks", "Man City") while the Stake feed uses full names, so the same
      // fixture arrives under two different keys and would render twice in the
      // odds panel. Check the fuzzy side too before accepting a row.
      const alreadyCovered = matches.some(
        (existing) =>
          teamFuzzyMatch(existing.homeTeam, match.homeTeam) &&
          teamFuzzyMatch(existing.awayTeam, match.awayTeam),
      );
      if (alreadyCovered) continue;
      seen.add(key);
      matches.push(match);
      added++;
    }
    if (added) contributed.set(provider, added);
  });

  const dkCount = contributed.get('draftkings') ?? 0;
  const stakeCount = contributed.get('stake') ?? 0;
  const bookmaker =
    dkCount && stakeCount ? `DraftKings + ${stakeBookmaker || 'Stake.com'}`
    : dkCount ? 'DraftKings'
    : stakeCount ? stakeBookmaker || 'Stake.com'
    : '';

  return {
    success: matches.length > 0,
    bookmaker,
    oddsType,
    matches,
    providersUsed: providers.filter((provider) => (contributed.get(provider) ?? 0) > 0),
    warnings: warnings.length ? warnings : undefined,
    // Only surfaced when nothing at all resolved, so the UI can explain an empty
    // panel instead of showing a bare "no odds posted".
    error: matches.length ? undefined : errors.join('; ') || undefined,
  };
}

/**
 * Odds for a slate, from whichever providers are enabled.
 *
 * Single-provider calls take the fast path (and keep their per-URL in-flight
 * de-duplication); multi-provider calls fan out in parallel and merge.
 */
export async function fetchOdds(opts: OddsOptions = {}): Promise<OddsResponse> {
  const requested = opts.providers?.length ? opts.providers : defaultOddsProviders();
  const providers = requested.filter((provider, index) => requested.indexOf(provider) === index);

  if (providers.length <= 1) {
    return fetchFromProvider(providers[0] ?? 'stake', opts);
  }

  const key = `merged:${providers.join('+')}:${buildOddsUrl(opts)}:${opts.sport ?? ''}:${(opts.leagues ?? []).join(',')}`;
  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = fetchMerged(providers, opts).finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

/** Decimal odds → implied probability percent, rounded to whole. */
export function impliedProbability(odds: number | null): number | null {
  if (odds == null || odds <= 1) return null;
  return Math.round((1 / odds) * 100);
}

/** Pick the favourite's label (home/draw/away). */
export function favouriteLabel(m: MatchOdds): 'home' | 'draw' | 'away' | null {
  const pairs: Array<['home' | 'draw' | 'away', number | null]> = [
    ['home', m.homeOdds],
    ['draw', m.drawOdds],
    ['away', m.awayOdds],
  ];
  let best: ['home' | 'draw' | 'away', number] | null = null;
  for (const [label, v] of pairs) {
    if (v == null) continue;
    if (!best || v < best[1]) best = [label, v];
  }
  return best ? best[0] : null;
}

export function formatOdds(odds: number | null): string {
  if (odds == null) return '—';
  return odds % 1 === 0 ? String(odds) : odds.toFixed(2);
}
