const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

type Provider = {
  host: string;
  keyName: string;
  baseUrl: string;
};

const providers: Record<string, Provider> = {
  footballPredictions: {
    host: "football-prediction-api.p.rapidapi.com",
    keyName: "RAPIDAPI_FOOTBALL_PREDICTIONS_KEY",
    baseUrl: "https://football-prediction-api.p.rapidapi.com/api/v2",
  },
  betigoloSample: {
    host: "betigolo-predictions.p.rapidapi.com",
    keyName: "RAPIDAPI_BETIGOLO_PREDICTIONS_KEY",
    baseUrl: "https://betigolo-predictions.p.rapidapi.com",
  },
  betigoloHistory: {
    host: "betigolo-tips.p.rapidapi.com",
    keyName: "RAPIDAPI_BETIGOLO_TIPS_KEY",
    baseUrl: "https://betigolo-tips.p.rapidapi.com",
  },
  sureBets: {
    host: "today-football-prediction.p.rapidapi.com",
    keyName: "RAPIDAPI_TODAY_FOOTBALL_PREDICTION_KEY",
    baseUrl: "https://today-football-prediction.p.rapidapi.com",
  },
  allsports: {
    host: "allsportsapi2.p.rapidapi.com",
    keyName: "RAPIDAPI_ALLSPORTS_KEY",
    baseUrl: "https://allsportsapi2.p.rapidapi.com/api",
  },
};

const routes: Record<string, { provider: string; path: (url: URL) => string; ttlSeconds?: number }> = {
  predictions: {
    provider: "footballPredictions",
    // `service` is this proxy's own routing key. Forwarding url.searchParams
    // verbatim leaked it to the provider as ?service=predictions.
    path: (url) => {
      const params = new URLSearchParams(url.searchParams);
      params.delete("service");
      return `/predictions?${params.toString()}`;
    },
    ttlSeconds: 300,
  },
  markets: { provider: "footballPredictions", path: () => "/list-markets", ttlSeconds: 3600 },
  federations: { provider: "footballPredictions", path: () => "/list-federations", ttlSeconds: 3600 },
  betigoloSample: { provider: "betigoloSample", path: () => "/sample", ttlSeconds: 300 },
  betigoloHistory: { provider: "betigoloHistory", path: () => "/premium/history", ttlSeconds: 300 },
  sureBetsLeagues: { provider: "sureBets", path: () => "/leagues/", ttlSeconds: 600 },
  sureBetsPredictions: { provider: "sureBets", path: (url) => `/predictions/list?page=${encodeURIComponent(url.searchParams.get("page") || "1")}`, ttlSeconds: 300 },
  // AllSports live matches — the browser-facing fallback feed (client holds NO API key)
  allsportsLive: { provider: "allsports", path: () => "/matches/live", ttlSeconds: 30 },
};

/**
 * In-memory TTL cache (per warm instance). Keeps RapidAPI quota usage low:
 * live data is cached for 30s, slower-moving data for 5–60min.
 * @type {Map<string, { expiresAt: number; body: string; contentType: string }>}
 */
const cache = new Map<string, { expiresAt: number; body: string; contentType: string }>();

const DEFAULT_TTL_SECONDS = 300;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "GET") return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });

  const requestUrl = new URL(request.url);
  const service = requestUrl.searchParams.get("service") || "";
  const route = routes[service];
  if (!route) return Response.json({ error: "Unsupported API service" }, { status: 400, headers: corsHeaders });

  const provider = providers[route.provider];
  const apiKey = Deno.env.get(provider.keyName);
  if (!apiKey) return Response.json({ error: `${provider.keyName} is not configured` }, { status: 503, headers: corsHeaders });

  const ttlSeconds = route.ttlSeconds ?? DEFAULT_TTL_SECONDS;
  const cacheKey = `${service}?${requestUrl.searchParams.toString()}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return new Response(cached.body, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": cached.contentType,
        "Cache-Control": `public, max-age=${ttlSeconds}`,
        "X-Cache": "HIT",
      },
    });
  }

  try {
    const upstream = await fetch(`${provider.baseUrl}${route.path(requestUrl)}`, {
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": provider.host,
        "Content-Type": "application/json",
      },
    });
    const body = await upstream.text();
    const contentType = upstream.headers.get("content-type") || "application/json";

    // Only cache successful upstream responses (avoid caching quota/error bodies)
    if (upstream.ok) {
      cache.set(cacheKey, { expiresAt: Date.now() + ttlSeconds * 1000, body, contentType });
      // Keep the map bounded
      if (cache.size > 200) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey) cache.delete(oldestKey);
      }
    }

    return new Response(body, {
      status: upstream.status,
      headers: {
        ...corsHeaders,
        "Content-Type": contentType,
        "Cache-Control": `public, max-age=${ttlSeconds}`,
        "X-Cache": "MISS",
      },
    });
  } catch (error) {
    console.error(`RapidAPI ${service} request failed:`, error);
    return Response.json({ error: "Upstream API request failed" }, { status: 502, headers: corsHeaders });
  }
});
