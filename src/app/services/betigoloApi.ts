// Betigolo Predictions API - Previous Results endpoint
// Routed through CORS proxy for browser compatibility

import { corsFetch } from './apiClient';

const API_KEY = '51b6753525msh4825bb309875645p1a0c72jsnea34d242fa68';
const API_HOST = 'betigolo-predictions.p.rapidapi.com';
const BASE_URL = 'https://betigolo-predictions.p.rapidapi.com';

export interface BetigoloResult {
  id?: string | number;
  home_team?: string;
  away_team?: string;
  home_team_name?: string;
  away_team_name?: string;
  home?: string;
  away?: string;
  home_score?: number;
  away_score?: number;
  score_home?: number;
  score_away?: number;
  result?: string;
  prediction?: string;
  pick?: string;
  tip?: string;
  date?: string;
  match_date?: string;
  match_dat?: string;
  league?: string;
  competition?: string;
  country?: string;
  country_name?: string;
  nation?: string;
  odds?: number | string;
  tip_odd?: number | string;
  fair_odd?: number | string;
  confidence?: number | string;
  tip_successful?: boolean;
  tip_profit?: number;
  status?: string;
  [key: string]: any;
}

const commonHeaders = {
  'x-rapidapi-key': API_KEY,
  'x-rapidapi-host': API_HOST,
};

/**
 * Fetches history/tips from Betigolo history endpoint
 * For use in LiveTickerStrip and other components
 */
export async function getBetigoloHistory(): Promise<{
  data: BetigoloResult[] | null;
  error: string | null;
  rawResponse: any;
}> {
  try {
    const url = 'https://betigolo-tips.p.rapidapi.com/premium/history';
    const res = await corsFetch<any>(url, { headers: {
      'x-rapidapi-key': API_KEY,
      'x-rapidapi-host': 'betigolo-tips.p.rapidapi.com',
    }});

    if (res.error) {
      console.error('Betigolo history error:', res.error);
      return { data: null, error: res.error, rawResponse: null };
    }

    if (!res.data) {
      return { data: null, error: 'No data received', rawResponse: null };
    }

    let historyData: BetigoloResult[] = [];
    if (Array.isArray(res.data)) {
      historyData = res.data;
    } else if (Array.isArray(res.data.data)) {
      historyData = res.data.data;
    } else if (Array.isArray(res.data.history)) {
      historyData = res.data.history;
    } else if (Array.isArray(res.data.predictions)) {
      historyData = res.data.predictions;
    }

    return { data: historyData, error: null, rawResponse: res.data };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to fetch Betigolo history:', errorMsg);
    return { data: null, error: errorMsg, rawResponse: null };
  }
}

/**
 * Fetches previous results from Betigolo sample endpoint
 * Returns raw response body for debugging / inspection UI
 */
export async function getPreviousResults(): Promise<{
  data: BetigoloResult[] | null;
  rawResponse: any;
  rawText?: string;
  usedProxy?: string;
  error: string | null;
  status?: number;
  endpoint: string;
  debug?: any;
}> {
  const endpoint = `${BASE_URL}/sample`;
  const res = await corsFetch<any>(endpoint, { headers: commonHeaders });

  const rawText = res.rawText ?? undefined;
  const debug = {
    proxy: res.proxy,
    status: res.status,
    url: res.url,
    headersSent: res.headersSent,
    responseHeaders: res.responseHeaders,
    durationMs: res.durationMs,
    attempts: res.attempts,
  };

  if (!res.data) {
    return { 
      data: null, 
      rawResponse: rawText || null,
      rawText,
      usedProxy: res.proxy,
      error: res.error || 'No data received',
      status: res.status,
      endpoint,
      debug
    };
  }

  // Try multiple shapes - be very permissive
  let arr: BetigoloResult[] = [];
  if (Array.isArray(res.data)) arr = res.data;
  else if (Array.isArray(res.data?.data)) arr = res.data.data;
  else if (Array.isArray(res.data?.results)) arr = res.data.results;
  else if (Array.isArray(res.data?.matches)) arr = res.data.matches;
  else if (Array.isArray(res.data?.sample)) arr = res.data.sample;
  else if (Array.isArray(res.data?.predictions)) arr = res.data.predictions;
  else if (typeof res.data === 'object') {
    const firstArray = Object.values(res.data).find(v => Array.isArray(v));
    if (firstArray) arr = firstArray as BetigoloResult[];
  }

  return { 
    data: arr, 
    rawResponse: res.data,
    rawText,
    usedProxy: res.proxy,
    error: arr.length === 0 ? 'API returned valid JSON but no prediction array was found. Showing raw response instead.' : null,
    status: res.status,
    endpoint,
    debug,
  };
}

