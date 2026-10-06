// Basketball page SEO contract — checked against the BUILT output.
//
// `src/app/pages/NbaScoresPage.guard.test.tsx` locks the source contract; this
// script locks what actually reaches Google: `dist/nba-scores/index.html` is
// the prerendered document Vercel serves for /nba-scores (see the rewrite in
// vercel.json). A regression here — a renamed heading, a dropped canonical, a
// missing JSON-LD graph, a removed internal link — is invisible in unit tests
// and silent in production, which is exactly why it is asserted after build.
//
// Run it with `npm run check:nba-seo` (CI runs it right after `build:check`).
// The values below are the frozen contract documented in
// BASKETBALL_PAGE_UPGRADE_ROADMAP.md §3 and must only change with an approved
// Class B/C ticket.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('dist');
const pagePath = resolve(root, 'nba-scores/index.html');
const sitemapPath = resolve(root, 'sitemap.xml');
const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

if (!existsSync(pagePath)) {
  console.error(`✗ ${pagePath} is missing — run \`npm run build\` first.`);
  process.exit(1);
}

const html = readFileSync(pagePath, 'utf8');
const decode = (value) => value.replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/&quot;/g, '"');

// ── Head ─────────────────────────────────────────────────────────────────────
const title = html.match(/<title>([\s\S]*?)<\/title>/)?.[1];
const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1];
const robots = html.match(/<meta name="robots" content="([^"]*)"/)?.[1];
const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
const ogUrl = html.match(/<meta property="og:url" content="([^"]*)"/)?.[1];
const ogImage = html.match(/<meta property="og:image" content="([^"]*)"/)?.[1];

check(
  decode(title ?? '') === 'NBA Scores, Fixtures & Results | ScoreHub',
  `title changed: ${JSON.stringify(title)}`,
);
check(
  decode(description ?? '') ===
    'Follow NBA scores, game times, live updates and recent results with ScoreHub basketball coverage.',
  `description changed: ${JSON.stringify(description)}`,
);
check(robots === 'index, follow', `robots must stay index, follow — got ${JSON.stringify(robots)}`);
check(
  canonical === 'https://livescoredashboard2.vercel.app/nba-scores',
  `canonical changed: ${JSON.stringify(canonical)}`,
);
check(ogUrl === canonical, `og:url must mirror the canonical — got ${JSON.stringify(ogUrl)}`);
check(
  typeof ogImage === 'string' && ogImage.startsWith('https://'),
  'og:image must stay an absolute URL',
);

// ── Prerendered body (what a crawler reads before JS runs) ───────────────────
check(html.includes('<h1>NBA Scores</h1>'), 'prerendered H1 "NBA Scores" is missing');
check(
  html.includes('data-seo-route="/nba-scores"'),
  'prerendered fallback marker data-seo-route="/nba-scores" is missing',
);
check(html.includes('Basketball coverage'), 'eyebrow "Basketball coverage" is missing');
for (const href of ['/matches', '/results', '/football-live-scores']) {
  check(html.includes(`href="${href}"`), `static internal link ${href} is missing`);
}

// ── JSON-LD graph ────────────────────────────────────────────────────────────
const jsonLd = html.match(
  /<script id="scorehub-seo-jsonld" type="application\/ld\+json">([\s\S]*?)<\/script>/,
)?.[1];
check(typeof jsonLd === 'string', 'JSON-LD script #scorehub-seo-jsonld is missing');
if (typeof jsonLd === 'string') {
  try {
    const graph = JSON.parse(jsonLd)['@graph'] ?? [];
    const types = graph.map((node) => node['@type']);
    for (const type of ['Organization', 'WebSite', 'CollectionPage', 'BreadcrumbList']) {
      check(types.includes(type), `JSON-LD @graph lost its ${type} node`);
    }
    const collection = graph.find((node) => node['@type'] === 'CollectionPage');
    check(
      collection?.url === canonical,
      `JSON-LD CollectionPage url must be the canonical — got ${JSON.stringify(collection?.url)}`,
    );
  } catch {
    failures.push('JSON-LD block is not valid JSON');
  }
}

// ── Sitemap entry ────────────────────────────────────────────────────────────
if (!existsSync(sitemapPath)) {
  failures.push(`${sitemapPath} is missing`);
} else {
  const sitemap = readFileSync(sitemapPath, 'utf8');
  const block = sitemap.match(/<url>\s*<loc>[^<]*\/nba-scores<\/loc>[\s\S]*?<\/url>/)?.[0];
  check(Boolean(block), '/nba-scores missing from dist/sitemap.xml');
  check(block?.includes('<changefreq>hourly</changefreq>') === true, 'sitemap changefreq must stay hourly');
  check(block?.includes('<priority>0.8</priority>') === true, 'sitemap priority must stay 0.8');
}

if (failures.length) {
  console.error('✗ Basketball page SEO contract violated:');
  for (const failure of failures) console.error(`  - ${failure}`);
  console.error('\nSee BASKETBALL_PAGE_UPGRADE_ROADMAP.md §3 before changing any of these values.');
  process.exit(1);
}
console.log('✓ Basketball page SEO contract intact (dist/nba-scores/index.html + sitemap.xml).');
