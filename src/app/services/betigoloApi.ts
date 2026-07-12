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
