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
const decode = (value) =>
  value
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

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
    'Live basketball scores, fixtures and results across the NBA, WNBA, NBA G League, NBA Summer League, NCAA men’s and women’s college basketball, the NBL, FIBA World Cup and Olympic basketball with ScoreHub.',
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
// §3 item 10 — the three frozen links. 3.2 appended four more (asserted below);
// nothing here may ever be removed.
for (const href of ['/matches', '/results', '/football-live-scores']) {
  check(html.includes(`href="${href}"`), `static internal link ${href} is missing`);
}
// Phase 3.2 (Class B, approved): the appended basketball-related links.
for (const href of ['/sport/basketball', '/streams', '/predictions', '/sports-news']) {
  check(
    html.includes(`href="${href}"`),
    `appended internal link ${href} is missing (Phase 3.2)`,
  );
}

// ── JSON-LD graph ────────────────────────────────────────────────────────────
const jsonLdRaw = html.match(
  /<script id="scorehub-seo-jsonld" type="application\/ld\+json">([\s\S]*?)<\/script>/,
)?.[1];
check(typeof jsonLdRaw === 'string', 'JSON-LD script #scorehub-seo-jsonld is missing');
if (typeof jsonLdRaw === 'string') {
  try {
    const graph = JSON.parse(jsonLdRaw)['@graph'] ?? [];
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

// ── FAQ block (Phase 3.1, Class B — approved additive release) ───────────────
// The block adds crawler-visible copy plus a FAQPage node. It must arrive as an
// addition: the frozen items above are asserted before this point, and the FAQ
// copy is pinned so it cannot drift silently.
const FAQ_QUESTIONS = [
  'What time do NBA games start?',
  'Where can I find last night’s NBA scores?',
  'How often do NBA scores update?',
  'Can I see quarter-by-quarter NBA scores?',
  'What other basketball leagues does ScoreHub cover?',
];

check(
  html.includes('aria-labelledby="seo-faq-heading"'),
  'prerendered FAQ section (aria-labelledby="seo-faq-heading") is missing',
);
const decodedHtml = decode(html);
for (const question of FAQ_QUESTIONS) {
  check(decodedHtml.includes(question), `prerendered FAQ question is missing: ${question}`);
}
check(
  !decodedHtml.includes('<details></details>'),
  'prerendered FAQ block rendered without answers',
);

if (typeof jsonLdRaw === 'string') {
  try {
    const graph = JSON.parse(jsonLdRaw)['@graph'] ?? [];
    const faqNode = graph.find((node) => node['@type'] === 'FAQPage');
    check(Boolean(faqNode), 'JSON-LD @graph lost its FAQPage node (Phase 3.1)');
    check(
      faqNode?.['@id'] === `${canonical}#faq`,
      `JSON-LD FAQPage @id must be ${canonical}#faq — got ${JSON.stringify(faqNode?.['@id'])}`,
    );
    const questions = (faqNode?.mainEntity ?? []).map((entry) => entry?.name);
    check(
      JSON.stringify(questions) === JSON.stringify(FAQ_QUESTIONS),
      `JSON-LD FAQPage questions changed: ${JSON.stringify(questions)}`,
    );
  } catch {
    failures.push('JSON-LD block is not valid JSON');
  }
}

// ── Build-time snapshot (Phase 3.3 — optional by design) ─────────────────────
// The snapshot only exists when the build could reach the NBA scoreboard
// (`npm run build` in CI has no such access; see scripts/nba-snapshot-fixture.mjs
// for verifying the rendered path offline). Two rules hold either way:
// when it is absent nothing may reference it, and when it is present it must
// be labelled as a build-time snapshot — never as live scores.
const snapshotMatches = html.includes('aria-labelledby="seo-snapshot-heading"');
if (snapshotMatches) {
  check(
    decodedHtml.includes('when this page was last built'),
    'snapshot section must state that it is a build-time snapshot',
  );
  check(
    decodedHtml.includes('always fresher than this list'),
    'snapshot section must point readers to the live board',
  );
  check(
    /built, [A-Z][a-z]+day, \d/.test(decodedHtml),
    'snapshot section must carry the instant it was taken',
  );
  // A snapshot with no games would be noise; the builder returns null instead.
  check(
    decodedHtml.includes('<h3>Most recent results</h3>') ||
      decodedHtml.includes('<h3>Today’s schedule</h3>'),
    'snapshot section rendered without any content',
  );
  // The summary line (Phase 3.5) is the freshness signal a crawler can read
  // above the fold, so a snapshot without it is an incomplete release.
  check(
    html.includes('seo-prerender__tonight'),
    'snapshot rendered without the "tonight" summary line (Phase 3.5)',
  );
  check(
    /Tonight: \d+ NBA game|No NBA games are scheduled today/.test(decodedHtml),
    'the "tonight" line must state the schedule plainly',
  );
}

// The Phase 3.1 addition is scoped to the pages that were approved for it: a
// FAQ block appearing on any other sibling sport page would be an unapproved
// change on that URL. `/nfl-scores` gained its own FAQ — and its own contract,
// `scripts/check-nfl-seo.mjs`, which pins the questions — so it is no longer in
// this list. The other three remain: no FAQ without a ticket.
for (const sibling of ['nhl-scores', 'mlb-scores', 'tennis-scores']) {
  const siblingPath = resolve(root, sibling, 'index.html');
  if (!existsSync(siblingPath)) continue;
  const siblingHtml = readFileSync(siblingPath, 'utf8');
  check(
    !siblingHtml.includes('"@type":"FAQPage"'),
    `${sibling} gained a FAQPage node — no FAQ is approved for this page yet`,
  );
  // Scoped by *identity*, not by the absence of any snapshot: /nfl-scores now
  // ships its own week snapshot (see scripts/check-nfl-seo.mjs), which is a
  // separate, approved block. What may not appear is the NBA one.
  check(
    !siblingHtml.includes('seo-snapshot-heading') &&
      !siblingHtml.includes('>NBA snapshot<'),
    `${sibling} gained the NBA snapshot — Phase 3.3 is scoped to /nba-scores`,
  );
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
