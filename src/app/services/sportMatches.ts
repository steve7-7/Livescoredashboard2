import { projectId, publicAnonKey } from '/utils/supabase/info';
import type { LiveMatch } from '@/app/data/sportsData';

/**
 * Fetch sport matches from the Highlightly proxy.
 *
 * The app uses short sport codes; the edge function maps them to provider
 * prefixes (nba, mlb, nfl, nhl, football, ...). The NBA season is pinned to
 * 2026 server-side per product requirement.
 */
export type SportCode = 'nba' | 'basketball' | 'nfl' | 'mlb' | 'nhl' | 'football' | 'soccer' | 'tennis';

export interface SportMatchesParams {
  sport?: SportCode;
  date?: string;          // YYYY-MM-DD — defaults to today on the server
  limit?: number;
  offset?: number;
  liveOnly?: boolean;
  teamId?: number | string;
}

export interface SportMatchesResponse {
  success: boolean;
  sport: string;
  providerPrefix: string;
  matches: LiveMatch[];
  count: number;
  error?: string;
}

const SPORT_MATCHES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-ed1dd9fb/sport-matches`;

export async function fetchSportMatches(params: SportMatchesParams = {}): Promise<SportMatchesResponse> {
  const qs = new URLSearchParams();
  if (params.sport) qs.set('sport', params.sport);
  if (params.date) qs.set('date', params.date);
  if (params.limit != null) qs.set('limit', String(params.limit));
  if (params.offset != null) qs.set('offset', String(params.offset));
  if (params.liveOnly) qs.set('liveOnly', 'true');
  if (params.teamId != null) qs.set('teamId', String(params.teamId));

  // Always default timezone to UTC on the server; season for NBA is pinned there.
  qs.set('timezone', 'Etc/UTC');

  const url = `${SPORT_MATCHES_URL}?${qs.toString()}`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${publicAnonKey}` },
    });
    const text = await res.text();
    let payload: any;
    try { payload = text ? JSON.parse(text) : null; } catch {
      return { success: false, sport: params.sport ?? 'nba', providerPrefix: '', matches: [], count: 0, error: 'Invalid response' };
    }
    if (!payload?.success) {
      return { success: false, sport: params.sport ?? 'nba', providerPrefix: payload?.providerPrefix ?? '', matches: [], count: 0, error: payload?.error ?? `HTTP ${res.status}` };
    }
    return {
      success: true,
      sport: payload.sport,
      providerPrefix: payload.providerPrefix,
      matches: Array.isArray(payload.matches) ? (payload.matches as LiveMatch[]) : [],
      count: payload.count ?? (Array.isArray(payload.matches) ? payload.matches.length : 0),
    };
  } catch (e) {
    return {
      success: false,
      sport: params.sport ?? 'nba',
      providerPrefix: '',
      matches: [],
      count: 0,
      error: e instanceof Error ? e.message : 'Network error',
    };
  }
}
