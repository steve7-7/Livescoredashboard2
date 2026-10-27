# Search Console "Not Indexed" audit — livescoredashboard2.vercel.app

**Date:** 2026-10-27
**Scope:** all 63 URLs in `https://livescoredashboard2.vercel.app/sitemap.xml`

---

## 1. First, the honest part: I can't read your Search Console

The URL you sent (`search.google.com/search-console/index/drilldown?resource_id=…&item_key=…`)
requires a Google session. My fetch was redirected to `accounts.google.com/signin`, so
**I cannot see which of your pages Google reports as indexed, or Google's verbatim
reason string for each.**

Everything below is a live-site audit: I fetched all 63 sitemap URLs as Googlebot would
and measured the things that make Google hand down a "not indexed" verdict. This tells
you *why* pages are being dropped, but not *which* ones Google has already dropped —
only your GSC shows that.

**To get the exact list yourself:** Search Console → Indexing → Pages → click the
reason (e.g. "Crawled – currently not indexed") → "Examples" table → export.
The five reason buckets and what each one means here are in §6.

---

## 2. What is NOT wrong (verified, so don't waste time here)

I crawled all 63 sitemap URLs. Every single one:

| Check | Result |
|---|---|
| HTTP status | **63/63 return 200** |
| `meta robots` | **63/63 `index, follow`** — nothing self-noindexed |
| Prerendered HTML | **63/63** carry a `data-seo-route` server-rendered block |
| Self-canonical | **63/63** canonical == its own URL — no wrong-canonical bug |
| Meta descriptions | **63/63 unique** — no duplicate-description penalty |
| robots.txt | allows all 63 (only `/admin`, `/api/`, `/private/`, `/webhook` blocked) |
| Titles | unique and route-specific |
| JSON-LD | `WebPage` / `BreadcrumbList` / `FAQPage` present |

So the plumbing is correct. **The pages are being rejected on quality/duplication
grounds, not because of a technical block.** That is why you see "not indexed" with no
error next to it.

---

## 3. Cause #1 — 30 club pages are near-identical (biggest problem)

The 30 `/team/*` pages are all generated from one template in
`src/utils/seoPages.ts` (function at line ~75). The only variable is `hub.blurb`,
one sentence. Everything else is hard-coded:

- the same 5 "Explore ScoreHub" link cards on every page
- the same single FAQ, with only the club name swapped
- the same closing line

**Measured word overlap between pages** (unique words of 4+ chars, `main` text only):

| Pair | Shared words | Page A words | Page B words | Overlap |
|---|---|---|---|---|
| Arsenal ↔ Chelsea | 64 | 67 | 73 | **95.5%** |
| Arsenal ↔ Liverpool | 64 | 67 | 70 | **95.5%** |
| Arsenal ↔ Man Utd | 64 | 67 | 68 | **95.5%** |
| Arsenal ↔ Real Madrid | 64 | 67 | 70 | **95.5%** |
| Arsenal ↔ Marseille | 62 | 67 | 65 | **95.4%** |

Body text per team page is **~1,100 characters (~170 words)**. The real content — the
actual ESPN headlines — is fetched client-side after hydration, so it is **not in the
HTML Google indexes on first pass**.

This is the textbook trigger for **"Crawled – currently not indexed"**: Google fetched
the page, decided 30 pages saying the same 170 words add nothing, and dropped them.
Google will keep a couple and discard the rest.

---

## 4. Cause #2 — 39 of 63 pages are effectively orphaned

I extracted every internal `href` from all 63 pages and counted inbound links per URL:

| Page | Inbound internal links |
|---|---|
| `/matches` | 50 |
| `/results` | 46 |
| `/predictions` | 41 |
| `/sports-news` | 37 |
| `/transfers` | 30 |
| **`/team/*` (all 30 pages)** | **0** |
| `/f1-scores`, `/golf-scores`, `/mlb-scores`, `/mma-scores`, `/nfl-scores`, `/nhl-scores`, `/previews`, `/partners`, `/careers`, `/premium`, `/press` | **0** |
| `/tennis-scores`, `/streams`, `/sure-bets`, `/leaderboard`, `/accessibility`, `/cookies`, `/terms` | 1 |
| `/privacy`, `/advertise` | 2 |
| `/premier-league-table`, `/premier-league-live-scores` | 3 |

**The 30 club pages are reachable only through the sitemap.** Nothing on the site links
to them in the HTML Google crawls.

The links do exist in your React app — `SportsNewsPage.tsx` line 268 renders a chip for
every `TOP_CLUB_HUBS` entry linking to `teamNewsPath(...)` — but that markup is **not in
the prerendered HTML**; it only appears after JS hydration. Same for the nav.

Consequence: Google discovers them via the sitemap, sees no internal PageRank pointing
at them, and parks them in "Discovered/Crawled – currently not indexed" indefinitely.

---

## 5. Cause #3 — thin content across the board, + two smaller issues

### 5a. 61 of 63 pages have under ~200 words of text

Text length inside the prerendered `<main>`, in characters:

| Text length | Pages |
|---|---|
| 533 – 964 | **28** |
| 1,055 – 1,214 | **33** |
| 1,546 | 1 (`/`) |
| 3,250 | 1 (`/nba-scores`) |

Even the best page (`/nba-scores`, which has a real basketball snapshot injected at build
time) is only ~500 words. Every other page is a stub with a heading, a sentence, and
link cards. Google's quality threshold for a competitive query like "Arsenal news" is far
above this.

### 5b. Soft 404s — unknown URLs return 200 with the homepage canonical

I tested two junk URLs:

