# Basketball Page Upgrade Roadmap — SEO-Safe

**Status:** proposed · **Created:** 2026-10-06 · **Baseline commit:** `8419bed` (`main`)
**Primary target:** `/nba-scores` (the basketball page earning Google impressions)
**Secondary target:** `/sport/basketball` (in-app sport page, not a ranking URL today)

---

## TL;DR

- The basketball page that search traffic lands on is **`/nba-scores`**: prerendered static HTML, in the sitemap at `changefreq=hourly`, `priority=0.8`, and linked from the header, footer, home tiles and league cards.
- This plan upgrades it in **6 phases**. Phases 0–2 are **invisible to crawlers** (no change to URL, `<head>`, JSON-LD, heading text or prerender markup). Phase 3+ is **additive-only** and every item needs an explicit approval line before it ships.
- **Nothing in this plan changes** the URL, `<title>`, meta description, H1, canonical, `robots`, JSON-LD types/IDs, sitemap entry or existing internal link targets.
- A new **guardrail test + build-output check** (Phase 0, shipped with this document) now fail CI if any of those contracts move.
- Every phase ships as **one commit**, with a **72-hour Search Console watch** and a one-command revert.

---

## 1. Scope — what "the basketball page" means

| Surface | URL | What it is | Search exposure | Upgrade policy |
|---|---|---|---|---|
| **NBA landing page** | `/nba-scores` | `SportsLandingPage` with the basketball filter (`src/app/pages/SportsLandingPage.tsx:44`) | Prerendered; sitemap `hourly / 0.8`; header + footer + home tiles link to it | **Primary target.** UI/data upgrades allowed; SEO surface frozen |
| Basketball sport page | `/sport/basketball` | `SportPage` (`src/app/pages/SportPage.tsx`) | Not prerendered, not in sitemap, no `PATH_META` entry → falls back to **home** meta/canonical | Additive UI only. Do **not** put it in the sitemap or give it a canonical without a separate decision |
| Basketball match centre | `/match/:id` | Live/final game detail | Dynamic, not prerendered | Safe to improve; basketball-specific panels welcome |
| Basketball news block | section on `/nba-scores` | `SportNewsSection sport="basketball"` → ESPN NBA feed (`src/app/services/espnNews.ts:48`) | Rendered client-side only | Data-source and layout upgrades allowed |

**Out of scope:** football/NFL/MLB/etc. landing pages, the home dashboard, predictions, premium. Basketball work must not touch their code paths or shared components in a way that changes their output.

---

## 2. Verified baseline (2026-10-06, commit `8419bed`)

| Check | Command | Result |
|---|---|---|
| Types | `npm run typecheck` | ✅ clean |
| Tests | `npx vitest run` | ✅ 141 files / 1052 tests |
| Build + budgets | `npm run build:check` | ✅ passes (largest chunk 444.74 kB) |
| Prerender | `dist/nba-scores/index.html` | ✅ 6.8 kB static document |

### What Google currently receives for `/nba-scores`

- **Title:** `NBA Scores, Fixtures & Results | ScoreHub`
- **Description:** `Follow NBA scores, game times, live updates and recent results with ScoreHub basketball coverage.`
- **Keywords:** `NBA scores, basketball scores, NBA results, NBA fixtures, live NBA scores`
- **Robots:** `index, follow` · **Canonical:** `https://livescoredashboard2.vercel.app/nba-scores`
- **OG/Twitter:** mirrored from title/description + `/og-image.png`
- **JSON-LD `@graph`:** `Organization`, `WebSite`, `CollectionPage`, `BreadcrumbList` — **no `FAQPage`** (this page has no `faqs` entry, unlike `/`, `/football-live-scores`, `/predictions`, `/about`)
- **Prerendered body (static, before JS):** `Basketball coverage` eyebrow → `<h1>NBA Scores</h1>` → intro paragraph → "Explore ScoreHub" with 3 links (`/matches`, `/results`, `/football-live-scores`) → freshness note
- **Sitemap:** `<loc>…/nba-scores</loc>`, `changefreq=hourly`, `priority=0.8`
- **Client-side after hydration:** the same head plus the full match browser (`SportMatchBrowser`), basketball news (`NBA News`) and the shared footer

### Known gaps worth fixing (all safe — see phases)

1. **No page-level test for `/nba-scores`.** `SportsLandingPage.test.tsx` exercises football/NHL/NFL/MLB/Tennis paths; the basketball page and `/sport/basketball` have no render test at all. → **Closed by this roadmap** (see §4; `/sport/basketball` render coverage is still a Phase 1 task).
2. **Demo scores can face a search visitor.** When the ESPN basketball board answers empty, `useSportPageMatches` shows seeded NBA rows behind a "Demo data" badge. Honest off-season/"no games today" states are a trust upgrade.
3. **No basketball-specific view.** Basketball rows share the generic browser: no Q1–Q4/OT linescore, no conference view, no WNBA/NCAA split, and no standings snapshot (the `espnStandings` service covers soccer + NCAA hockey only; basketball conferences need a group picker the service does not have yet).
4. **Thin static fallback.** The prerendered body carries copy but no data snapshot, while `/premier-league-table` ships a table in the static shell.
5. **No engagement analytics.** Only `page_view` is tracked (`src/utils/analytics.ts`), so an upgrade cannot be measured per section (tabs, odds, match-centre clicks).

---

## 3. Frozen contract — do not move without a signed-off ticket

