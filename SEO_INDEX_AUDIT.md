# Search Console "Not Indexed" audit — livescoredashboard2.vercel.app

**Date:** 2026-10-27
**Scope:** all 63 URLs in `https://livescoredashboard2.vercel.app/sitemap.xml`

---

## Status (updated after the fix)

**Causes #1 and #2 are fixed and shipped to the build.** Cause #3 (soft 404s),
#4 (`lastmod`) and #5 (GA4 gating) are untouched and still open.

| # | Cause | Status |
|---|---|---|
| 1 | 30 club pages are ~95% the same page, ~170 words each | **Fixed** — build-time club snapshot + sibling links; 330–360 words, real per-club results, fixtures and headlines |
| 2 | 30 club pages had **zero** inbound internal links | **Fixed** — `/teams` hub links all 30; each club links 5 peers. Measured: **0 → 3–10 inbound per club**, median 6 |
| 3 | Unknown URLs return 200 with the homepage canonical (soft 404s) | **Open** |
| 4 | `lastmod` is the build date on every URL | **Open** |
| 5 | GA4 collects nothing in production (`.vercel.app` treated as a preview) | **Open** |

Verified against the built output with a fixture feed standing in for ESPN:
`npm run check:team-seo` reports 30 indexable clubs, 30 with build-time
snapshots, thinnest page 330 words (182 without the feed).

The honest caveat: roughly half of each club page is still shared chrome — the
navigation cards, the FAQ and the "this is a snapshot, not a live score" stamps.
That is normal for a sports site, and the club-specific half is now real data
rather than a swapped club name. Whether that clears Google's threshold is not
something a local audit can promise; the next signals to watch are the GSC
"Crawled – currently not indexed" count and impressions for club queries.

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

### Shipped — items 1 and 2

**1. Real content in the prerendered HTML for `/team/*`. DONE.**
   `src/utils/teamSnapshot.ts` fetches each club's ESPN schedule and its league
   news feed at build time and renders the club's last five results, next three
   fixtures and five current headlines into the prerender — following the same
   never-invent / never-present-as-live / never-fail-the-build rules as the
   existing NBA snapshot. Verified end to end with
   `scripts/team-snapshot-fixture.mjs`, which serves ESPN-shaped payloads
   locally so the render path can be checked without network access.

**2. A linked club index. DONE.**
   New `/teams` page lists all 30 clubs grouped by league, and every page that
   uses the shared link block now links to it. Each club page also links to five
   peers, rotating so coverage is even rather than piling onto the first few
   names. Measured inbound links per club page: **0 before, 3–10 after**.

**3. Return a real 404 for unmatched routes. STILL OPEN** — see §5b.

---

### Remaining, in order of impact per hour of work

1. **Return a real 404 for unmatched routes.**
   Add a catch-all that sets HTTP 404 and `noindex` instead of serving the homepage with
   a 200 and a homepage canonical. On Vercel this needs a genuine not-found route in the
   SPA plus a rewrite rule; a static `404.html` will not suffice for the SPA paths.
   *Expected effect: stops crawl-budget waste and clears the "Alternate page" bucket.*

2. **Make `lastmod` truthful.** Replace the build-date constant with a real per-page value:
   use the newest headline timestamp for news pages, the fixture date for match pages, and
   omit `lastmod` entirely for `/privacy`, `/terms`, `/cookies`, `/about` etc. Drop
   `changefreq` (Google ignores it). *Effect: restores a working recrawl signal.*

3. **Fix the GA4 preview-host check.** Narrow the `.vercel.app` match to the project's
   own preview URLs (e.g. `*.vercel.app` subdomains that aren't the canonical host), or
   key off an env var (`VITE_VERCEL_ENV === 'production'`). *Effect: you can actually
   measure the results.*

4. **Move to a real domain.** A `.vercel.app` host is shared infrastructure with no
   branding, no authority, and a ceiling on rankings. Everything above is worth doing
   regardless, but a custom domain is what makes the index status stick.

**Do not bother with:** `changefreq` tuning, meta keywords, resubmitting the sitemap
repeatedly, or "request indexing" in bulk (capped at ~10/day and it does not override a
quality verdict).

---

## 9. Bottom line

Nothing is technically broken. All 63 URLs are 200, indexable, correctly canonicalised
and unique at the metadata level. They are being rejected because:

- 30 of them were **95% the same page** with a different club name (§3),
- those 30 had **zero internal links** pointing at them (§4),
- and 61 of 63 carried **under 200 words** of real text (§5a).

The first two are now fixed (§8): club pages carry their own results, fixtures and
headlines, and every one of them has between three and ten inbound internal links.
That is the change that should move them out of "not indexed". The remaining items —
soft 404s, `lastmod`, analytics — are cleanup, not the cause.