```
/team/not-a-real-team-xyz          → 200, canonical https://…/
/this-page-does-not-exist-xyz      → 200, canonical https://…/
```

Any URL that does not match a route gets a **200 with the homepage canonical and
`index, follow`**. That is an unbounded soft-404 surface: Google burns crawl budget
following infinite junk URLs, and every one of them is "Alternate page with proper
canonical tag". They should return a real **404**.

### 5c. The sitemap's `lastmod` says "today" on every deploy

`src/utils/sitemapGenerator.ts` line 6:

```ts
const LAST_MOD = new Date().toISOString().split('T')[0];
```

All 63 URLs get **the build date** as `lastmod`, and most carry `changefreq: hourly`.
Verified in the live sitemap: **1 distinct `lastmod` value (`2026-10-27`), 63 occurrences**.

Google's documentation is explicit that `lastmod` must only change when the page's
content meaningfully changes. Because every URL claims to have changed today, every
deploy, Google learns to **ignore your `lastmod` entirely** — which removes the one signal
that would make it recrawl the pages that genuinely do update. (`changefreq` has been
ignored by Google for years; it is noise, not harm.)

---

## 6. Bonus finding — you have no analytics data either

`index.html` lines 53–66:

```js
var isPreview = host.endsWith('.web.app') || host.endsWith('.vercel.app') || …
window.__gaDisabled = !sendPageView;   // true on livescoredashboard2.vercel.app
```

`src/utils/analytics.ts` line 19 returns early when `window.__gaDisabled` is set.

**Your only production host is a `.vercel.app` domain that your own code classifies as a
preview.** GA4 is therefore collecting **zero page views in production**. Two knock-on
effects: you have no traffic data to distinguish "not indexed" from "indexed but nobody
clicks", and no way to see which pages Google sends traffic to. Fix this before doing
anything else — you are flying blind.

---

## 7. What each GSC reason will mean for you

| GSC reason | What it means here |
|---|---|
| **Crawled – currently not indexed** | Most likely bucket for the 30 `/team/*` pages and the thin sport pages. Google fetched them and judged them not worth indexing. Cause §3 + §5a. |
| **Discovered – currently not indexed** | Google knows the URL (from the sitemap) but has not even spent crawl budget on it. Classic signal of §4 — no internal links. |
| **Alternate page with proper canonical tag** | Your soft-404s (§5b). Also any duplicate URLs Google found outside the sitemap. |
| **Duplicate, Google chose different canonical** | Would indicate a canonical bug — I found **none**; all 63 self-canonicalise correctly. |
| **Page with redirect** | Not expected — all 63 return 200 directly. |

---

## 8. Fixes, in order of impact per hour of work

**Do these three first — they address §3, §4 and §5b, which is most of the problem.**

1. **Put the real content in the prerendered HTML for `/team/*`.**
   At build time, fetch the ESPN headlines for each of the 30 hubs and render the top
   ~5 headlines (title + source + relative time + link) into the prerender block. This
   single change turns 30 near-duplicate stubs into 30 genuinely distinct pages, and
   takes the word overlap from 95% to near zero. The build already does exactly this
   for `/nba-scores` via the snapshot mechanism (`renderSeoExtras` in `vite.config.ts`)
   — reuse that pattern.
   *Expected effect: the largest single win. This is what converts "Crawled – currently
   not indexed" into indexed.*

2. **Add an "All clubs" index page and link it from the prerendered nav and footer.**
   A single `/teams` page listing all 30 hubs, linked from every page's prerender block,
   gives every club page at least one inbound link inside the crawlable HTML. Also add
   the club chips to the `/sports-news` prerender (they already exist in the hydrated app).
   *Expected effect: closes §4 for 30 URLs at once.*

3. **Return a real 404 for unmatched routes.**
   Add a catch-all that sets HTTP 404 and `noindex` instead of serving the homepage with
   a 200 and a homepage canonical. On Vercel this needs a genuine not-found route in the
   SPA plus a rewrite rule; a static `404.html` will not suffice for the SPA paths.
   *Expected effect: stops crawl-budget waste and clears the "Alternate page" bucket.*

**Then:**

4. **Make `lastmod` truthful.** Replace the build-date constant with a real per-page value:
   use the newest headline timestamp for news pages, the fixture date for match pages, and
   omit `lastmod` entirely for `/privacy`, `/terms`, `/cookies`, `/about` etc. Drop
   `changefreq` (Google ignores it). *Effect: restores a working recrawl signal.*

5. **Fix the GA4 preview-host check.** Narrow the `.vercel.app` match to the project's
   own preview URLs (e.g. `*.vercel.app` subdomains that aren't the canonical host), or
   key off an env var (`VITE_VERCEL_ENV === 'production'`). *Effect: you can actually
   measure the results of 1–4.*

6. **Move to a real domain.** A `.vercel.app` host is shared infrastructure with no
   branding, no authority, and a ceiling on rankings. Everything above is worth doing
   regardless, but a custom domain is what makes the index status stick.

**Do not bother with:** `changefreq` tuning, meta keywords, resubmitting the sitemap
repeatedly, or "request indexing" in bulk (capped at ~10/day and it does not override a
quality verdict).

---

## 9. Bottom line

Nothing is technically broken. All 63 URLs are 200, indexable, correctly canonicalised
and unique at the metadata level. They are being rejected because:

- 30 of them are **95% the same page** with a different club name (§3),
- those 30 have **zero internal links** pointing at them (§4),
- and 61 of 63 carry **under 200 words** of real text (§5a).

Fixing #1 (real headlines in the team-page prerender) plus #2 (a linked clubs index) is
what will move pages out of "not indexed". Everything else is cleanup.
