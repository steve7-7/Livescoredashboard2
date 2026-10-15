// Same-origin ESPN scoreboard proxy for live, dated and upcoming feeds.
// Keep imports out of this handler: Vite also loads it from its Node config.
interface RequestLike {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}
interface ResponseLike {
  status(code: number): ResponseLike;
  setHeader(name: string, value: string): ResponseLike;
  json(body: unknown): unknown;
}

export default async function scoreboard(req: RequestLike, res: ResponseLike) {
  if (req.method !== 'GET') {
    return res.setHeader('Allow', 'GET').status(405).json({ error: 'Method not allowed' });
  }
  const league = req.query?.league;
  const dates = req.query?.dates;
  const limit = req.query?.limit;
  // Fixed host, sport allowlist and a single league segment prevent arbitrary
  // URLs, path traversal and query injection from reaching the upstream.
  if (typeof league !== 'string' ||
      !/^(soccer|basketball|football|baseball|hockey|tennis|golf|mma|racing)\/[a-z0-9][a-z0-9._-]{0,79}$/.test(league) ||
      (dates !== undefined && (typeof dates !== 'string' || !/^\d{8}$/.test(dates))) ||
      (limit !== undefined && (typeof limit !== 'string' || !/^\d{1,3}$/.test(limit) || Number(limit) < 1))) {
    return res.status(400).json({ error: 'Invalid league or date' });
  }
  try {
    const params = new URLSearchParams();
    if (typeof dates === 'string') params.set('dates', dates);
    if (typeof limit === 'string') params.set('limit', limit);
    const query = params.toString();
    const url = `https://site.api.espn.com/apis/site/v2/sports/${league}/scoreboard${query ? `?${query}` : ''}`;
    const upstream = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8_000),
    });
    // ESPN's registry includes dormant/unsupported boards. They contribute no
    // rows, just as before, without hundreds of browser-side CORS failures.
    if (upstream.status === 400 || upstream.status === 404) {
      return res.setHeader('Cache-Control', 'public, s-maxage=300').status(200).json({ events: [] });
    }
    if (!upstream.ok) throw new Error('Scoreboard unavailable');
    const payload: unknown = await upstream.json();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('Invalid scoreboard');
    }
    return res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60')
      .status(200).json(payload);
  } catch {
    return res.setHeader('Cache-Control', 'no-store').status(503).json({ error: 'Scoreboard temporarily unavailable' });
  }
}
