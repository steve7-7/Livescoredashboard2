import { corsFetch } from './apiClient';

const API_KEY = 'b9c6883414msh11dde2eba098703p1a13fdjsne11249e78db1';
const API_HOST = 'betigolo-tips.p.rapidapi.com';
const BASE_URL = 'https://betigolo-tips.p.rapidapi.com/premium';

export interface BetigoloHistory {
  id?: string;
  prediction?: string;
  odds?: number;
  result?: string;
  status?: string;
  date?: string;
  league?: string;
  homeTeam?: string;
  awayTeam?: string;
  [key: string]: any;
}

export interface BetigoloResult {
  id?: string;
  homeTeam?: string;
  awayTeam?: string;
  homeScore?: number;
  awayScore?: number;
  prediction?: string;
  result?: string;
  odds?: number;
  status?: string;
  date?: string;
  league?: string;
  competition_name?: string;
  home?: string;
  away?: string;
  [key: string]: any;
}

const commonHeaders = {
  'x-rapidapi-key': API_KEY,
  'x-rapidapi-host': API_HOST,
};

export async function getBetigoloHistory(): Promise<{
  data: BetigoloHistory[] | null;
  error: string | null;
  rawResponse: any;
}> {
  try {
    const url = `${BASE_URL}/history`;
    const res = await corsFetch<any>(url, { headers: commonHeaders });

    if (res.error) {
      console.error('Betigolo API error:', res.error);
      return { data: null, error: res.error, rawResponse: null };
    }

    if (!res.data) {
      return { data: null, error: 'No data received', rawResponse: null };
    }

    let historyData: BetigoloHistory[] = [];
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

export async function getPreviousResults(): Promise<{
  data: BetigoloResult[] | null;
  error: string | null;
  rawResponse: any;
}> {
  try {
    const url = `${BASE_URL}/previous-results`;
    const res = await corsFetch<any>(url, { headers: commonHeaders });

    if (res.error) {
      console.error('Betigolo previous results API error:', res.error);
      return { data: null, error: res.error, rawResponse: null };
    }

    if (!res.data) {
      return { data: null, error: 'No data received', rawResponse: null };
    }

    let resultsData: BetigoloResult[] = [];
    if (Array.isArray(res.data)) {
      resultsData = res.data;
    } else if (Array.isArray(res.data.data)) {
      resultsData = res.data.data;
    } else if (Array.isArray(res.data.results)) {
      resultsData = res.data.results;
    } else if (Array.isArray(res.data.previous)) {
      resultsData = res.data.previous;
    } else if (Array.isArray(res.data.predictions)) {
      resultsData = res.data.predictions;
    }

    return { data: resultsData, error: null, rawResponse: res.data };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to fetch Betigolo previous results:', errorMsg);
    return { data: null, error: errorMsg, rawResponse: null };
  }
}

export function normalizeBetigoloResult(result: BetigoloResult, index: number) {
  const homeTeam = result.homeTeam || result.home || 'Home';
  const awayTeam = result.awayTeam || result.away || 'Away';
  const homeScore = result.homeScore ?? 0;
  const awayScore = result.awayScore ?? 0;
  const prediction = result.prediction || 'Match Result';
  const odds = result.odds || 1.85;
  const status = result.status || 'completed';
  const league = result.league || result.competition_name || 'Unknown';
  const date = result.date || new Date().toISOString();

  return {
    id: `betigolo-${result.id || index}`,
    homeTeam,
    awayTeam,
    homeScore,
    awayScore,
    prediction,
    odds,
    status,
    league,
    date,
    result: result.result || 'N/A',
    homeLogo: `https://ui-avatars.com/api/?name=${encodeURIComponent(homeTeam)}&bold=true&background=0d9488&color=fff&font-size=0.4&size=96`,
    awayLogo: `https://ui-avatars.com/api/?name=${encodeURIComponent(awayTeam)}&bold=true&background=6366f1&color=fff&font-size=0.4&size=96`,
  };
}
