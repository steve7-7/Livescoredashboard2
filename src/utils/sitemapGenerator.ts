// Sitemap configuration — only public, useful search pages belong here.
import { SEO_PAGE_DEFINITIONS, getIndexableSeoPages } from './seoPages';
import { SITE_URL } from './siteUrl';

const LAST_MOD = new Date().toISOString().split('T')[0];

interface SitemapEntry {
  url: string;
  lastmod?: string;
  changefreq?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority?: number;
}

const PRIORITY: Record<string, { changefreq: SitemapEntry['changefreq']; priority: number }> = {
  '/': { changefreq: 'hourly', priority: 1.0 },
  '/matches': { changefreq: 'hourly', priority: 0.9 },
  '/football-live-scores': { changefreq: 'hourly', priority: 0.9 },
  '/premier-league-live-scores': { changefreq: 'hourly', priority: 0.8 },
  '/nba-scores': { changefreq: 'hourly', priority: 0.8 },
  '/wnba-scores': { changefreq: 'hourly', priority: 0.7 },
  '/college-basketball-scores': { changefreq: 'hourly', priority: 0.7 },
  '/mlb-scores': { changefreq: 'hourly', priority: 0.7 },
  '/nfl-scores': { changefreq: 'hourly', priority: 0.8 },
  '/nhl-scores': { changefreq: 'hourly', priority: 0.7 },
  '/tennis-scores': { changefreq: 'hourly', priority: 0.7 },
  '/golf-scores': { changefreq: 'hourly', priority: 0.7 },
  '/mma-scores': { changefreq: 'hourly', priority: 0.7 },
  '/f1-scores': { changefreq: 'hourly', priority: 0.7 },
  '/predictions': { changefreq: 'daily', priority: 0.9 },
  '/results': { changefreq: 'daily', priority: 0.8 },
  '/premier-league-table': { changefreq: 'daily', priority: 0.8 },
  '/sure-bets': { changefreq: 'daily', priority: 0.7 },
  '/streams': { changefreq: 'hourly', priority: 0.7 },
  '/leaderboard': { changefreq: 'daily', priority: 0.6 },
  // News hub — refreshed continuously as providers publish, so it ranks with
  // the other daily pages rather than falling back to DEFAULT_PRIORITY.
  '/sports-news': { changefreq: 'daily', priority: 0.6 },
  // Previews & Reports hub — fixture-driven, refreshed around matchdays.
  '/previews': { changefreq: 'daily', priority: 0.7 },
  // Club news hubs ("Arsenal news" search intent) — as fresh as the news hub.
  '/team/arsenal': { changefreq: 'daily', priority: 0.6 },
  '/team/chelsea': { changefreq: 'daily', priority: 0.6 },
  '/team/liverpool': { changefreq: 'daily', priority: 0.6 },
  '/team/manchester-city': { changefreq: 'daily', priority: 0.6 },
  '/team/manchester-united': { changefreq: 'daily', priority: 0.6 },
  '/team/tottenham-hotspur': { changefreq: 'daily', priority: 0.6 },
  '/team/los-angeles-lakers': { changefreq: 'daily', priority: 0.6 },
  '/transfers': { changefreq: 'daily', priority: 0.6 },
  '/premium': { changefreq: 'weekly', priority: 0.6 },
  '/about': { changefreq: 'monthly', priority: 0.4 },
  '/help': { changefreq: 'monthly', priority: 0.4 },
  '/contact': { changefreq: 'monthly', priority: 0.3 },
};

const DEFAULT_PRIORITY = { changefreq: 'monthly' as const, priority: 0.3 };

// The definition list is the source of truth. Account and developer pages are
// intentionally omitted because SEO budget should go to public content pages.
const routes: SitemapEntry[] = getIndexableSeoPages()
  .filter((page) => SEO_PAGE_DEFINITIONS[page.path]?.indexable !== false)
  .map((page) => ({
    url: page.path,
    lastmod: LAST_MOD,
    ...(PRIORITY[page.path] || DEFAULT_PRIORITY),
  }));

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
  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>`;
}

export default generateSitemap;
