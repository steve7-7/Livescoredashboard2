// Sitemap configuration — matches the real route table in src/app/routes.tsx
import { SITE_URL } from './siteUrl';

const LAST_MOD = new Date().toISOString().split('T')[0];

interface SitemapEntry {
  url: string;
  lastmod?: string;
  changefreq?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority?: number;
}

// All routes must exist in routes.tsx. No /live-scores, /sport/*, or /webhook
// (the dashboard is at /, sport filtering is a ?sport= query param, and the
// webhook simulator is a dev-only tool).
const routes: SitemapEntry[] = [
  { url: '/', lastmod: LAST_MOD, changefreq: 'hourly', priority: 1.0 },
  { url: '/matches', lastmod: LAST_MOD, changefreq: 'hourly', priority: 0.9 },
  { url: '/streams', lastmod: LAST_MOD, changefreq: 'hourly', priority: 0.8 },
  { url: '/predictions', lastmod: LAST_MOD, changefreq: 'hourly', priority: 0.9 },
  { url: '/results', lastmod: LAST_MOD, changefreq: 'daily', priority: 0.8 },
  { url: '/sure-bets', lastmod: LAST_MOD, changefreq: 'daily', priority: 0.8 },
  { url: '/leaderboard', lastmod: LAST_MOD, changefreq: 'daily', priority: 0.7 },
  { url: '/premium', lastmod: LAST_MOD, changefreq: 'weekly', priority: 0.7 },
  { url: '/settings', lastmod: LAST_MOD, changefreq: 'monthly', priority: 0.4 },
  { url: '/subscription', lastmod: LAST_MOD, changefreq: 'weekly', priority: 0.5 },
  { url: '/about', lastmod: LAST_MOD, changefreq: 'monthly', priority: 0.4 },
  { url: '/help', lastmod: LAST_MOD, changefreq: 'monthly', priority: 0.4 },
  { url: '/contact', lastmod: LAST_MOD, changefreq: 'monthly', priority: 0.4 },
  { url: '/careers', lastmod: LAST_MOD, changefreq: 'monthly', priority: 0.3 },
  { url: '/press', lastmod: LAST_MOD, changefreq: 'monthly', priority: 0.3 },
  { url: '/advertise', lastmod: LAST_MOD, changefreq: 'monthly', priority: 0.3 },
  { url: '/partners', lastmod: LAST_MOD, changefreq: 'monthly', priority: 0.3 },
  { url: '/terms', lastmod: LAST_MOD, changefreq: 'yearly', priority: 0.2 },
  { url: '/privacy', lastmod: LAST_MOD, changefreq: 'yearly', priority: 0.2 },
  { url: '/cookies', lastmod: LAST_MOD, changefreq: 'yearly', priority: 0.2 },
  { url: '/accessibility', lastmod: LAST_MOD, changefreq: 'yearly', priority: 0.2 },
];

/**
 * Build the sitemap XML.
 *
 * `baseUrl` defaults to {@link SITE_URL}; vite.config.ts passes an explicit
 * value resolved with `loadEnv` so `VITE_SITE_URL` also applies at build time
 * (`import.meta.env` does not exist in the Node context this runs in).
 */
export function generateSitemap(baseUrl: string = SITE_URL): string {
  const origin = baseUrl.replace(/\/+$/, '');
  const entries = routes
    .map(
      (entry) => `  <url>
    <loc>${origin}${entry.url}</loc>
    ${entry.lastmod ? `<lastmod>${entry.lastmod}</lastmod>` : ''}
    ${entry.changefreq ? `<changefreq>${entry.changefreq}</changefreq>` : ''}
    ${entry.priority ? `<priority>${entry.priority}</priority>` : ''}
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>`;
}

export default generateSitemap;
