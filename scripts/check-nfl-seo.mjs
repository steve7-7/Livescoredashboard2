// NFL page SEO contract — checked against the BUILT output.
//
// `/nfl-scores` is the site's biggest impression earner and its thinnest page:
// before this contract existed its prerendered document was 59 words of prose
// and three link cards, while the seven listings around it on page one for
// "nfl scores" all printed facts. This script locks what actually reaches
// Google — the head, the week snapshot, the internal links — so a regression
// fails CI instead of quietly returning the page to a placeholder listing.
//
// Run it with `npm run check:nfl-seo` (CI runs it right after the basketball
// contract). The snapshot block is best-effort and only asserted when the
// build actually rendered it; CI has no ESPN access, so it will not.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('dist');
const pagePath = resolve(root, 'nfl-scores/index.html');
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
const decoded = html
  .replace(/&amp;/g, '&')
  .replace(/&#0?39;/g, "'")
  .replace(/&quot;/g, '"')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>');

const decodeEntities = (value) =>
  value
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

const title = decodeEntities(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '');
const description = decodeEntities(
  html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '',
);
const robots = html.match(/<meta name="robots" content="([^"]*)"/)?.[1];
const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
const ogUrl = html.match(/<meta property="og:url" content="([^"]*)"/)?.[1];
const ogImage = html.match(/<meta property="og:image" content="([^"]*)"/)?.[1];

// ── Head ─────────────────────────────────────────────────────────────────────
// Pinned, not pattern-matched: the whole point of the rewrite was that this
// page's listing stopped being three generic nouns. It must not drift back.
check(
  title === 'NFL Scores — Live Results & Kick-off Times | ScoreHub',
  `title changed: ${JSON.stringify(title)}`,
);
check(
  description ===
    "NFL scores for every game of the week — live results as they finish, kick-off times, and every team's record across the full schedule.",
  `description changed: ${JSON.stringify(description)}`,
);
// A snippet that fits. Google truncates around 155 characters; a description
// that overruns loses the sentence that was doing the work.
check(
  typeof description === 'string' && description.length <= 155,
  `description is ${description?.length ?? 0} characters — over the 155 a snippet shows`,
);
check(
  typeof title === 'string' && title.length <= 60,
  `title is ${title?.length ?? 0} characters — likely truncated in results`,
);
check(robots === 'index, follow', `robots must stay index, follow — got ${JSON.stringify(robots)}`);
check(
  canonical === 'https://scorehub.hyper.co.ke/nfl-scores',
  `canonical changed: ${JSON.stringify(canonical)}`,
);
check(ogUrl === canonical, `og:url must mirror the canonical — got ${JSON.stringify(ogUrl)}`);
check(
  typeof ogImage === 'string' && ogImage.startsWith('https://'),
  'og:image must stay an absolute URL',
);
// The page now declares a purpose-built 1200×630 card instead of the square
// league crest. Two things have to stay true together, so both are pinned:
// the card type matches the image's shape, and the image is really that wide.
// Swapping the crest back in without flipping the card type would crop the
// mark; swapping a square file in under the same name would stretch it.
check(
  html.includes('<meta name="twitter:card" content="summary_large_image" />'),
  'twitter:card must be summary_large_image — the NFL page declares a wide card',
);
check(
  ogImage === 'https://scorehub.hyper.co.ke/og-image-nfl.jpg',
  `og:image changed: ${JSON.stringify(ogImage)} — the NFL page uses its own card`,
);
check(
  /<meta name="twitter:image" content="https:\/\/scorehub\.hyper\.co\.ke\/og-image-nfl\.jpg" \/>/.test(html),
  'twitter:image must carry the same wide card as og:image',
);

