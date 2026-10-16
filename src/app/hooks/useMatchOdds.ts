import { useEffect, useMemo, useState } from 'react';
import type { LiveMatch, MatchOddsTriple, Sport } from '@/app/data/sportsData';
import { fetchOdds, type MatchOdds, type OddsPointMarkets, type OddsProvider } from '@/app/services/matchOdds';
import { fuzzyFindOdds } from '@/app/services/draftKingsOdds';
import type { EspnMatchOdds } from '@/app/services/espnOdds';
import { matchJoinKey } from './useSportPageMatches';

export type OddsOrigin = 'fixture' | 'remote' | 'demo';

/** Spread / over-under markets, when the row's provider shipped them. */
export type ResolvedSpread = OddsPointMarkets['spread'];
export type ResolvedTotal = OddsPointMarkets['total'];

export interface ResolvedOdds extends MatchOddsTriple {
  origin: OddsOrigin;
  /**
   * Point markets on top of the moneyline. Basketball rows read spreads and
   * totals, not prices, so list rows surface them when the feed carries them;
   * other sports simply never set these.
   */
  spread?: ResolvedSpread;
  total?: ResolvedTotal;
  /** Flag-only freemium marker, when the row's provider sent one. */
  isPremium?: boolean;
}

export interface MatchOddsResult {
  /** Resolved odds by normalized "home|away" key — scheduled matches only. */
  oddsByKey: Map<string, ResolvedOdds>;
  /** Bookmaker label for the odds footnote. Null when nothing resolved. */
  bookmaker: string | null;
  /** True when the shown odds are illustrative demo values, not a real feed. */
  isDemoOdds: boolean;
  /** Providers that actually contributed a price, for source attribution. */
  providers: OddsProvider[];
}