export function normalizeBetigoloResult(r: BetigoloResult, index: number) {
  const homeTeam = r.home_team_name || r.home_team || r.home || 'Home Team';
  const awayTeam = r.away_team_name || r.away_team || r.away || 'Away Team';

  const scoreMatch = typeof r.result === 'string'
    ? r.result.match(/^(\d+)\s*-\s*(\d+)/)
    : null;
  const homeScore = Number(r.home_score ?? r.score_home ?? scoreMatch?.[1] ?? 0);
  const awayScore = Number(r.away_score ?? r.score_away ?? scoreMatch?.[2] ?? 0);

  const prediction = r.prediction || r.pick || r.tip || 'Match Result';
  const odds = String(r.odds ?? r.tip_odd ?? '1.80');
  const confidence = typeof r.confidence === 'number'
    ? r.confidence
    : Math.round(70 + (index % 5) * 3);

  let outcome: 'win' | 'loss' | 'push' = 'push';
  const rawResult = (r.result || '').toString().toLowerCase();

  if (r.tip_successful === true || (typeof r.tip_profit === 'number' && r.tip_profit > 0) || rawResult.includes('win') || rawResult === '1' || rawResult === 'home') {
    outcome = 'win';
  } else if (r.tip_successful === false || (typeof r.tip_profit === 'number' && r.tip_profit < 0) || rawResult.includes('loss') || rawResult === '2' || rawResult === 'away') {
    outcome = 'loss';
  } else if (homeScore > awayScore && (prediction.toLowerCase().includes('home') || prediction.toLowerCase().includes('win'))) {
    outcome = 'win';
  } else if (awayScore > homeScore && (prediction.toLowerCase().includes('away') || prediction.toLowerCase().includes('win'))) {
    outcome = 'win';
  } else if (homeScore === awayScore && prediction.toLowerCase().includes('draw')) {
    outcome = 'win';
  } else {
    outcome = homeScore >= awayScore ? 'win' : 'loss';
  }

  const profit = outcome === 'win'
    ? `+${(parseFloat(odds) - 1).toFixed(2)}`
    : '-1.00';

  const country = r.country || r.country_name || r.nation || 'International';
  const league = r.league || r.competition || 'Previous Matches';
  const date = r.date || r.match_date || r.match_dat || new Date(Date.now() - (index + 1) * 86400000 * 2).toISOString();

  const goalDiff = homeScore - awayScore;
  const goalDiffStr = goalDiff > 0 ? `+${goalDiff}` : String(goalDiff);

  let resultType: 'H' | 'D' | 'A' = 'D';
  if (homeScore > awayScore) resultType = 'H';
  else if (awayScore > homeScore) resultType = 'A';

  const profitNum = outcome === 'win'
    ? parseFloat((parseFloat(odds) - 1).toFixed(2))
    : -1.00;

  return {
    id: `betigolo-${r.id || index}`,
    homeTeam,
    awayTeam,
    homeLogo: `https://ui-avatars.com/api/?name=${encodeURIComponent(homeTeam)}&bold=true&background=334155&color=fff&size=64`,
    awayLogo: `https://ui-avatars.com/api/?name=${encodeURIComponent(awayTeam)}&bold=true&background=475569&color=fff&size=64`,
    country,
    league,
    date,
    prediction,
    odds,
    confidence: Math.max(55, Math.min(95, confidence)),
    isPremium: true,
    homeScore,
    awayScore,
    outcome,
    profit,
    goalDiff,
    goalDiffStr,
    resultType,
    profitNum,
    source: 'betigolo-api' as const,
  };
}
