// Club page SEO contract — checked against the BUILT output.
//
// `src/utils/seoLinkGraph.test.ts` locks the link graph in source; this script
// locks what actually reaches Google: one prerendered document per club plus
// the `/teams` hub, exactly as Vercel serves them.
//
// Two classes of assertion live here, and the split matters:
//
//   1. **Structural** — canonical, robots, the hub link, sibling links. These
//      hold on every build, including a CI build with no network, so they are
//      unconditional.
//   2. **Snapshot** — the results, fixtures and headlines injected at build
//      time. These are best-effort by design: when ESPN is unreachable the
//      blocks are absent rather than wrong. So they are asserted *only when
//      present*, which keeps the check honest offline without letting a
//      regression through offline.
//
// Run it with `npm run check:team-seo` (CI runs it right after `build:check`).
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('dist');
const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const SITE_URL = 'https://livescoredashboard2.vercel.app';

// The club list is read from the registry so this check cannot go stale when a
// club is added: parse the slugs and the launch flags out of the TypeScript
// source rather than duplicating thirty names here.
const registry = readFileSync(resolve('src/app/data/teamHubs.ts'), 'utf8');
const clubs = [...registry.matchAll(
  /slug:\s*'([^']+)'[\s\S]*?espnTeamId:\s*'([^']+)'[\s\S]*?leagueSlug:\s*'([^']+)'([\s\S]*?)\n  \},/g,
)].map(([, slug, espnTeamId, leagueSlug, tail]) => ({
  slug,
  espnTeamId,
  leagueSlug,
  gated: /indexable:\s*false/.test(tail),
}));

check(clubs.length > 20, `parsed only ${clubs.length} clubs out of the registry`);
const indexable = clubs.filter((club) => !club.gated);

const decode = (value) =>
  value
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

function readPage(path) {
  const file = resolve(root, path.replace(/^\//, ''), 'index.html');
  if (!existsSync(file)) return null;
  return readFileSync(file, 'utf8');
}

function attr(html, pattern) {
  const match = html.match(pattern);
  return match ? decode(match[1]) : undefined;
}

function bodyText(html) {
  const main = html.match(/<main class="seo-prerender__content">([\s\S]*?)<\/main>/);
  if (!main) return '';
  return decode(main[1].replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

// ── The club index ───────────────────────────────────────────────────────────
const hubHtml = readPage('/teams');
check(Boolean(hubHtml), 'dist/teams/index.html is missing — the club index did not prerender');

if (hubHtml) {
  check(
    Boolean(attr(hubHtml, /<link rel="canonical" href="([^"]*)"/)) &&
      attr(hubHtml, /<link rel="canonical" href="([^"]*)"/) === `${SITE_URL}/teams`,
    'the club index lost its self-canonical',
  );
  check(
    attr(hubHtml, /<meta name="robots" content="([^"]*)"/) === 'index, follow',
    'the club index is not indexable',
  );

  const hubLinks = new Set([...hubHtml.matchAll(/href="(\/team\/[^"]+)"/g)].map((m) => m[1]));
  for (const club of indexable) {
    check(hubLinks.has(`/team/${club.slug}`), `the club index does not link to /team/${club.slug}`);
  }
  for (const club of clubs.filter((entry) => entry.gated)) {
    check(
      !hubLinks.has(`/team/${club.slug}`),
      `the club index links to the gated club /team/${club.slug}`,
    );
  }
}

// ── Every club page ──────────────────────────────────────────────────────────
let snapshotsRendered = 0;
let thinnest = { slug: null, words: Infinity };

for (const club of clubs) {
  const path = `/team/${club.slug}`;
  const html = readPage(path);

  if (club.gated) {
    if (html) {
      check(
        attr(html, /<meta name="robots" content="([^"]*)"/) === 'noindex, nofollow',
        `${path} is gated in the registry but prerendered as indexable`,
      );
    }
    continue;
  }

  if (!html) {
    failures.push(`${path} did not prerender`);
    continue;
  }

  const canonical = attr(html, /<link rel="canonical" href="([^"]*)"/);
  check(canonical === `${SITE_URL}${path}`, `${path} canonical is ${canonical}, expected ${SITE_URL}${path}`);
  check(
    attr(html, /<meta name="robots" content="([^"]*)"/) === 'index, follow',
    `${path} is not indexable`,
  );
  check(
    attr(html, /<h1>([^<]*)<\/h1>/)?.endsWith('News'),
    `${path} heading does not read as club news`,
  );

  // The regression this whole change exists for: a club page with no inbound
  // link from any prerendered document. The hub link is the guaranteed one.
  check(/href="\/teams"/.test(html), `${path} has no link back to the club index`);

  const siblingLinks = new Set(
    [...html.matchAll(/href="(\/team\/[^"]+)"/g)]
      .map((m) => m[1])
      .filter((href) => href !== path),
  );
  check(
    siblingLinks.size >= 3,
    `${path} links to only ${siblingLinks.size} sibling clubs; expected at least 3`,
  );

  const words = bodyText(html).split(/\s+/).filter(Boolean).length;
  if (words < thinnest.words) thinnest = { slug: club.slug, words };

  // ── Snapshot block, asserted only when the build had data ──────────────────
  const hasForm = html.includes('aria-labelledby="seo-club-form-heading"');
  const hasNews = html.includes('aria-labelledby="seo-club-news-heading"');

  if (hasForm) {
    snapshotsRendered += 1;
    check(
      /when this page was last built/.test(html),
      `${path} renders a schedule block with no build-time stamp — it could read as live`,
    );
    check(
      /class="seo-prerender__ledger"/.test(html),
      `${path} schedule block has no ledger rows`,
    );
    // A snapshot section must never claim to be live.
    check(!/live score:/i.test(html), `${path} presents its snapshot as a live score`);
  }

  if (hasNews) {
    check(
      /Reported by ESPN/.test(html),
      `${path} renders a headlines block without attributing the source`,
    );
  }

  // A club page with neither block is the pre-change document. It is allowed
  // offline, but it must be the *only* kind of thin page that ships.
  if (!hasForm && !hasNews) {
    check(
      words >= 120,
      `${path} has no snapshot and only ${words} words — it is a thin page`,
    );
  }
}

// ── Sitemap ──────────────────────────────────────────────────────────────────
const sitemapPath = resolve(root, 'sitemap.xml');
check(existsSync(sitemapPath), 'dist/sitemap.xml is missing');
if (existsSync(sitemapPath)) {
  const sitemap = readFileSync(sitemapPath, 'utf8');
  const locs = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]));

  check(locs.has(`${SITE_URL}/teams`), 'the sitemap does not list /teams');
  for (const club of indexable) {
    check(locs.has(`${SITE_URL}/team/${club.slug}`), `the sitemap does not list /team/${club.slug}`);
  }
  for (const club of clubs.filter((entry) => entry.gated)) {
    check(
      !locs.has(`${SITE_URL}/team/${club.slug}`),
      `the sitemap lists the gated club /team/${club.slug}`,
    );
  }
}

// ── Report ───────────────────────────────────────────────────────────────────
if (failures.length > 0) {
  console.error(`✗ ${failures.length} club SEO check(s) failed:`);
  for (const failure of failures) console.error(`  · ${failure}`);
  process.exit(1);
}

console.log(
  `✅ Club page SEO OK — ${indexable.length} indexable clubs, ${clubs.length - indexable.length} gated, ` +
    `${snapshotsRendered} with build-time snapshots, thinnest ${thinnest.words} words (${thinnest.slug}).`,
);