| # | Item | Current value | Lives in | Guarded by |
|---|---|---|---|---|
| 1 | Route path | `/nba-scores` | `src/app/routes.tsx` | `NbaScoresPage.guard.test.tsx` |
| 2 | `<title>` | `NBA Scores, Fixtures & Results \| ScoreHub` | `seoPages.ts` + `seoMeta.ts` | guard test |
| 3 | Meta description | `Live basketball scores, fixtures and results across the NBA, WNBA, NBA G League, NBA Summer League, NCAA men’s and women’s college basketball, the NBL, FIBA World Cup and Olympic basketball with ScoreHub.` (broadened from `Follow NBA scores, game times…` in the PR #33 basketball-hub release) | `seoPages.ts` + `seoMeta.ts` | guard test + `check:nba-seo` |
| 4 | H1 | `NBA Scores` | `seoPages.ts` (`heading`) | guard test |
| 5 | Eyebrow | `Basketball coverage` | `seoPages.ts` (`eyebrow`) | guard test |
| 6 | Canonical | `https://livescoredashboard2.vercel.app/nba-scores` | `seoPages.ts` path + `siteUrl.ts` | guard test |
| 7 | Robots | `index, follow` (no `indexable: false`) | `seoPages.ts` | guard test |
| 8 | JSON-LD types | `Organization`, `WebSite`, `CollectionPage`, `BreadcrumbList` — **plus `FAQPage`, added by the approved 3.1 release (2026-10-08)** | `vite.config.ts` + `seoMeta.ts` | build check + `check:nba-seo` |
| 9 | Sitemap entry | `hourly`, `priority 0.8`, present | `sitemapGenerator.ts` | guard test |
| 10 | Existing links on the page | `/matches`, `/results`, `/football-live-scores` | `seoPages.ts` (`links`) | guard test + build check |
| 11 | Vercel rewrite | `/nba-scores` → `/nba-scores/index.html` | `vercel.json` | guard test (+ `deployConfig.test.ts` for the catch-all) |
| 12 | `PATH_META['/nba-scores'] = 'nbaScores'` | unchanged | `AppLayout.tsx` | guard test |
| 13 | GA4 host gating | analytics off on previews/localhost | `index.html` | **no test today** — Phase 1 adds one (Class A) |

### Change classes (apply to every phase)

| Class | Meaning | Examples | Approval |
|---|---|---|---|
| **A — invisible** | Cannot be seen by a crawler: logic, loading states, client-only UI below the fold, a11y on existing controls, analytics, performance | tab keyboard support, empty states, deferred sections, GA4 events | None — normal review |
| **B — additive SEO** | Adds crawler-visible content without altering anything in §3 | new FAQ block (adds `FAQPage` JSON-LD), extra internal links, richer prerender snapshot | **Requires explicit approval per item**, one item per release |
| **C — forbidden here** | Any edit to §3, URL renames, heading renames, canonical/robots changes, removing internal links, switching the route away from `SportsLandingPage`, changing sitemap `changefreq`/`priority`, mass copy rewrites of title/intro | — | Do not ship in this project |

---

## 4. Guardrails (shipped with this roadmap)

First shipped 2026-10-06; extended with Phase 1. Current state: full suite **146 files / 1100 tests**, `check:nba-seo` green.

1. **`src/app/pages/NbaScoresPage.guard.test.tsx`** (11 tests) — renders `/nba-scores` offline and fails if the H1, eyebrow, news heading, basketball-only filtering, demo labelling or the SEO contract (title/description/canonical/robots/sitemap/links/route/Vercel rewrite) drift. Runs inside `npm test`, so CI blocks the PR. Proven red by temporarily renaming the `nbaScores` title.
2. **`scripts/check-nba-seo.mjs`** — inspects the built `dist/nba-scores/index.html` after `vite build`: title, description, canonical, robots, H1, the three static links and the JSON-LD `@graph` types. Wired into CI after the build step (`npm run check:nba-seo`).
3. **Phase 1 additions** — `SportsLandingPage.isolation.test.tsx` (a crashed section cannot blank the H1 or take the other section down), `SportPage.basketball.test.tsx`, `SectionJumpBar.test.tsx`, `analyticsGating.test.ts`, plus new `SportMatchBrowser` cases (tablist keyboard, skeleton, `no-events`, freshness) and `useSportPageMatches` cases (honest empty, outage, listing failure).
4. **Pre-deploy checklist** (paste into the PR):
   - [ ] `npm run typecheck && npm test && npm run build:check && npm run check:nba-seo`
   - [ ] `dist/nba-scores/index.html` diff reviewed (it should be empty for Class A work)
   - [ ] No change to the §3 table (or the Class B approval is linked in the PR)
5. **Post-deploy verification** (within 1 hour):
   - [ ] `curl -s https://livescoredashboard2.vercel.app/nba-scores | head -60` shows the same `<title>`, canonical and H1
   - [ ] Search Console → URL Inspection → `/nba-scores` → "Test live URL" renders and reports no new errors
   - [ ] Rich Results Test on the live URL shows the same item types as before
6. **Watch window:** 72 h after each deploy — check GSC Performance (clicks, impressions, CTR, average position) for the basketball query set and the page filter.

---

## 5. Upgrade plan

### Phase 1 — shipped (2026-10-07, Class A, crawler-invisible)

Everything below is code-complete on this branch. The one thing that needs the
owner is Phase 0.1/0.2 (GSC + Lighthouse baseline export) — the guardrails that
make those numbers interpretable are already in place.

| # | Item | Status | Notes |
|---|---|---|---|
| 1.1 | Honest empty state | ✅ | New `no-events` source in `useSportPageMatches` (`honestEmpty: true`): a *healthy* feed with no basketball rows renders “No Basketball games right now” instead of seeded scores. A feed that failed outright still shows the labelled demo slate — the badge copy is unchanged. Other pages are untouched (they do not pass the option, and their tests pin `fallback-demo`). |
| 1.2 | Loading skeletons | ✅ | `MatchListSkeleton` reserves the row height inside the list container; the “Checking the match feed…” status line stays for continuity. |
| 1.3 | Tabs → ARIA tablist | ✅ | `role="tablist"` + `role="tab"` with `aria-selected`, `aria-controls`, roving `tabindex`, Arrow/Home/End keys, and a labelled `tabpanel`. Labels and order unchanged. |
| 1.4 | Mobile jump bar | ✅ (adapted) | A phone-only chip row (`SectionJumpBar`) above the list jumping to Matches / News / More. **Deviation:** not a fixed bottom bar — the dashboard's `MobileJumpBar` is fixed-position and would collide with `BackToTop` and the safe-area inset on the landing page; the in-page chips give the same one-tap reach without covering content. |
| 1.5 | Feed freshness strip | ✅ (adapted) | “Updated just now · 2 live · 6 upcoming” beside the source badge, refreshed every 30s. **Deviation:** not sticky — the header is `sticky top-0 z-50`, so a page-level sticky strip would slide underneath it. |
| 1.6 | Error isolation | ✅ (wider than planned) | Compact `ErrorBoundary` around the match browser and the news rail on **every** landing page: one failing feed can no longer blank the H1 or take the other section down. Invisible unless something throws. |
| 1.7 | `/sport/basketball` render coverage | ✅ | New `SportPage.basketball.test.tsx`: single basketball H1, basketball-only filtering, demo labelling, unknown-sport 404. |
| 1.8 | Analytics host-gating coverage | ✅ | New `analyticsGating.test.ts`: pins the GA id, the local/preview host gate and `send_page_event` gating in `index.html`, plus the no-op behaviour of `trackPageView`. |
| 1.9 | Feed freshness on the news rail | ✅ (Phase 2) | Shipped with Phase 2: `useSportNews` now reports `updatedAt` (the moment the live feed last answered) and the rail prints “Updated 2 min ago” beside the source badge. Seeds are never dated — a demo list must not read as breaking news. |

**Verification (all run on this branch):**

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ clean |
| `npm test` | ✅ 146 files / 1100 tests (pre-Phase-1: 142 / 1063) |
| `npm run build:check` | ✅ budgets pass |
| `npm run check:nba-seo` | ✅ contract intact |
| `node scripts/check-bundle-budget.mjs` | ✅ 118.5 kB gzip largest chunk (limit 260 kB) |
| `node scripts/check-design-tokens.mjs` | ✅ no brand hexes, all classes resolve |
| **Prerender diff vs `556965c`** | ✅ **0 pages with real content changes.** All 41 HTML diffs are asset-hash filenames only (`index-*.js`, `index-*.css`). `sitemap.xml`, `robots.txt`, `ai-catalog.json`, `llms.txt`, `og-image.png` byte-identical |
| Landing-page chunk | 7.52 kB → 9.24 kB raw (budget is per-chunk 500 kB / LiveScores 160 kB) |

**Reliability fix that came with it (Class A):** a failing *stream listing* call no
longer discards ESPN's rows — the listing is a supplement, so it is caught
separately. (`useSportPageMatches`)

---

### Phase 0 — Instrument & freeze (0.5–1 day, Class A)

**Goal:** make every later change measurable and reversible before touching UI.

| # | Task | Files |
|---|---|---|
| 0.1 | Export a GSC baseline (16 months) for `sc-domain` + page=`/nba-scores` + queries containing "nba"/"basketball". Store in `docs/metrics/` or a private sheet | GSC |
| 0.2 | Snapshot the live page: HTML, head, JSON-LD, Lighthouse mobile (LCP/INP/CLS), bundle sizes | `docs/` |
| 0.3 | Add GA4 events: `basketball_tab_change`, `nba_match_open`, `nba_odds_view`, `nba_news_click` (analytics no-ops on preview hosts) | `src/utils/analytics.ts` |
| 0.4 | Confirm guardrail tests are green and run in CI | new test + script, `package.json`, `.github/workflows/ci.yml` |
| 0.5 | Agree the **approval gate** for Class B items (who signs, where it is recorded) | this doc |

**Acceptance:** baseline recorded; guardrails fail red on a deliberate title change and green on `main`.
**Rollback:** revert the single commit; nothing user-visible.

---

### Phase 1 — Basketball UX polish (2–3 days, Class A, crawler-invisible)

**Goal:** better experience for the visitors Google sends, with zero crawler-visible change.

| # | Task | Notes / files | Acceptance |
|---|---|---|---|
| 1.1 | **Honest empty state**: when ESPN returns no basketball games, show "No NBA games right now — next games below" instead of seeded fake scores. Keep the demo badge for genuine outages | `useSportPageMatches.ts`, `SportMatchBrowser.tsx` | Empty/off-season never shows fabricated scores; existing demo-fallback tests still pass |
| 1.2 | **Loading skeletons with reserved heights** for the match list and news rail | `SportMatchBrowser.tsx`, `SportNewsSection.tsx` | CLS in Lighthouse ≤ baseline; no layout jump when the feed lands |
| 1.3 | **Tabs → proper tablist**: `role="tablist"`, `aria-controls`, arrow-key navigation; keep the same labels and order | `SportMatchBrowser.tsx` | Keyboard-only navigation works; labels unchanged |
| 1.4 | **Mobile jump bar** for All / Live / Upcoming / News inside the basketball page | reuse `MobileJumpBar.tsx` pattern | Works at 360 px; no horizontal scroll |
| 1.5 | **Sticky context strip** ("Updated 32s ago · 6 games today") that respects `prefers-reduced-motion` | new small component | No CLS; a11y announces politely |
| 1.6 | **Error isolation**: wrap the basketball browser and news rail in the existing `ErrorBoundary` so one feed failure cannot blank the H1 | `ErrorBoundary.tsx` | Simulated throw still leaves the header + H1 rendered |
| 1.7 | **Render test for `/sport/basketball`** mirroring the `/nba-scores` guard (single H1, basketball-only filtering, demo labelling) | new `SportPage.basketball.test.tsx` | Fails red on a deliberate heading change |
| 1.8 | **Analytics gating test**: assert `index.html` keeps preview/localhost hosts out of GA4 | new `src/utils/analyticsGating.test.ts` | Fails red if the host gate is removed |

**Explicitly unchanged:** URL, head tags, H1/eyebrow/intro strings, the three static links, prerender output (the diff on `dist/nba-scores/index.html` must be empty).
**Rollback:** single revert; no SEO exposure because the static document is byte-identical.

---

### Phase 2 — shipped (2026-10-08, Class A, crawler-invisible)

**Goal:** make the page the best free NBA scoreboard for its visitors — all below the crawler-visible fold.

| # | Task | Status | Notes / files |
|---|---|---|---|
| 2.1 | **Q1–Q4/OT linescore** on live and final basketball rows | ✅ | `LiveMatch.homePeriods`/`awayPeriods` (`sportsData.ts`) are filled from ESPN's `linescores` by `readLinescores()` in `espnMatches.ts` and rendered under both teams by `TeamsCell` (labelled `Q1`–`Q4`, then `OT`/`OT2`). The parse stops at the first missing period value — ESPN emits `null` placeholders for unplayed quarters, and shifting the later scores left would print wrong quarters. Attached only when the board is basketball, so baseball innings and hockey periods never leak in. |
| 2.2 | **League chips inside basketball**: NBA / WNBA / College | ✅ | New `leagueChips` API on the shared browser + a chip row on `/nba-scores` (`BASKETBALL_CHIPS` in `SportsLandingPage.tsx`). Chips are generated only for competitions the feed actually carries, show per-chip counts, scope the status tabs, and add no URLs. One competition in the feed ⇒ no chip row. |
| 2.3 | **Conference grouping** for the NBA (East/West) | ✅ **shipped 2026-10-09 (client-only, Class A)** — NBA standings split into East and West with a group picker. The match board keeps competition grouping. See the 2.3 evidence below. |
| 2.4 | **Records & form**: `homeRecord`/`awayRecord` and last-5 | ✅ | Records were already on the row; the last-five run (`homeForm`/`awayForm`) now rides on basketball rows from the competitor's `form` field, rendered as accessible W/L pills (“Last five: W W L W W” for screen readers). The parse accepts only a 3–10 letter W/L run, so a malformed field renders nothing, and non-basketball boards never attach it. |
| 2.5 | **Widen basketball news**: WNBA/college feeds | ✅ | `ESPN_NEWS_LEAGUES_BY_SPORT.basketball` now polls `basketball/nba`, `basketball/wnba` and `basketball/mens-college-basketball`; the news-page chooser chip reads “Basketball”. Because `/nba-scores` is headed “NBA News”, that rail passes `strictLeague` and keeps only NBA stories rather than mislabelling a WNBA headline under an NBA heading. |
| 2.6 | **Odds improvements** for scheduled games (spread/total) | ✅ | `ResolvedOdds` carries the feed's `spread`/`total` markets through `useMatchOdds`; basketball rows render them under the price boxes (spread first, then `O/U`) and hide the draw box — an NBA game cannot end level, so a two-way price is the only honest one. No odds ⇒ the existing “Odds soon” label, unchanged. |

**Deviation to note:** `OddsPanel`'s number formatters moved to `services/oddsFormat.ts` so the panel and the match rows label a spread/total identically; pure extraction, no rendering change.

**Risk:** the shared browser is used by 10 landing pages. Every change must be behind a basketball flag or a data-optional branch, and the other pages' snapshots must stay green.
**Rollback:** revert; the page falls back to the current generic browser.

**Verification (all run on this branch):**

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ clean |
| `npx vitest run` | ✅ 147 files / 1129 tests (Phase 1: 146 / 1100) |
| `npm run build:check` | ✅ budgets pass |
| `npm run check:nba-seo` | ✅ contract intact |
| `node scripts/check-bundle-budget.mjs` | ✅ 118.7 kB gzip largest chunk (limit 260 kB), 498.2 kB gzip total |
| `node scripts/check-design-tokens.mjs` | ✅ 42 tokens, all classes resolve, no brand hexes |
| **Prerender diff vs `e4e37dc`** | ✅ **0 pages with real content changes.** 41 HTML files, identical after normalizing asset-hash filenames; `nba-scores/index.html` body byte-identical. `sitemap.xml`, `robots.txt`, `ai-catalog.json`, `llms.txt`, `og-image.png` byte-identical |

---

### Phase 3 — Additive content & internal linking (Class B — one item per release)

Each item below changes crawler-visible output **additively**. Ship one deployment at a time, watch 72 h, then ship the next.

**Release 1 — 3.1 FAQ block — shipped 2026-10-08.** **Release 2 — 3.2 internal links — shipped 2026-10-08.** **Release 3 — 3.3 build-time snapshot + 3.5 summary line — shipped 2026-10-08 as one commit.** 3.5's line is rendered by the 3.3 module, so the two could not be split without shipping dead code; the 3.5 section below lists its own evidence. Phase 3 is complete except **3.4**, which 2.3 has now unblocked; it awaits per-item approval (Class B). The owner compressed the cadence by asking for Phase 3 to continue; the revert is one commit for 3.3+3.5 and one for 3.2.

| # | Item | What it adds | Why it is safe | Sign-off |
|---|---|---|---|---|
| 3.1 | **FAQ block on `/nba-scores`** | 4–6 Q&As; adds `FAQPage` to the JSON-LD graph | Title/H1/canonical unchanged; matches the pattern already used on `/` and `/football-live-scores` | ✅ **shipped 2026-10-08** |
| 3.2 | **Extra internal links** (basketball only): `/sport/basketball`, `/streams`, `/predictions`, `/sports-news` | more crawl paths and user exits from a page that is currently a link dead-end for basketball | links are appended, none removed; header/footer untouched | ✅ **shipped 2026-10-08** |
| 3.3 | **Static snapshot in the prerender** (e.g. last night's NBA finals + today's schedule line) | gives crawlers and slow devices content before JS | additive section below the existing fallback; title/H1/links preserved | ✅ **shipped 2026-10-08** |
| 3.4 | **NBA standings snapshot** (if 2.3's group picker lands) | offline table like `/premier-league-table` | additive and clearly labelled as a snapshot | ☐ **unblocked** by 2.3 — awaiting per-item approval (Class B) |
| 3.5 | **"Tonight's games" summary line** in the prerender | freshness signal Google can read | single paragraph, no schema change | ✅ **shipped 2026-10-08** |

**Rule:** each release must keep `dist/nba-scores/index.html` for §3 items 1–7 byte-identical outside the added block. Any diff elsewhere → revert.

#### 3.1 — what shipped, and the evidence

| Surface | Result |
|---|---|
| Five Q&As (tip-off times, last night's scores, update cadence, quarter linescores, WNBA/college coverage) | Rendered twice — in the prerendered `<section aria-labelledby="seo-faq-heading">` **and** in the client-rendered `Frequently asked questions` section (same source: `seoPages.ts`). The client section is a real jump-bar target (`#landing-faq`). |
| JSON-LD | `FAQPage` appended with `@id` `…/nba-scores#faq` and the five questions. The four pre-existing nodes (`Organization`, `WebSite`, `CollectionPage`, `BreadcrumbList`) are byte-identical in content. |
| Guard | `scripts/check-nba-seo.mjs` now asserts the FAQ section, every question string, the `FAQPage` node/questions, and that sibling sport pages did **not** gain a `FAQPage` node. Verified to fail (8 targeted errors) with the block removed. `NbaScoresPage.guard.test.tsx` pins the five questions and the on-page section. |

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ clean |
| `npx vitest run` | ✅ 147 files / 1134 tests (Phase 2: 147 / 1129) |
| `npm run build:check` | ✅ budgets pass |
| `npm run check:nba-seo` | ✅ contract intact, including the new FAQ assertions |
| `node scripts/check-bundle-budget.mjs` | ✅ 119.2 kB gzip largest chunk (limit 260 kB), 498.7 kB total |
| `node scripts/check-design-tokens.mjs` | ✅ 42 tokens, no brand hexes |
| **Prerender diff vs `ff7b41a`** | ✅ **40 of 41 HTML pages normalize to identical**; `nba-scores/index.html` differs on **7 lines only** (the JSON-LD script line + the 6 added FAQ lines). `sitemap.xml`, `robots.txt`, `ai-catalog.json`, `llms.txt`, `og-image.png` byte-identical. §3 items 1–7 untouched. |

#### 2.3 — what shipped, and the evidence

**Scope.** The NBA was added to the standings tabs. Its table is split by conference, and a picker switches between the East and the West. This is a client-side change, so it is Class A and needs no approval. The single-table leagues, including soccer, use the same code path as before.

**How it works.**
- `parseConferenceTables` returns one table per conference child. It returns `null` unless at least two conferences have rows, so a single table is never mistaken for a conference board.
- `fetchConferenceTables` reads `/apis/v2/sports/basketball/nba/standings` and caches it for 15 minutes, as the single-table fetch does.
- `Standings.tsx` shows a group picker (`role="group"`, `aria-pressed`) only on conference leagues. The default tab is still the Premier League.

**Caveat, stated plainly.** The sandbox cannot reach ESPN, so the NBA response shape is not verified against live data. The parser follows the shape the repo already relies on for NHL (one child per conference). If the live shape differs, the NBA tab shows the honest "Table unavailable" note. It never shows wrong data. A live check should follow the first deploy.

| Check | Result |
|---|---|
| Build vs `340ec42` | ✅ **43 of 43 pages byte-identical** (expected: the change is client-side) |
| `espnStandings.test.ts` | ✅ parse: one table per conference in ESPN order; single table → `null`; a conference with no rows is dropped. Fetch: NBA endpoint, 15-minute cache, `null` on HTTP failure |
| `Standings.test.tsx` | ✅ NBA tab → East by default, switch to West, aria-pressed; no picker on single-table leagues |
| Removal test | ✅ forcing the parser to `null` fails 2 of the new service tests; file restored byte-for-byte |
| Typecheck · full vitest · `build:check` · `check:nba-seo` · bundle budget · design tokens | ✅ typecheck; 150 files / 1174 tests; all others green |

#### 3.3 — what shipped, and the evidence

`src/utils/nbaSnapshot.ts` fetches the NBA scoreboard at build time (today's board + yesterday's, 4 s budget) and renders an **NBA snapshot** section into the prerendered fallback: up to five recent finals and today's schedule line. It is deliberately *optional and honest*:

- **Never invented** — no feed, slow feed, empty board or malformed entry all resolve to `null` and the section is simply absent. Demo seeds are never substituted.
- **Never presented as live** — the section is stamped with the instant it was taken and says the live board replaces it on load. `check:nba-seo` fails if either statement is missing (verified: 3 failures when the stamp and pointer were stripped).
- **Never load-bearing** — the fetch is time-bounded, wrapped in try/catch, and a failure only logs a warning.
- **Scoped** — `/nba-scores` only; the checker also asserts no sibling sport page carries the section.

| Check | Result |
|---|---|
| Offline build (no reachable feed — CI's own case) | ✅ **all 41 pages byte-identical to the 3.2 build** after asset-hash normalization. The first cut added a whitespace-only line to every page; the diff rule caught it and the blocks now own their own newline/indent. |
| Build against `scripts/nba-snapshot-fixture.mjs` | ✅ **1 of 41 pages changed**: `nba-scores/index.html`, +8 lines — the section only (the 3.5 line adds one more; combined +9) |
| `npx vitest run src/utils/nbaSnapshot.test.ts` | ✅ 8 tests — ET day boundary, event ordering, cap, incomplete entries dropped, `null` on feed failure, escaping |
| `npm run check:nba-seo` | ✅ snapshot absence tolerated, presence must be labelled, sibling pages must not carry it |

#### 3.5 — what shipped, and the evidence

One paragraph directly under the intro, so it is the first thing a crawler reads after the H1: *“Tonight: 6 NBA games on the board, first tip-off 7:30 PM ET.”* It comes from the same build-time snapshot as 3.3 and is written from the schedule count only — a board with nothing left today says “No NBA games are scheduled today” instead of an empty promise. No schema change: JSON-LD is untouched.

| Check | Result |
|---|---|
| **Offline build vs the 3.3 build** | ✅ **all 41 pages byte-identical** (no feed ⇒ no line, exactly like 3.3) |
| **With-feed build vs the 3.3 build** | ✅ **1 of 41 pages changed, +1 line** — the paragraph itself |
| `npx vitest run src/utils/nbaSnapshot.test.ts` | ✅ 10 tests (the two added here cover the singular/plural wording and the no-games case) |
| `npm run check:nba-seo` | ✅ a present snapshot must carry the line and state the schedule plainly |

**Why a fixture server exists:** CI and this sandbox cannot reach ESPN's API, so the rendered path would otherwise be untestable. `node scripts/nba-snapshot-fixture.mjs` + `NBA_SNAPSHOT_ENDPOINT=… npm run build` exercises the real build path offline.

**Watch window (3.1):** 72 h from deploy — GSC clicks/impressions/position for the NBA query set, plus LCP/CLS. Green → continue; amber → hold; red → `git revert`.

#### 3.2 — what shipped, and the evidence

Four links appended to the page's Explore list — `/sport/basketball`, `/streams`, `/predictions`, `/sports-news` — each with its own label and description. They render in both the prerendered list and the client "More from ScoreHub" cards. The three frozen links (`/matches`, `/results`, `/football-live-scores`) keep their original order and copy; header and footer are untouched. `/sport/basketball` is a link only — no canonical, sitemap or metadata change, per the Phase 4 warning.

| Check | Result |
|---|---|
| `npx vitest run` (guard file) | ✅ `NbaScoresPage.guard.test.tsx` 19 tests — pins all seven hrefs in order, asserts the frozen three still render as anchors and the four new ones do too |
| `npm run check:nba-seo` | ✅ required-list now asserts the seven hrefs on the built file |
| **Prerender diff vs `e629992`** | ✅ **1 of 41 pages changed**: `nba-scores/index.html`, **+12 lines, all inside the Explore list** (4 `<li>` blocks). Nothing added, removed or reordered anywhere else |

---

### Phase 4 — New basketball URL surface (separate releases, 1 URL/week)

New pages only — **never** repurpose `/nba-scores`.

| # | Proposed URL | Rationale | Requirements before launch |
|---|---|---|---|
| 4.1 | `/wnba-scores` | WNBA board is already fetched but has no landing page | `seoPages` entry with unique title/description/H1, prerender, sitemap `hourly/0.7`, header/footer link, guard test — ✅ **shipped in the launch deploy as `noindex` + out of the sitemap; indexing and sitemap follow in the next deploy** (see evidence below). Header link not added — footer only. |
| 4.2 | `/college-basketball-scores` | Same for the NCAA board | as above — ✅ **shipped in the launch deploy as `noindex` + out of the sitemap; indexing and sitemap follow in the next deploy** (see evidence below). Header link not added — footer only. |
| 4.3 | `/nba-standings` (or `/nba-table`) | "NBA standings" search intent; needs the conference group picker | 2.3 is done, so this is unblocked — awaiting per-item approval (new URL); must not compete with `/nba-scores` (cross-link both ways) |
| 4.4 | `/team/<nba-club>` news hubs | reuses the existing `teamHubs` + `/team/:slug` route | extend `teamHubs.ts` with NBA clubs (ESPN team ids), add sitemap entries, one club per release — ✅ **Lakers hub (`/team/los-angeles-lakers`) shipped in the launch deploy as `noindex` + out of the sitemap** (see evidence below) |

#### 4.4 — what shipped, and the evidence

`/team/los-angeles-lakers` is the first NBA club news hub, under the existing `/team/:slug` route. The Lakers live in their own list, `NBA_CLUB_HUBS`, in `teamHubs.ts`. That keeps the Premier League club strips, chips and cards exactly as they were. The route lookup and the SEO generator read both lists through `ALL_CLUB_HUBS`.

**Identifiers.** ESPN team id `13`, abbreviation `LAL`, and the crest `https://a.espncdn.com/i/teamlogos/nba/500/lal.png`. Public ESPN references confirm all three. The sandbox cannot reach ESPN, so the live news feed is not verified from here.

**Launch deploy state.** `indexable: false`, so the prerendered page carries `noindex, nofollow` and is left out of the sitemap. The sitemap priority (`daily/0.6`) is already declared. The next deploy removes the flag, and the guard test that pins it changes in the same commit.

**Known limitation.** On the Lakers page, the "Follow a different club?" strip shows the Premier League clubs. It is the existing `otherTeamHubs` logic, which I did not change, because a test pins its behaviour. A per-league filter is the follow-up.

| Check | Result |
|---|---|
| Build vs `9e41a95` | ✅ **44 pages: `team/los-angeles-lakers/index.html` added, 0 of the 43 existing pages changed** |
| Prerendered file | ✅ H1 "Los Angeles Lakers News", `robots` = `noindex, nofollow`, not in `sitemap.xml` |
| `nbaClubHubs.guard.test.ts` | ✅ 7 tests: pinned id/abbr/crest, noindex, route lookup case-insensitive, not added to the Premier League strips (length pinned at 6), unique SEO copy, out of the sitemap, Premier League pages unchanged |
| Removal test | ✅ deleting the Lakers entry fails 5 of the guard tests; the file was restored byte-for-byte |
| Typecheck · full vitest · `build:check` · `check:nba-seo` · bundle budget · design tokens | ✅ typecheck; 151 files / 1181 tests; all others green |

#### 4.2 — what shipped, and the evidence

`/college-basketball-scores` is the men's NCAA board (the feed's "College Basketball" league), on the same lazy landing route as the other sport pages. It shows college basketball matches only, filtered by the league name, with its own honest empty state and news section. Copy is distinct from NBA and WNBA: title "College Basketball Scores, Fixtures & Results | ScoreHub", H1 "College Basketball Scores". It links to `/nba-scores`, `/wnba-scores`, `/sport/basketball` and `/results`.

**Launch deploy state:** `indexable: false`, so the prerendered page carries `noindex, nofollow` and is left out of the sitemap. The sitemap priority (`hourly/0.7`) is already declared. The next deploy sets `indexable` to `true`, and the guard test that pins it changes in the same commit.

| Check | Result |
|---|---|
| Build vs `959257c` | ✅ **43 pages: `college-basketball-scores/index.html` added, 0 of the 42 existing pages changed** (after asset-hash normalisation) |
| Prerendered file | ✅ one H1 "College Basketball Scores", `robots` = `noindex, nofollow`, not in `sitemap.xml` |
| `CollegeBasketballScoresPage.guard.test.tsx` | ✅ 11 tests: unique copy vs NBA and WNBA, noindex/out-of-sitemap pin, links, Vercel rewrite, lazy route + AppLayout key, head matches prerender, footer link, college-only board, one H1, honest empty state |
| Removal test | ✅ deleting the `/college-basketball-scores` entry fails 8 of 11 guard tests; the file was restored byte-for-byte |
| Typecheck · full vitest · `build:check` · `check:nba-seo` · bundle budget · design tokens | ✅ typecheck; 150 files / 1167 tests; all others green |

**Test fix that came with it (not product code).** `routes.test.tsx › renders the dashboard at /` waits 10 s for the "Top headlines" rail. It fails intermittently when run alongside other test files. The untouched `959257c` fails the same way when paired with the WNBA guard, so it predates 4.2. The wait is now 30 s, with a comment. The assertion is unchanged.

**Not done:** header nav link (footer only). The empty-board copy reads "No Basketball games right now" on these pages, because it is sport-level in the shared browser.

#### 4.1 — what shipped, and the evidence

`/wnba-scores` is a new landing page on the same lazy landing route as the other sport pages. It shows WNBA matches only (the board and news are filtered to WNBA) and the same honest empty state as `/nba-scores`. Copy is distinct from NBA: title "WNBA Scores, Fixtures & Results | ScoreHub", H1 "WNBA Scores", and its own intro and keywords. It links to `/nba-scores`, `/sport/basketball` and `/results`.

**Launch deploy state:** `indexable: false`, so the prerendered page carries `noindex, nofollow` and is left out of the sitemap. This is the roadmap's verify-then-sitemap step. The `/wnba-scores` sitemap priority (`hourly/0.7`) is already declared, so the next deploy only needs `indexable` set to `true`. The guard test pins `indexable: false` and will fail when the flip happens. That failure is the reminder to update the test in the same change.

| Check | Result |
|---|---|
| Build vs `4b1bb80` | ✅ **42 pages: `wnba-scores/index.html` added, 0 of the 41 existing pages changed** (after asset-hash normalisation). `/nba-scores` is untouched. |
| Prerendered file | ✅ one H1 "WNBA Scores", `robots` = `noindex, nofollow`, not in `sitemap.xml` |
| `WnbaScoresPage.guard.test.tsx` | ✅ 11 tests: unique copy vs NBA, noindex/out-of-sitemap pin, links, Vercel rewrite, lazy route + AppLayout key, head matches prerender, footer link, WNBA-only board, one H1, honest empty state |
| Removal test | ✅ deleting the `/wnba-scores` entry fails 8 of 11 guard tests; the file was restored byte-for-byte |
| Typecheck · full vitest · `build:check` · `check:nba-seo` · bundle budget · design tokens | ✅ 149 files / 1156 tests; all green |

**Not done:** header nav link (footer only). The empty state reads "No Basketball games right now" on this page. That copy is sport-level in the shared browser, so changing it is a shared-component change and is left for a separate item.

**Do not** add these to the sitemap in the same deploy that creates them — verify the prerendered file, then add the sitemap entry in the following deploy.
**Never** point `/sport/basketball` at a canonical or put it in the sitemap without treating it as a new URL release.

---

### Phase 5 — Performance & monetization (2–3 days, Class A)

| # | Task | Files | Acceptance |
|---|---|---|---|
| 5.1 | Scope the basketball fetch to the boards the page needs (or cache the multi-sport result) so the page is not blocked by all 60+ league requests | `espnMatches.ts`, `useSportPageMatches.ts` | Feed resolves faster; homepage behaviour unchanged |
| 5.2 | Defer below-the-fold rails (news, standings) with `content-visibility` or lazy mount | `SportsLandingPage.tsx` | LCP non-regression; CLS ≤ baseline |
| 5.3 | Basketball-specific premium CTA near finished games (contextual, not a modal) | `PremiumUpgrade` link, basketball section | No CLS; no crawler-visible change |
| 5.4 | Bundle budget: add a basketball-page chunk ceiling to the existing script | `scripts/check-build-budget.mjs` | CI fails on regression |

---

## 6. Measurement plan

| KPI | Source | Baseline | Green | Amber → hold | Red → revert |
|---|---|---|---|---|---|
| Impressions `/nba-scores` | GSC | Phase 0 export | ≥ baseline (7-day) | −5 % | −10 % for 7 days |
| Clicks / CTR | GSC | Phase 0 export | ≥ baseline | CTR −10 % | CTR −20 % |
| Average position (NBA queries) | GSC | Phase 0 export | ±2 positions | −3 positions | −5 positions |
| Engagement (match open, tab change) | GA4 | new in Phase 0 | any positive trend | flat | n/a |
| LCP (mobile, field) | CrUX | Phase 0 | ≤ baseline | +0.3 s | +0.8 s |
| CLS | CrUX | Phase 0 | ≤ 0.1 | 0.1–0.2 | > 0.2 |
| JS budget | `build:check` | 444.74 kB largest chunk | no growth | +5 % | +10 % |

**Decision rule:** after every Phase 1–3 release, look at a 7-day window vs the previous 7 days. Amber → freeze further releases until the metric recovers. Red → `git revert` the release commit and re-run the guardrails.

---

## 7. Rollback playbook

1. `git revert <release-commit>` on `main` and push (the branch protection/CI re-runs the guardrails).
2. Vercel redeploys; static `dist/nba-scores/index.html` returns to the previous bytes.
3. Re-run the post-deploy verification (§4.5) and confirm the guard test passes.
4. If only a data source is at fault (ESPN board, odds), disable that feed branch rather than reverting UI work.
5. Record the incident + the metric that triggered it in the PR thread so the 72-hour watch resumes from the last known-good commit.

---

## 8. Sequencing & effort

| Phase | Scope | Effort | Crawler-visible? | Ships as |
|---|---|---|---|---|
| 0 | Baseline, analytics, guardrails | 0.5–1 day | No | 1 PR |
| 1 | UX polish, empty states, a11y — **code complete**, GSC/Lighthouse baseline still to export | 2–3 days | No | same PR as the roadmap |
| 2 | Linescores, chips, news, records — **code complete** (2.3 conference grouping deferred to Phase 4) | 3–5 days | No (client-rendered) | 2–3 PRs |
| 3 | FAQ, links, static snapshot, standings — **3.1 + 3.2 + 3.3 + 3.5 shipped 2026-10-08** (cadence compressed by owner); **3.4 unblocked** by 2.3 and awaiting approval | 2–3 days | **Yes, additive** | 1 item per PR, 72 h apart |
| 4 | WNBA / college / standings / team hubs — **4.1 `/wnba-scores` and 4.2 `/college-basketball-scores` shipped 2026-10-09 (noindex until the next deploy)**; 4.3 unblocked by 2.3 and awaiting approval, 4.4 Lakers hub shipped (noindex) with more clubs awaiting approval, one per release | 1 URL per week | **Yes, new URLs** | 1 PR each |
| 5 | Fetch scope, deferral, CTA, budgets | 2–3 days | No | 1–2 PRs |

**Definition of done for the whole upgrade:** every guardrail test green; `dist/nba-scores/index.html` diff for §3 items 1–7 empty; GSC clicks and impressions for the basketball query set at or above baseline over a 14-day window; LCP no worse than baseline.

---

## Appendix A — Current SEO snapshot (the contract in full)

```text
Title:       NBA Scores, Fixtures & Results | ScoreHub
Description: Follow NBA scores, game times, live updates and recent results with
             ScoreHub basketball coverage.
Keywords:    NBA scores, basketball scores, NBA results, NBA fixtures, live NBA scores
Canonical:   https://livescoredashboard2.vercel.app/nba-scores
Robots:      index, follow
H1:          NBA Scores
Eyebrow:     Basketball coverage
Intro:       Find NBA games, check live score status and review recent results
             alongside the broader ScoreHub basketball and sports match center.
Static links: /matches · /results · /football-live-scores
Sitemap:     /nba-scores  hourly  priority 0.8
JSON-LD:     Organization, WebSite, CollectionPage, BreadcrumbList
```

## Appendix B — File map

| Concern | File |
|---|---|
| Route | `src/app/routes.tsx` (`path: "nba-scores"`) |
| Page + filter | `src/app/pages/SportsLandingPage.tsx` (`LANDING_FILTERS.nbaScores`) |
| SEO copy | `src/utils/seoPages.ts` (`'/nba-scores'`) |
| Meta + client head | `src/utils/seoMeta.ts` (`nbaScores`), `src/app/components/sports/AppLayout.tsx` (`PATH_META`) |
| Sitemap | `src/utils/sitemapGenerator.ts` |
| Prerender | `vite.config.ts` (`seoPrerenderer`, `renderSeoFallback`) |
| Hosting rewrites | `vercel.json` |
| Match data | `src/app/hooks/useSportPageMatches.ts`, `src/app/services/espnMatches.ts` (`basketball/nba`, `basketball/wnba`, `basketball/mens-college-basketball`) |
| Browser UI | `src/app/components/sports/SportMatchBrowser.tsx` |
| News | `src/app/components/sports/SportNewsSection.tsx`, `src/app/services/espnNews.ts` |
| Standings | `src/app/services/espnStandings.ts`, `src/app/components/sports/Standings.tsx` |
| Analytics | `src/utils/analytics.ts`, `index.html` |
| Guardrails | `src/app/pages/NbaScoresPage.guard.test.tsx`, `scripts/check-nba-seo.mjs` |

## Appendix C — Commands

```bash
npm run typecheck          # types
npm test                   # 142+ files incl. the basketball guardrails
npm run build:check        # build + chunk/lazy-load budgets
npm run check:nba-seo      # assertions on dist/nba-scores/index.html
curl -s https://livescoredashboard2.vercel.app/nba-scores | head -60
```
