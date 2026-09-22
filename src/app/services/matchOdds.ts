import { projectId, publicAnonKey } from '/utils/supabase/info';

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

export interface OddsResponse {
  success: boolean;
  bookmaker: string;
  oddsType: string;
  matches: MatchOdds[];
  error?: string;
}

const ODDS_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-ed1dd9fb/odds`;
const inflight = new Map<string, Promise<OddsResponse>>();

export interface OddsOptions {
  limit?: number;
  oddsType?: 'prematch' | 'live';
  bookmakerId?: number | string;
  bookmakerName?: string;
  matchId?: string | number;
  timezone?: string;
  /** Abort the request after this many ms (default 10000). */
  timeoutMs?: number;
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

export async function fetchOdds(opts: OddsOptions = {}): Promise<OddsResponse> {
  const url = buildOddsUrl(opts);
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
