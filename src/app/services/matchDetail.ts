// Provider match-detail extras (venue, referee, weather, win probabilities).
//
// Fetches via the edge proxy (`/match/:matchId` → Highlightly match detail)
// so the provider key stays server-side. Only valid for provider-sourced
// matches — ESPN-feed matches carry ESPN event ids the provider doesn't know,
// so callers must gate on `!match.espnEventId` to avoid wasting quota.
//
// Cached briefly (2 min): venue/referee are stable, predictions drift live.

import { projectId, publicAnonKey } from '/utils/supabase/info';

const MATCH_DETAIL_URL = `https://${projectId}.supabase.co/functions/v1/make-server-ed1dd9fb/match`;

export interface MatchForecast {
  temperature?: string;
  status?: string;
}

export interface MatchProbabilities {
  home: number;
  draw?: number;
  away: number;
  /** 'prematch' | 'live' — whichever model the payload carried. */
  model?: string;
}

export interface MatchDetailExtra {
  venue?: string;
  city?: string;
  capacity?: number;
  referee?: string;
  forecast?: MatchForecast;
  probabilities?: MatchProbabilities;
}

interface CacheEntry {
  data: MatchDetailExtra | null;
  ts: number;
}
const detailCache = new Map<string, CacheEntry>();
const DETAIL_TTL_MS = 2 * 60_000;

/** Test hook — clears the detail cache between cases. */
export function clearMatchDetailCache(): void {
  detailCache.clear();
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object';
}

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = parseFloat(v.replace('%', ''));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function parseProbabilities(raw: unknown): MatchProbabilities | undefined {
  if (!isRecord(raw)) return undefined;
  const pick = (rec: unknown): MatchProbabilities | undefined => {
    if (!isRecord(rec)) return undefined;
    const probs = isRecord(rec.probabilities) ? rec.probabilities : rec;
    if (!isRecord(probs)) return undefined;
    const home = num(probs.home);
    const away = num(probs.away);
    if (home == null || away == null) return undefined;
    return {
      home,
      draw: num(probs.draw),
      away,
      model: text(rec.modelType) || text(rec.description) || undefined,
    };
  };
  const lists = [raw.prematch, raw.live];
  for (const list of lists) {
    if (Array.isArray(list) && list.length > 0) {
      const parsed = pick(list[0]);
      if (parsed) return parsed;
    }
  }
  return pick(raw);
}

export function parseMatchDetailExtra(match: unknown): MatchDetailExtra | null {
  if (!isRecord(match)) return null;
  const venueRec = isRecord(match.venue) ? match.venue : {};
  const refereeRec = isRecord(match.referee) ? match.referee : {};
  const forecastRec = isRecord(match.forecast) ? match.forecast : {};
  const extra: MatchDetailExtra = {
    venue: text(venueRec.name) || undefined,
    city: text(venueRec.city) || undefined,
    capacity: num(venueRec.capacity),
    referee: text(refereeRec.name) || undefined,
  };
  const temperature = text(forecastRec.temperature);
  const status = text(forecastRec.status);
  if (temperature || status) extra.forecast = { temperature, status };
  const probabilities = parseProbabilities(match.predictions);
  if (probabilities) extra.probabilities = probabilities;
  const hasAny =
    extra.venue || extra.city || extra.referee || extra.forecast || extra.probabilities;
  return hasAny ? extra : null;
}

/**
 * Fetch detail extras for a provider match id. Resolves to `null` when the
 * provider has nothing for this match (or the id isn't a provider id).
 */
export async function fetchMatchDetailExtra(
  matchId: string | number,
): Promise<MatchDetailExtra | null> {
  const key = String(matchId);
  const cached = detailCache.get(key);
  if (cached && Date.now() - cached.ts < DETAIL_TTL_MS) return cached.data;

  try {
    const res = await fetch(`${MATCH_DETAIL_URL}/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${publicAnonKey}` },
    });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    const payload =
      isRecord(body) && isRecord(body.match)
        ? body.match
        : isRecord(body) && body.success === true
          ? body
          : null;
    const parsed = payload ? parseMatchDetailExtra(payload) : null;
    detailCache.set(key, { data: parsed, ts: Date.now() });
    return parsed;
  } catch {
    return null;
  }
}
