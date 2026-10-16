// Browser-side URL builder for the generic ESPN proxy (`/api/espn`).
//
// Every ESPN read in the app goes through this so the browser never opens a
// connection to `site.api.espn.com` itself — see `api/espn.ts` for the
// allowlist the server enforces. Centralising the URL shape here means the
// `path`/`host` parameter names exist in exactly one place.

/** Which ESPN host to read from. `site` is the default. */
export type EspnApiHost = 'site' | 'web' | 'core';

export const ESPN_API_PATH = '/api/espn';

/**
 * Build a same-origin proxy URL for one ESPN resource.
 *
 * @param path Tail after `/apis/`, e.g. `site/v2/sports/basketball/nba/news`.
 *             For `host='core'` the full core-API tail, e.g.
 *             `v2/sports/soccer/leagues/eng.1` (no `/apis` root upstream).
 * @param params Extra upstream query values (allowlisted server-side).
 * @param host `web` selects `site.web.api.espn.com`; `core` selects
 *             `sports.core.api.espn.com` (league metadata, stat leaders,
 *             athlete names); omitted means `site`.
 */
export function espnApiUrl(
  path: string,
  params: Record<string, string | number | undefined | null> = {},
  host: EspnApiHost = 'site',
): string {
  // Slashes stay literal, so proxied URLs read like the resource they fetch
  // (`?path=site/v2/sports/basketball/nba/news`) in devtools, logs and tests.
  // Everything else is percent-encoded, so a value can never smuggle an `&`,
  // `=` or `#` into the query.
  const encode = (value: string) => encodeURIComponent(value).replace(/%2F/gi, '/');
  const query = [`path=${encode(path)}`];
  // `site` is the server's default and stays implicit; `web` and `core` must
  // be explicit or the proxy would validate a core path against the site
  // allowlist and reject it. (The `core` branch was missing until the ESPN
  // odds work, which silently broke league-meta and top-scorer reads.)
  if (host !== 'site') query.push(`host=${host}`);
  for (const [name, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    query.push(`${encodeURIComponent(name)}=${encode(String(value))}`);
  }
  return `${ESPN_API_PATH}?${query.join('&')}`;
}