function hashSeed(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

/** Deterministic PRNG so demo odds are stable across renders and reloads. */
function mulberry32(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Stable illustrative odds for a fixture. Only used when the whole feed is
 * demo data (which the page labels as such) — fabricated odds must never sit
 * next to real scores. Three-way for soccer/hockey, two-way otherwise.
 */
export function demoOddsFor(
  homeTeam: string,
  awayTeam: string,
  sport: Sport,
): MatchOddsTriple {
  const rnd = mulberry32(hashSeed(`${homeTeam}|${awayTeam}`));
  const price = (min: number, span: number) => (min + rnd() * span).toFixed(2);
  const odds: MatchOddsTriple = {
    home: price(1.55, 1.9),
    away: price(1.7, 2.6),
  };
  if (sport === 'soccer' || sport === 'hockey') {
    odds.draw = price(2.9, 1.1);
  }
  return odds;
}

function remoteToTriple(m: MatchOdds): MatchOddsTriple | null {
  if (m.homeOdds == null && m.awayOdds == null) return null;
  const fmt = (v: number | null) => (v == null ? '—' : v % 1 === 0 ? String(v) : v.toFixed(2));
  return {
    home: fmt(m.homeOdds),
    ...(m.drawOdds != null ? { draw: fmt(m.drawOdds) } : {}),
    away: fmt(m.awayOdds),
  };
}

/**
 * ESPN and DraftKings rows are supersets of the app's `MatchOdds` — they also
 * carry spread and over/under markets, which the type does not declare. Copy
 * them when present so a list row can show the same point markets the
 * match-centre panel does; the Stake feed simply has none.
 */
function pointMarketsOf(m: MatchOdds): Pick<ResolvedOdds, 'spread' | 'total'> {
  const detail = m as Partial<OddsPointMarkets>;
  return {
    ...(detail.spread ? { spread: detail.spread } : {}),
    ...(detail.total ? { total: detail.total } : {}),
  };
}

/** Flag-only freemium marker, when the row's provider sent one. */
function premiumOf(m: MatchOdds): Pick<ResolvedOdds, 'isPremium'> {
  const flag = (m as Partial<EspnMatchOdds>).isPremium;
  return flag == null ? {} : { isPremium: flag };
}

/**
 * Pre-match odds for a sport page's fixtures.
 *
 * Resolution per scheduled match, in order: odds already on the match (seed
 * fixtures carry their own) → the remote odds feed joined by normalized team
 * pair (then by fuzzy team name, because DraftKings abbreviates sides its own
 * way) → deterministic demo odds, but only when the page itself is showing
 * demo data. Live and finished matches resolve nothing: pre-match odds are
 * meaningless once a match has started.
 *
 * Which remote providers are queried is decided in services/matchOdds.ts from
 * VITE_ENABLE_DRAFTKINGS_ODDS; this hook stays provider-agnostic.
 */
export function useMatchOdds(matches: LiveMatch[], demoMode: boolean): MatchOddsResult {
  const [remote, setRemote] = useState<Map<string, MatchOddsTriple> | null>(null);
  const [remoteRows, setRemoteRows] = useState<MatchOdds[]>([]);
  const [bookmaker, setBookmaker] = useState<string | null>(null);
  const [providers, setProviders] = useState<OddsProvider[]>([]);

  // Narrow the ESPN/DraftKings slates to the sport being viewed: one sport's
  // boards instead of the full default slate. 'all' keeps the default slate.
  const sportHint = useMemo(() => {
    const found = matches.find((m) => m.sport && m.sport !== 'all');
    return found?.sport ?? 'all';
  }, [matches]);

  useEffect(() => {
    if (demoMode) {
      setRemote(null);
      setRemoteRows([]);
      setBookmaker(null);
      setProviders([]);
      return;
    }
    let cancelled = false;
    fetchOdds({ limit: 100, oddsType: 'prematch', sport: sportHint })
      .then((res) => {
        if (cancelled || !res.success) return;
        const joined = new Map<string, MatchOddsTriple & Pick<ResolvedOdds, 'spread' | 'total' | 'isPremium'>>();
        for (const m of res.matches) {
          const triple = remoteToTriple(m);
          if (triple) {
            joined.set(matchJoinKey(m.homeTeam, m.awayTeam), { ...triple, ...pointMarketsOf(m), ...premiumOf(m) });
          }
        }
        setRemote(joined);
        setRemoteRows(res.matches);
        setBookmaker(res.bookmaker || null);
        setProviders(res.providersUsed ?? []);
      })
      .catch(() => {
        // Odds are decorative on these pages — a failed feed just leaves the
        // fixtures without prices rather than breaking the page.
      });
    return () => {
      cancelled = true;
    };
  }, [demoMode, sportHint]);

  return useMemo(() => {
    const oddsByKey = new Map<string, ResolvedOdds>();
    for (const m of matches) {
      if (m.status !== 'scheduled') continue;
      const key = matchJoinKey(m.homeTeam, m.awayTeam);
      if (m.odds) {
        oddsByKey.set(key, { ...m.odds, origin: 'fixture' });
        continue;
      }
      // Exact normalized-pair hit first; the fuzzy pass only runs when that
      // missed, so the cheap path stays cheap and a fuzzy join can never
      // override an exact one.
      let remoteTriple = remote?.get(key) ?? null;
      if (!remoteTriple && remoteRows.length) {
        const row = fuzzyFindOdds(remoteRows, m.homeTeam, m.awayTeam);
        if (row) {
          const triple = remoteToTriple(row);
          if (triple) remoteTriple = { ...triple, ...pointMarketsOf(row), ...premiumOf(row) };
        }
      }
      if (remoteTriple) {
        oddsByKey.set(key, { ...remoteTriple, origin: 'remote' });
        continue;
      }
      if (demoMode) {
        oddsByKey.set(key, { ...demoOddsFor(m.homeTeam, m.awayTeam, m.sport), origin: 'demo' });
      }
    }
    const origins = new Set(Array.from(oddsByKey.values(), (o) => o.origin));
    const isDemoOdds = origins.size > 0 && origins.has('demo') && !origins.has('remote');
    return {
      oddsByKey,
      bookmaker: bookmaker ?? (oddsByKey.size > 0 ? 'Demo' : null),
      isDemoOdds,
      providers,
    };
  }, [matches, remote, remoteRows, bookmaker, providers, demoMode]);
}
