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
  // The broadcast listing moves as fixtures kick off, so it ranks with the
  // other live surfaces rather than as a monthly page.
  '/broadcasts': { changefreq: 'hourly', priority: 0.7 },
  '/leaderboard': { changefreq: 'daily', priority: 0.6 },
  // News hub — refreshed continuously as providers publish, so it ranks with
  // the other daily pages rather than falling back to DEFAULT_PRIORITY.
  '/sports-news': { changefreq: 'daily', priority: 0.6 },
  // Previews & Reports hub — fixture-driven, refreshed around matchdays.
  '/previews': { changefreq: 'daily', priority: 0.7 },
  '/transfers': { changefreq: 'daily', priority: 0.6 },
  // The club index. It is the only internal page linking to all thirty club
  // hubs, so it ranks with the football hubs rather than with the legal pages.
  '/teams': { changefreq: 'daily', priority: 0.8 },
  '/free-money': { changefreq: 'monthly', priority: 0.6 },
  '/premium': { changefreq: 'weekly', priority: 0.6 },
  '/about': { changefreq: 'monthly', priority: 0.4 },
  '/help': { changefreq: 'monthly', priority: 0.4 },
  '/contact': { changefreq: 'monthly', priority: 0.3 },
};

const DEFAULT_PRIORITY = { changefreq: 'monthly' as const, priority: 0.3 };

// Club news hubs ("Arsenal news" search intent) are registry-driven — the
// list grows without touching this table, so match by prefix.
const TEAM_PRIORITY: { changefreq: SitemapEntry['changefreq']; priority: number } = {
  changefreq: 'daily',
  priority: 0.6,
};

function priorityFor(path: string): { changefreq: SitemapEntry['changefreq']; priority: number } {
  if (PRIORITY[path]) return PRIORITY[path];
  if (path.startsWith('/team/')) return TEAM_PRIORITY;
  return DEFAULT_PRIORITY;
}

// The definition list is the source of truth. Account and developer pages are
// intentionally omitted because SEO budget should go to public content pages.
const routes: SitemapEntry[] = getIndexableSeoPages()
  .filter((page) => SEO_PAGE_DEFINITIONS[page.path]?.indexable !== false)
  .map((page) => ({
    url: page.path,
    lastmod: LAST_MOD,
    ...priorityFor(page.path),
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
