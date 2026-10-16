interface RequestLike { method?: string; url?: string }
interface ResponseLike {
  status(code: number): ResponseLike;
  setHeader(name: string, value: string): ResponseLike;
  json(payload: unknown): unknown;
}

const sources: Record<string, { origin: string; prefix: string }> = {
  site: { origin: 'https://site.api.espn.com', prefix: '/apis/' },
  core: { origin: 'https://sports.core.api.espn.com', prefix: '/v2/sports/' },
  web: { origin: 'https://site.web.api.espn.com', prefix: '/apis/site/v2/sports/' },
  content: { origin: 'https://content.core.api.espn.com', prefix: '/v1/video/clips/' },
};

/** Read-only transport, restricted to ESPN's JSON API hosts and paths. */
export default async function espn(req: RequestLike, res: ResponseLike) {
  if (req.method !== 'GET') {
    return res.setHeader('Allow', 'GET').status(405).json({ error: 'Method not allowed' });
  }
  const params = new URL(req.url || '/', 'http://localhost').searchParams;
  const sourceKey = params.get('source') || '';
  const source = Object.hasOwn(sources, sourceKey) ? sources[sourceKey] : undefined;
  const path = params.get('path') || '';
  if (!source || !path.startsWith(source.prefix)
    || !/^\/[a-zA-Z0-9_./-]+$/.test(path)
    || path.split('/').some((part) => part === '.' || part === '..')
    || (params.get('source') === 'site' && !/^\/apis\/(site\/)?v2\/(sports\/|video\/)/.test(path))) {
    return res.status(400).json({ error: 'Invalid ESPN resource' });
  }
  const url = new URL(path, source.origin);
  for (const [name, value] of params) {
    if (name !== 'source' && name !== 'path') url.searchParams.append(name, value);
  }
  try {
    const upstream = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });
    if (!upstream.ok) {
      return res.setHeader('Cache-Control', 'no-store').status(upstream.status).json({ error: 'ESPN feed unavailable' });
    }
    return res.setHeader('Cache-Control', 'public, s-maxage=60').status(200).json(await upstream.json());
  } catch {
    return res.setHeader('Cache-Control', 'no-store').status(502).json({ error: 'ESPN feed temporarily unavailable' });
  }
}