// ── The card itself ──────────────────────────────────────────────────────────
// A meta tag pointing at a 500×500 file declared `summary_large_image` is the
// failure this whole change exists to avoid, and no HTML assertion can catch
// it. The card ships as a JPEG (the PNG original was 747 kB), so walk the
// marker segments to the SOF header, which carries the real pixel dimensions.
const CARD = resolve('public/og-image-nfl.jpg');
if (!existsSync(CARD)) {
  failures.push('public/og-image-nfl.jpg is missing — the NFL social card was not shipped');
} else {
  const buf = readFileSync(CARD);
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  let width = 0;
  let height = 0;
  for (let i = 2; isJpeg && i + 9 < buf.length; ) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    const length = buf.readUInt16BE(i + 2);
    // SOF0..SOF15 carry the frame size; C4/C8/CC are DHT/JPG/DAC, not frames.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      height = buf.readUInt16BE(i + 5);
      width = buf.readUInt16BE(i + 7);
      break;
    }
    i += 2 + length;
  }
  check(isJpeg, 'public/og-image-nfl.jpg is not a JPEG');
  // 1.91:1 is what every social feed crops to. Anything else gets cropped.
  check(
    width === 1200 && height === 630,
    `the NFL card is ${width}×${height} — it must be 1200×630 to survive a 1.91:1 crop`,
  );
}

// ── Prerendered body (what a crawler reads before JS runs) ───────────────────
check(html.includes('<h1>NFL Scores</h1>'), 'prerendered H1 "NFL Scores" is missing');
check(
  html.includes('data-seo-route="/nfl-scores"'),
  'prerendered fallback marker data-seo-route="/nfl-scores" is missing',
);
check(html.includes('NFL coverage'), 'eyebrow "NFL coverage" is missing');

// The word count is the actual fix for "many impressions, few clicks": a page
// Google cannot build a snippet from earns the impression and loses the click.
//
// Two floors, because the page legitimately has two shapes. The static one —
// intro, exits, footer — must clear 100 on every build; it was 59 before the
// upgrade, so 100 still catches a regression. The snapshot path is held to a
// higher bar, and is only asserted when the build actually rendered it: CI has
// no ESPN access, and a gate that fails for lack of the network would be a gate
// everyone learns to ignore.
const bodyText = decoded
  .slice(decoded.indexOf('<div id="root">'))
  .replace(/<script[\s\S]*?<\/script>/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();
const wordCount = bodyText ? bodyText.split(' ').length : 0;
const hasSnapshotNow = html.includes('aria-labelledby="seo-nfl-snapshot-heading"');
const MIN_WORDS = 100;
const MIN_WORDS_WITH_SNAPSHOT = 200;
check(
  wordCount >= MIN_WORDS,
  `prerendered body is ${wordCount} words — below the ${MIN_WORDS}-word floor (it was 59 before the NFL upgrade)`,
);
if (hasSnapshotNow) {
  check(
    wordCount >= MIN_WORDS_WITH_SNAPSHOT,
    `prerendered body is ${wordCount} words — the week snapshot should take it past ${MIN_WORDS_WITH_SNAPSHOT}`,
  );
}

// The exits. These were three links that dead-ended; the page now points at a
// football hub, the broadcast board, the news desk — and, since the NFL club
// hubs exist, into the league web at club level. The club links are the ones
// that matter for the crawl graph: a league page that links to nothing inside
// the league is a leaf.
for (const href of [
  '/matches',
  '/results',
  '/sport/football',
  '/broadcasts',
  '/sports-news',
  '/teams',
]) {
  check(html.includes(`href="${href}"`), `internal link ${href} is missing`);
}

// Every featured club link must be a real page: the href has to be one the
// registry produces, and its prerendered document has to exist in this build.
// Listing a club the build did not emit is how internal links rot.
const featuredTeams = ['dallas-cowboys', 'kansas-city-chiefs', 'philadelphia-eagles'];
for (const slug of featuredTeams) {
  check(html.includes(`href="/team/${slug}"`), `NFL team link /team/${slug} is missing`);
}
const clubDir = resolve('dist', 'team');
if (existsSync(clubDir)) {
  const clubs = readdirSync(clubDir);
  check(
    clubs.length >= 60,
    `only ${clubs.length} club pages prerendered — the NFL hubs are missing`,
  );
  for (const slug of featuredTeams) {
    check(clubs.includes(slug), `/team/${slug} did not prerender`);
  }
} else {
  failures.push('dist/team/ is missing — no club pages prerendered at all');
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
    // "Nfl Scores" was the URL title-cased by a naive replace. It is a proper
    // noun, and Google can print a breadcrumb in place of the URL line.
    const crumbs = graph.find((node) => node['@type'] === 'BreadcrumbList')?.itemListElement ?? [];
    const names = crumbs.map((item) => item?.name);
    check(
      !names.includes('Nfl Scores'),
      'breadcrumb still auto-title-cases the path to "Nfl Scores"',
    );
  } catch {
    failures.push('JSON-LD block is not valid JSON');
  }
}

