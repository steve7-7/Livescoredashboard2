/**
 * Canonical site origin — the single source of truth for every absolute URL
 * this app publishes: `og:url`, `link[rel=canonical]`, sitemap `<loc>` entries
 * and the share-link fallback.
 *
 * Previously the domain was hardcoded in six separate files (seoMeta,
 * sitemapGenerator, predictionShare, index.html, robots.txt, sitemap.xml) and
 * they drifted out of sync. Change it here instead.
 *
 * Override with `VITE_SITE_URL` when a custom domain replaces the Vercel URL —
 * no trailing slash is ever stored, so `${SITE_URL}/path` is always correct.
 *
 * NOTE: this module is imported from browser code *and* from vite.config.ts,
 * which runs in Node where `import.meta.env` is undefined. Hence the cast and
 * optional chaining — a plain `import.meta.env.VITE_SITE_URL` would throw
 * during `vite build` when the sitemap plugin runs.
 */
const meta = import.meta as { env?: Record<string, string | undefined> };

const DEFAULT_SITE_URL = 'https://livescoredashboard2.vercel.app';

export const SITE_URL = (meta.env?.VITE_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');

/**
 * Absolute URL for a route path.
 * `absoluteUrl('/predictions')` → `https://livescoredashboard2.vercel.app/predictions`
 */
export function absoluteUrl(path = '/'): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${SITE_URL}${normalized}`;
}

export default SITE_URL;
