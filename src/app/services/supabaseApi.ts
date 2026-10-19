import { projectId, publicAnonKey } from '/utils/supabase/info';

const pendingPredictions = new Map<string, Promise<unknown>>();
let predictionsRetryAt = 0;

export function fetchSupabaseApi<T>(service: string, params: Record<string, string> = {}): Promise<T> {
  if (service !== 'predictions') return requestSupabaseApi<T>(service, params);
  if (Date.now() < predictionsRetryAt) {
    return Promise.reject(new Error('Predictions provider is rate-limited; please try again shortly.'));
  }
  const key = new URLSearchParams(Object.entries(params).sort()).toString();
  const pending = pendingPredictions.get(key);
  if (pending) return pending as Promise<T>;
  const request = requestSupabaseApi<T>(service, params).finally(() => pendingPredictions.delete(key));
  pendingPredictions.set(key, request);
  return request;
}

async function requestSupabaseApi<T>(service: string, params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({ service, ...params });
  const response = await fetch(`https://${projectId}.supabase.co/functions/v1/rapidapi?${query}`, {
    headers: {
      Authorization: `Bearer ${publicAnonKey}`,
      'Content-Type': 'application/json',
    },
    credentials: 'omit',
  });

  if (service === 'predictions' && response.status === 429) {
    const retryAfter = response.headers.get('Retry-After');
    const seconds = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : NaN;
    const retryDate = retryAfter ? Date.parse(retryAfter) : NaN;
    predictionsRetryAt = Number.isFinite(seconds)
      ? Date.now() + Math.max(1, seconds) * 1000
      : Number.isFinite(retryDate) ? Math.max(Date.now() + 1000, retryDate) : Date.now() + 60_000;
  }

  const body = await response.text();
  let data: unknown;
  try {
    data = body ? JSON.parse(body) : null;
  } catch {
    throw new Error('Supabase API returned an invalid response');
  }

  if (!response.ok) {
    // RapidAPI quota errors carry `message` (not `error`), and the edge
    // function forwards the upstream body verbatim. Without reading it the
    // UI only ever showed "Supabase API returned 429".
    const record = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
    const upstream =
      (typeof record?.error === 'string' && record.error.trim()) ||
      (typeof record?.message === 'string' && record.message.trim()) ||
      '';
    throw new Error(upstream || `Supabase API returned ${response.status}`);
  }

  return data as T;
}