// ── FAQ block ───────────────────────────────────────────────────────────────
// Pinned question by question: the copy is the crawler-visible part, and it has
// to stay true of the page (kick-off windows, what the board does, what the
// broadcast listing can promise). Loosening one of these is an edit someone has
// to make deliberately, in both places.
const FAQ_QUESTIONS = [
  'What time do NFL games kick off?',
  'How often do NFL scores update?',
  'Does “football” on ScoreHub mean the NFL?',
  'Can I watch NFL games on ScoreHub?',
  'Where can I find last week’s NFL results?',
  // Added with the AFC/NFC table that now renders under the board — the answer
  // says the table is on this page, so it only holds while that section exists
  // (`SportsLandingPage.standings.test.tsx` is what keeps it true).
  'Where can I see the NFL standings?',
];

check(
  html.includes('aria-labelledby="seo-faq-heading"'),
  'prerendered FAQ section (aria-labelledby="seo-faq-heading") is missing',
);
for (const question of FAQ_QUESTIONS) {
  check(decoded.includes(question), `prerendered FAQ question is missing: ${question}`);
}
check(!decoded.includes('<details></details>'), 'prerendered FAQ block rendered without answers');

if (typeof jsonLdRaw === 'string') {
  try {
    const graph = JSON.parse(jsonLdRaw)['@graph'] ?? [];
    const faqNode = graph.find((node) => node['@type'] === 'FAQPage');
    check(Boolean(faqNode), 'JSON-LD @graph lost its FAQPage node');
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

// ── Week snapshot (optional by design) ──────────────────────────────────────
// Same contract as the NBA block: absent is fine (CI has no ESPN access), but
// when it is present it must be labelled as a build-time snapshot and must
// never present a running game as a live score.
const hasSnapshot = html.includes('aria-labelledby="seo-nfl-snapshot-heading"');
if (hasSnapshot) {
  check(
    decoded.includes('when this page was last built'),
    'snapshot must state that it is a build-time snapshot',
  );
  check(
    decoded.includes('always fresher than this list'),
    'snapshot must point readers to the live board',
  );
  check(
    /built, [A-Z][a-z]+day, \d/.test(decoded),
    'snapshot must carry the instant it was taken',
  );
  check(
    html.includes('seo-prerender__tonight'),
    'snapshot rendered without the week summary line',
  );
  check(
    /(Week \d+|Wild Card|Divisional Round|Conference Championship|Super Bowl|NFL):? ?\d+ game/.test(
      decoded,
    ) || /every game on this slate has finished/.test(decoded),
    'the week summary line must state the slate plainly',
  );
  // Games in progress are now listed, because "nfl" in a search box asks for
  // live scores and a bare count gives a crawler nothing to quote. What makes
  // that honest is the label, so the label is the check: if a quarter clock is
  // printed at all it must sit under "In progress when this page was built",
  // above the results list — never mixed in with finals.
  const liveHeading = decoded.indexOf('In progress when this page was built');
  if (/\(Q[1-4] \d/.test(decoded)) {
    const clock = decoded.search(/\(Q[1-4] \d/);
    const resultsHeading = decoded.indexOf('Most recent results');
    check(
      liveHeading >= 0 && liveHeading < clock,
      'a quarter clock was printed without the "in progress when this page was built" heading above it',
    );
    check(
      resultsHeading < 0 || clock < resultsHeading,
      'a quarter clock leaked into the results list — live scores must stay in their own block',
    );
  }
  // The heading may only appear when there is a game to put under it.
  if (liveHeading >= 0) {
    check(
      /In progress when this page was built/.test(decoded),
      'the live heading is present but unnamed',
    );
  }
  check(
    decoded.includes('<h3>Most recent results</h3>') ||
      decoded.includes('<h3>Still to play</h3>') ||
      decoded.includes('<h3>On bye</h3>'),
    'snapshot rendered without any content',
  );
  // ── Slate structured data ────────────────────────────────────────────────
  // The page now carries the games themselves in the graph, not just prose
  // about them. Two things must hold: the node exists where the hydrated page
  // will rebuild it (same `@id`, same canonical), and every game it names is a
  // game the document actually prints — markup that describes something a
  // visitor cannot see is the failure mode `seoSocial.test.ts` exists for.
  check(
    typeof jsonLdRaw === 'string',
    'JSON-LD script is missing — the slate cannot be read',
  );
  try {
    const graph = JSON.parse(String(jsonLdRaw).replace(/\\u003c/g, '<'))['@graph'] ?? [];
    const slate = graph.find((node) => node['@type'] === 'ItemList');
    if (!slate) {
      failures.push('JSON-LD @graph lost its NFL ItemList (the slate the page prints)');
    } else {
      check(
        slate['@id'] === `${canonical}#slate`,
        `ItemList @id must be ${canonical}#slate — got ${JSON.stringify(slate['@id'])}`,
      );
      const entries = slate.itemListElement ?? [];
      check(
        slate.numberOfItems === entries.length,
        `ItemList numberOfItems (${slate.numberOfItems}) disagrees with its ${entries.length} entries`,
      );
      check(entries.length > 0, 'the NFL ItemList is present but empty');
      for (const entry of entries) {
        const item = entry?.item ?? {};
        check(
          item['@type'] === 'SportsEvent',
          `ItemList entry ${entry?.position} is ${JSON.stringify(item['@type'])}, not a SportsEvent`,
        );
        check(
          typeof item['@id'] === 'string' && item['@id'].startsWith(canonical),
          `SportsEvent @id must be anchored to the canonical — got ${JSON.stringify(item['@id'])}`,
        );
        check(
          typeof item.name === 'string' && item.name.length > 0,
          `SportsEvent ${entry?.position} has no name`,
        );
        for (const team of [item.homeTeam?.name, item.awayTeam?.name]) {
          check(
            typeof team === 'string' && decoded.includes(team),
            `SportsEvent names ${JSON.stringify(team)}, which the page never prints`,
          );
        }
      }
    }
  } catch {
    failures.push('JSON-LD block is not valid JSON');
  }
} else {
  // Nothing may point at a block that is not there.
  check(
    !html.includes('seo-nfl-snapshot-heading'),
    'a reference to the NFL snapshot heading survived without the section',
  );
  check(
    !html.includes('#slate'),
    'slate markup survived without the snapshot that produced it',
  );
}

// The NBA page's own blocks stay scoped to it. This is the inverse of the check
// in check-nba-seo.mjs: that one guards against the NBA snapshot leaking out,
// this one guards against the NFL one leaking in.
check(
  !html.includes('seo-snapshot-heading'),
  '/nfl-scores gained the NBA snapshot — that block is scoped to /nba-scores',
);

// ── Sitemap entry ────────────────────────────────────────────────────────────
if (!existsSync(sitemapPath)) {
  failures.push(`${sitemapPath} is missing`);
} else {
  const sitemap = readFileSync(sitemapPath, 'utf8');
  const block = sitemap.match(/<url>\s*<loc>[^<]*\/nfl-scores<\/loc>[\s\S]*?<\/url>/)?.[0];
  check(Boolean(block), '/nfl-scores missing from dist/sitemap.xml');
  check(block?.includes('<changefreq>hourly</changefreq>') === true, 'sitemap changefreq must stay hourly');
  check(block?.includes('<priority>0.8</priority>') === true, 'sitemap priority must stay 0.8');
}

if (failures.length) {
  console.error('✗ NFL page SEO contract violated:');
  for (const failure of failures) console.error(`  - ${failure}`);
  console.error('\nSee NFL_SERP_PREVIEW.html §5 for why each of these is pinned.');
  process.exit(1);
}
console.log(
  `✓ NFL page SEO contract intact (dist/nfl-scores/index.html · ${wordCount} prerendered words${
    hasSnapshot ? ' · week snapshot present' : ' · no snapshot this build'
  }).`,
);
