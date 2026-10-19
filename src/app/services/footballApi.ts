// RapidAPI Football Prediction API service
// Routed through CORS proxy for browser compatibility

import { fetchSupabaseApi } from './supabaseApi';
import { formatOdds, labelMarketPick, parseOddsNumber } from '../utils/formatOdds';


export interface ApiPrediction {
  id?: number | string;
  home_team?: string;
  away_team?: string;
  home_name?: string;
  away_name?: string;
  competition_name?: string;
  league?: string;
  start_date?: string;
  date?: string;
  market?: string;
  prediction?: string;
  pick?: string;
  odds?: number | string;
  avg_odds?: number | string;
  probability?: string | number;
  confidence?: number;
  status?: string;
  federation?: string;
  result?: string;
  season?: string;
  result_details?: any;
  [key: string]: any;
}

export interface Market {
  key?: string;
  name?: string;
  market?: string;
  description?: string;
  [key: string]: any;
}

export interface Federation {
  key?: string;
  name?: string;
  federation?: string;
  [key: string]: any;
}

async function callApi<T>(endpoint: string, params?: Record<string, string>): Promise<{
  data: T | null;
  rawResponse: any;
  rawText?: string;
  error: string | null;
  proxy?: string;
}> {
  const queryParams = params || {};
  const service = endpoint === '/list-markets' ? 'markets' : endpoint === '/list-federations' ? 'federations' : 'predictions';
  try {
    const data = await fetchSupabaseApi<T>(service, queryParams);
    return { data, rawResponse: data, error: null, proxy: 'supabase' };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Supabase API request failed';
    return {
      data: null,
      rawResponse: null,
      // RapidAPI quotes the plan in its quota error ("... exceeded the MONTHLY
      // quota ... BASIC"). Keep the word "quota" so the callers' quota
      // detection (SureBets.describeError) still recognises it, but drop the
      // upgrade URL from user-facing copy.
      error: /quota/i.test(message)
        ? 'The prediction provider quota is exhausted for this period — live predictions are temporarily unavailable.'
        : message,
      proxy: 'supabase',
    };
  }
}

export async function getPredictions(params?: {
  market?: string;
  iso_date?: string;
  federation?: string;
}): Promise<{ data: ApiPrediction[] | null; error: string | null; rawResponse: any }> {
  const today = new Date().toISOString().split('T')[0];
  const queryParams: Record<string, string> = {
    market: params?.market || 'classic',
    iso_date: params?.iso_date || today,
  };
  if (params?.federation) {
    queryParams.federation = params.federation;
  }

  const res = await callApi<any>('/predictions', queryParams);

  if (!res.data) return { data: null, error: res.error, rawResponse: res.rawResponse };

  let arr: ApiPrediction[] = [];
  if (Array.isArray(res.data)) arr = res.data;
  else if (Array.isArray(res.data.data)) arr = res.data.data;
  else if (Array.isArray(res.data.predictions)) arr = res.data.predictions;
  else if (Array.isArray(res.data.results)) arr = res.data.results;

  return { data: arr, error: null, rawResponse: res.data };
}

/** "away_over_05" → "Away Over 0.5", "btts" → "BTTS", "classic" → "Classic". */
export function marketLabel(key: string): string {
  if (/^btts$/i.test(key)) return 'BTTS';
  return key
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => {
      if (/^\d{2}$/.test(word)) return `${word[0]}.${word[1]}`;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

export async function getMarkets(): Promise<{ data: Market[] | null; error: string | null; rawResponse?: any }> {
  const res = await callApi<any>('/list-markets');
  if (!res.data) return { data: null, error: res.error, rawResponse: res.rawResponse };

  const rows: Market[] = [];
  const seen = new Set<string>();
  const add = (key: unknown, label?: unknown) => {
    const market = typeof key === 'string' ? key.trim() : '';
    if (!market || seen.has(market)) return;
    seen.add(market);
    rows.push({
      market,
      key: market,
      name: typeof label === 'string' && label.trim() ? label.trim() : marketLabel(market),
    });
  };

  // The live endpoint answers `{ data: { allowed_for_your_subscription: [...],
  // all: [...] } }`. The old parser filtered out the `data` key and returned an
  // empty list even though the request succeeded, so the market selector was
  // always empty.
  const payload = res.data?.data ?? res.data;
  const collect = (value: unknown) => {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string') add(item);
        else if (item && typeof item === 'object') {
          const record = item as Record<string, unknown>;
          add(record.market ?? record.key ?? record.name, record.name);
        }
      }
    }
  };

  collect(payload?.allowed_for_your_subscription);
  collect(payload?.all ?? payload?.markets);
  if (rows.length === 0) {
    collect(payload);
    if (rows.length === 0 && payload && typeof payload === 'object' && !Array.isArray(payload)) {
      for (const [key, value] of Object.entries(payload)) {
        if (['meta', 'status', 'data'].includes(key)) continue;
        add(key, typeof value === 'string' ? value : undefined);
      }
    }
  }

  return { data: rows, error: null, rawResponse: res.data };
}

