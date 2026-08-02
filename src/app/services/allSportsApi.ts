// AllSports live matches — routed through the Supabase `rapidapi` edge function.
// The API key lives ONLY in the edge-function environment (RAPIDAPI_ALLSPORTS_KEY);
// the browser holds no key and never talks to third-party CORS proxies.

import { fetchSupabaseApi } from './supabaseApi';

const ENABLED = import.meta.env.VITE_ENABLE_ALLSPORTS_API === 'true';

export async function getAllSportsLiveMatches(): Promise<{
  data: unknown[] | null;
  error: string | null;
}> {
  if (!ENABLED) {
    return { data: null, error: 'Live AllSports API is disabled; showing demo data.' };
  }

  try {
    const payload = await fetchSupabaseApi<unknown>('allsportsLive');

    const matches = Array.isArray(payload)
      ? payload
      : (() => {
          const record = payload as Record<string, unknown>;
          for (const key of ['matches', 'response', 'data', 'result', 'live']) {
            if (Array.isArray(record[key])) return record[key];
          }
          return null;
        })();

    return {
      data: matches,
      error: matches ? null : 'AllSports live matches response had an unsupported format',
    };
  } catch (error) {
    return {
      data: null,
      error: error instanceof Error ? error.message : 'AllSports live matches request failed',
    };
  }
}
