interface RequestLike { method?: string; url?: string }
interface ResponseLike {
  status(code: number): ResponseLike;
  setHeader(name: string, value: string): ResponseLike;
  json(payload: unknown): unknown;
}

/** Same-origin, read-only ESPN scoreboard transport for browser clients. */
export default async function scoreboard(req: RequestLike, res: ResponseLike) {
  if (req.method !== 'GET') {
    return res.setHeader('Allow', 'GET').status(405).json({ error: 'Method not allowed' });
  }

  const params = new URL(req.url || '/', 'http://localhost').searchParams;
  const league = params.get('league') || '';
  const dates = params.get('dates');
  // Only scoreboard paths on a fixed provider host are allowed; never proxy arbitrary URLs.
  if (!/^(soccer|basketball|football|baseball|hockey|tennis|golf|mma|racing)\/[a-z0-9][a-z0-9._-]{0,79}$/.test(league)
    || (dates !== null && !/^\d{8}$/.test(dates))) {
    return res.status(400).json({ error: 'Invalid league or date' });
  }

  const url = new URL(`https://site.api.espn.com/apis/site/v2/sports/${league}/scoreboard`);
  if (dates) url.searchParams.set('dates', dates);
  try {
    const upstream = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) {
      return res.setHeader('Cache-Control', 'no-store').status(upstream.status).json({ error: 'Scoreboard unavailable' });
    }
    const payload = await upstream.json();
    return res.setHeader('Cache-Control', 'public, s-maxage=30').status(200).json(payload);
  } catch {
    return res.setHeader('Cache-Control', 'no-store').status(502).json({ error: 'Scoreboard temporarily unavailable' });
  }
}