export async function getFederations(): Promise<{ data: Federation[] | null; error: string | null; rawResponse?: any }> {
  const res = await callApi<any>('/list-federations');
  if (!res.data) return { data: null, error: res.error, rawResponse: res.rawResponse };

  const rows: Federation[] = [];
  const seen = new Set<string>();
  const add = (key: unknown, label?: unknown) => {
    const federation = typeof key === 'string' ? key.trim() : '';
    if (!federation || seen.has(federation)) return;
    seen.add(federation);
    rows.push({
      federation,
      key: federation,
      name: typeof label === 'string' && label.trim() ? label.trim() : federation,
    });
  };

  // The live endpoint answers `{ data: ["CAF", "AFC", …] }` — an array of
  // strings. Callers map each row with `f.federation || f.key || f.name`, so
  // returning bare strings made every federation drop out of the filter.
  const payload = res.data?.data ?? res.data;
  if (Array.isArray(payload)) {
    for (const item of payload) {
      if (typeof item === 'string') add(item);
      else if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        add(record.federation ?? record.key ?? record.name, record.name);
      }
    }
  } else if (payload && typeof payload === 'object') {
    for (const [key, value] of Object.entries(payload)) {
      if (['meta', 'status', 'data'].includes(key)) continue;
      add(key, typeof value === 'string' ? value : undefined);
    }
  }

  return { data: rows, error: null, rawResponse: res.data };
}

// Helper to normalize an API prediction into our app's Prediction shape
export function normalizeApiPrediction(p: ApiPrediction, index: number) {
  const homeTeam = p.home_name || p.home_team || 'Home';
  const awayTeam = p.away_name || p.away_team || 'Away';
  const pickCode = String(p.prediction || p.pick || '');
  const pick = labelMarketPick(pickCode, homeTeam, awayTeam);
  const odds = formatOdds(p.avg_odds ?? p.odds ?? p.odd ?? p.price, pickCode);

  let confidence = Math.round(65 + (index % 7) * 4);
  if (typeof p.probability === 'number') {
    confidence = p.probability <= 1 ? Math.round(p.probability * 100) : Math.round(p.probability);
  } else if (typeof p.probability === 'string') {
    const parsed = parseFloat(p.probability);
    if (!isNaN(parsed)) {
      confidence = parsed <= 1 ? Math.round(parsed * 100) : Math.round(parsed);
    }
  } else {
    const implied = parseOddsNumber(odds);
    if (implied > 1) confidence = Math.round((1 / implied) * 100);
  }
  confidence = Math.max(50, Math.min(98, confidence));

  const cluster = p.competition_cluster ? ` · ${p.competition_cluster}` : '';
  const league = `${p.competition_name || p.league || 'Unknown League'}${cluster}`;
  const date = p.start_date || p.date || new Date().toISOString();
  const market = p.market || 'classic';
  const federation = p.federation || 'Worldwide';
  const result = typeof p.result === 'string' ? p.result : undefined;
  const status = p.status || (p.is_expired ? 'expired' : undefined);

  return {
    id: `api-${p.id || index}`,
    homeTeam,
    awayTeam,
    homeLogo: `https://ui-avatars.com/api/?name=${encodeURIComponent(homeTeam)}&bold=true&background=0d9488&color=fff&font-size=0.4&size=96`,
    awayLogo: `https://ui-avatars.com/api/?name=${encodeURIComponent(awayTeam)}&bold=true&background=6366f1&color=fff&font-size=0.4&size=96`,
    league,
    date,
    prediction: pick,
    pickCode,
    confidence,
    odds,
    isPremium: true,
    rationale: `Market: ${market} · Federation: ${federation}${result ? ` · FT ${result}` : ''}.`,
    source: 'live-api' as const,
    federation,
    market,
    status,
    result,
  };
}
