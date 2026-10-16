const sources: Record<string, string> = {
  'site.api.espn.com': 'site',
  'sports.core.api.espn.com': 'core',
  'site.web.api.espn.com': 'web',
  'content.core.api.espn.com': 'content',
};

/** Keep provider JSON requests same-origin; leave CDN images and video media alone. */
export function fetchEspn(url: string, options?: RequestInit): Promise<Response> {
  const upstream = new URL(url);
  const source = sources[upstream.hostname];
  if (!source) return Promise.reject(new Error('Unsupported ESPN host'));
  const query = upstream.search ? `&${upstream.search.slice(1)}` : '';
  return fetch(`/api/espn?source=${source}&path=${upstream.pathname}${query}`, options);
}
