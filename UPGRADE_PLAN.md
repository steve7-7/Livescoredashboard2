# ScoreHub (Live Score Dashboard) — Professional & Classic Upgrade Plan

> **Goal:** Evolve the current app into a polished, professional, "classic sports media" product — without demolishing what exists.
> **Method:** Audit everything first → fix hygiene → lay a design foundation → refactor architecture → harden data → refine monetization → polish.
> **Guiding rule:** every feature that works today (live scores, predictions, sure bets, leaderboard, premium, auth, results) survives every phase. We change *how it looks and is wired*, never *whether it exists*.

## Progress Log

| Phase | Status | Date | Notes |
|---|---|---|---|
| 0 — Repository Hygiene & Safety Net | ✅ Done | 2026-08-03 | Tagged `pre-upgrade-audit` (`8b929ed`); archived stale duplicate app + orphaned root files; deduped `server/`; preserved SPA fallback as `public/_redirects`; added CI (frontend + backend builds — see the correction in row 7: the workflow file was never actually committed; that is now fixed); wrote `CONTRIBUTING.md`, filled `guidelines/Guidelines.md`, rewrote `README.md` |
| 1 — Design Foundation | ✅ Done | 2026-08-03 | Token system (dark palette: `surface`, `accent`, `accent-success`, `premium`, …) in `theme.css`; Oswald + Inter via @fontsource; `section-title` utility; swept 345 hardcoded hex classes → tokens; fixed orange/cyan junk (TabNavigation, HeroSection, LiveScores, LiveScoreCard, Footer); removed glow shadows & inline text-shadows; `dark:` dead-variant cleanup in 5 components (101 class strings) — fixes invisible-text bugs (black-on-dark, accent-on-accent); shared primitives (`SectionHeading`, `Stat`, `Crest`, `ScoreText`, `PageShell`); 11 info pages → `PageShell`; archived 13 dead components; `index.html` branding + `class="dark"` |
| 2 — Real Routing & Page Structure | ✅ Done | 2026-08-03 | Router mounted (`RouterProvider` in `App.tsx`); every tab is a real URL (`/`, `/predictions`, `/results`, `/sure-bets`, `/leaderboard`, `/premium`, `/settings`, `/subscription`, `/webhook`, `/match/:id`); `AppLayout` reduced to a shell (Header/Breadcrumb/TabNav/Outlet/Footer/modal/popup); dashboard extracted to `pages/Dashboard.tsx`; info pages as routes under the shell; 404 page; scroll-to-top + per-route SEO meta; sport filter & search moved to URL params (`?sport=&q=`) via `useSportFilter`; `TabNavigation` → `NavLink` tabs; Footer/Breadcrumb/Header use `Link`/`useNavigate` (SPA, no reload); components (`PredictionsList`, `PremiumUpgrade`, `SubscriptionManagement`, `SlideResults`, `SureBets`, `Contact`, `Partners`) navigate via `useNavigate` instead of `setActiveTab` props |
| 3 — Data & API Hardening | ✅ Done | 2026-08-03 | **Killed public CORS proxies** — `corsFetch` (apiClient.ts) archived; all client calls go through Supabase edge functions. **Edge function** (`rapidapi`): added `allsports` provider (live matches) + in-memory TTL cache (live 30s, other 5min+) with `X-Cache` headers. **Typed normalizers** (`services/normalizers.ts`): `normalizeMatch`, `normalizeNewsArticle`, `normalizeTransfer` + helpers; ported from the `any`-shims in ScoreSimulator/useNewsHook/useTransfersHook; deterministic IDs/colors; **12 Vitest unit tests**. **Secrets**: `.env` untracked + gitignored; `VITE_RAPIDAPI_KEY` no longer used by client; removed hardcoded Paystack live-key fallback + leaked RapidAPI key from SlideResults curl example + sanitized PAYSTACK doc; data-source debug badges now dev-only. **Retired Express `server/`** (zero callers; edge function covers betigoloHistory) → archive. **⚠️ USER ACTION REQUIRED: rotate all keys that were ever committed** (RapidAPI keys, Paystack public key) |
| 4 — UX & Monetization Refinement | ✅ Done | 2026-08-03 | **Removed the 2s auto premium popup** entirely (banner + Premium tab remain; no popup in bundle). **Nav cleanup**: Webhook + Subscription tabs removed from main nav; Subscription card added to Settings; Webhook Simulator moved to a dev-only section in Settings; user menu gains Settings + My Subscription links. **Pricing copy unified** to the live product (KSh 100 daily pass) — updated `seoMetaData.premium`, removed `$4.99/$9.99` tier mentions, fixed FootyPredict brand leftovers. **Real forms**: Contact posts to `send-contact-email` edge function (loading/error/success states); new `subscribe-newsletter` edge function + `newsletter_subscribers` table (SQL in `supabase_setup.sql` §9) powers the footer form. **Sitemap made truthful** (real routes only; no fake `/live-scores`/`/sport/*`; no `/webhook`). Decorative Bell red dot removed ("coming soon" tooltip). ⚠️ Deploy new/changed edge functions (`rapidapi`, `send-contact-email`, `subscribe-newsletter`) |
| 5 — Performance, SEO, Accessibility & Testing | ✅ Done | 2026-08-03 | **Code splitting**: heavy routes (`PredictionsList`, `SlideResults`, `SureBets`, `LeaderboardPage`, `PremiumUpgrade`, `MatchDetail`) are `React.lazy`; `motion` extracted to a cached `vendor-motion` chunk; archived dead `ui/chart.tsx` (recharts, zero importers). Main JS 945.8→710.9 kB (197 kB gzip); route chunks 2.7–46 kB gzip. **SEO**: local `og-image.png` (generated), static OG/Twitter/theme-color/favicon meta in `index.html`. **A11y**: skip-to-content link, `FeaturedMatch` + `AuthModal` dialogs (role/aria/Escape/focus/scroll-lock), tablist arrow-key nav, focus rings. **Testing**: 21 Vitest tests (normalizers + edge cases + router smoke tests via jsdom; fixed jsdom `scrollTo` guard). CI updated (tests + dist assertions). ⚠️ **Correction (2026-09-18):** this workflow was never committed — see row 7, which adds the real `.github/workflows/ci.yml`. ⚠️ It may still await GitHub App Workflows permission to run |
| 6 — Roadmap Features (started) | ✅ 6a Done | 2026-08-03 | **Favorite Teams** (ROADMAP 2.1): `useFavoriteTeams` hook — localStorage + Supabase `user_preferences` sync via `updateProfile`; star on any `LiveScoreCard` follows/unfollows both teams (`nextFavoritesForMatch`); Favorites filter + default sort put followed teams' matches first; Settings gains a searchable team picker (from `getKnownTeams()`). **Personalized homepage** (2.3): new `MyMatches` section (live + upcoming for followed teams) on the dashboard. **In-app alerts** (2.2 in-app half): pure `deriveMatchAlerts` engine (match live / goal / full time) + `useMatchAlerts` (localStorage-persisted, cap 30) + `AlertsProvider`/`useAlerts` context + `NotificationsPanel` bell in the header (unread badge, mark-all-read, clear, empty state). **34 tests pass** (13 alert-engine tests incl. `nextFavoritesForMatch`). Remaining Phase 6: email/push alert delivery (needs backend), expert profiles (4.3), betting/odds integration (3.1, post legal review) |

| 7 — Entitlement Hardening & CI Safety Net | ✅ Done | 2026-09-18 | Follow-up from `UPGRADE_IDEAS.md` §2. **Closed a live revenue hole**: `user_plans`/`payment_logs` had permissive client write policies, so any signed-in user could grant themselves premium from the console, and `/premium` shipped a public "Simulate a successful payment" button. Clients now have SELECT only (`supabase/migrations/20260918120000_harden_premium_rls.sql`); grants go through a new `verify-payment` edge function that re-verifies the reference with Paystack's `transaction/verify` API (amount, currency, ownership) before writing with the service role. Both grant paths call `grant_premium_for_reference()`, which claims the reference atomically — the webhook and the client can no longer race into a double grant. **Removed the webhook's `test-signature` bypass** (it was accepted in every environment, letting anyone grant premium to *any* user id) and added an exact amount/currency check where only `amount > 0` was checked before. Checkout now stamps `metadata.user_id` (it previously sent none, so the webhook path could never attribute a payment), requires a signed-in user, and surfaces activation failures instead of silently reporting success. **Added the missing CI** (`.github/workflows/ci.yml`: typecheck → test → build → bundle budget + secret scan) — the plan claimed this existed since Phase 0 but the workflow was never committed. **Added error boundaries** (route-level + outermost). Also removed a user-facing cURL snippet and placeholder API key that leaked into the production bundle from `SlideResults`. Tests 149 → 162. ⚠️ Requires deploying `verify-payment`, redeploying `paystack-webhook`, applying the migration, and setting `PAYSTACK_SECRET_KEY` — see `PREMIUM_SECURITY.md` for the verification checklist |

---

## 1. Executive Summary

ScoreHub is a feature-rich live sports dashboard (Vite + React 18 + Tailwind 4 + shadcn-style UI + Supabase + Paystack) that **already builds cleanly** and has a real monetization loop (auth → predictions → premium via Paystack). The product substance is good; what holds it back from "professional & classic" is:

1. **Repo clutter** — a full duplicate app bundle (`Livescoredashboard/`), 11 orphaned root-level components, duplicate server code, and committed secrets.
2. **No real routing** — `react-router` is installed and configured (`src/app/routes.tsx`) but *never mounted*; all navigation is React state inside one 320-line `AppLayout` monolith. No URLs, no back button, no deep links.
3. **A "cyber-esports" visual layer** — neon cyan/green gradients, glow shadows, leftover orange inline styles, three stacked nav rows, invisible text colors — applied via hundreds of hardcoded hex values that bypass the existing `theme.css` token system.
4. **Fragile data plumbing** — live scores call RapidAPI through *public third-party CORS proxies* while sending the API key through them; two overlapping data models; developer-facing "data source" badges shown to end users.
5. **Aggressive, inconsistent monetization** — auto-popup after 2s, promo banner, and a "Webhook" debug tab visible to every visitor; pricing page (KSh 100) contradicts the roadmap's tiered plan ($4.99/$9.99).

This plan fixes all of the above in **six non-destructive phases**, each with explicit "keep" contracts, file-level tasks, and acceptance criteria. Nothing is removed without a documented replacement; everything is committed incrementally so the app stays shippable at every step.

---

## 2. Repository Audit (Branches & Folders)

### 2.1 Branches

| Branch | Relation | Content |
|---|---|---|
| `main` | origin default | Same snapshot as the working branch. Only 2 commits of history (`8b929ed` "Fix page wiring across Live Score Dashboard" + merge of `arena/019fc462-livescoredashboard2`). |
| `arena/019fc4a3-livescoredashboard2` (current) | working branch | **Identical tree to `main`** (verified: `git diff main arena/...` is empty). All upgrade work happens here and is pushed as PRs. |

**Finding:** both branches are identical, so there is no branch drift risk. History is shallow — **before any cleanup, ensure a full backup/tag of `8b929ed` exists** (e.g., `git tag pre-upgrade-audit`).

### 2.2 Folder Map (what is live vs stale)

| Path | Status | Verdict |
|---|---|---|
| `index.html`, `package.json`, `vite.config.ts`, `postcss.config.mjs`, `pnpm-workspace.yaml` | **LIVE** — root Vite app entry | Keep (config cleanup only) |
| `src/` (134 files) | **LIVE app** — `src/main.tsx` → `src/app/App.tsx` → `AppLayout` | Keep & evolve |
| `Livescoredashboard/` (118 files) | **STALE duplicate** — older snapshot (has `HighlightsPage`, `LiveStreamsPage`, `NewsFeedPage`, `src/imports/` that live `src/` no longer has; **missing** `LeaderboardPage`, `predictions/`, `AuthModal`, `SureBets`, `TabNavigation`, `TransfersFeed` that live `src/` has) | Archive out of the live tree |
| Root strays: `AboutPage.tsx`, `ContactPage.tsx`, `DashboardHome.tsx`, `DashboardLayout.tsx`, `PredictionCard.tsx`, `PredictionsList.tsx`, `PremiumUpgrade.tsx`, `ScoreSimulator.tsx`, `UserProfile.tsx`, `apiClient.ts`, `default_shadcn_theme.css`, `_redirects/main.tsx` | **STALE orphans** — none are imported anywhere in `src/` (verified by grep) | Move to `archive/` or delete |
| `server/` (8 files) | **LIVE-ish** — Express backend (`/api/betigolo/history`, `/health`) | Consolidate (see Phase 3); **note:** `server/routes/betigolo-history.ts` and `server/src/routes/betigolo-history.ts` are duplicates |
| `supabase/` (9 files) | **LIVE** — 6 edge functions: `rapidapi` (proxy), `paystack-webhook`, `send-contact-email`, `football-news`, `football-transfers`, `server` (+`kv_store`) | Keep & harden |
| `public/` | LIVE — `robots.txt`, `sitemap.xml` | Keep, regenerate sitemap |
| Docs (`ROADMAP.md`, `PHASE_1_IMPLEMENTATION.md`, `PAYSTACK_*.md`, `CONTACT_FORM_*.md`, `API_RATE_LIMIT_FIX.md`, `FUNCTION_SECRET_CHECKLIST.md`, `ATTRIBUTIONS.md`) | LIVE documentation | Keep; these already document known issues (rate limits, secrets, webhooks) — the plan below implements their fixes properly |
| `guidelines/Guidelines.md` | Boilerplate ("Add your own guidelines here") | Fill in during Phase 1 (design system rules) |
| `.env` | **COMMITTED with real keys** (RapidAPI, Paystack, Supabase) | Rotate & move to build-time env (Phase 3); `.env.example` already exists |

### 2.3 Baseline (verified in this session)

- `npm ci` + `npm run build` ✅ **succeed** — 2,409 modules transformed.
- Bundle: `index-*.js` **851.59 kB** (gzip 231.54 kB) — above Vite's 500 kB warning → code-splitting needed.
- CSS: `index-*.css` 192.29 kB (gzip 26.84 kB) — Tailwind v4 with lots of shadcn components.
- Vite warnings: `@supabase/supabase-js` and `utils/supabase/info.tsx` are both statically and dynamically imported (mixed import churn).

---

## 3. Findings & Pain Points (evidence-based)

Severity: 🔴 high · 🟠 medium · 🟡 low

### 3.1 Architecture

- 🔴 **Router is dead code.** `src/app/routes.tsx` defines `createBrowserRouter` routes (`/`, `/match/:id`, `/terms`, …) but `src/app/App.tsx` only renders `<AppLayout />`. All "pages" are `useState` tabs inside `AppLayout.tsx` (320 lines). Consequences: no shareable URLs, browser back button exits the site, no deep links, no per-tab SEO (SEO meta is patched manually via `setPageMeta`), and the `/match/:id` detail page is unreachable by URL.
- 🟠 **Monolith layout.** `AppLayout.tsx` contains: data-source indicator, promo banner, 8 tab branches, premium popup, and page dispatch. It mixes concerns that belong in a router + layout + feature components.
- 🟠 **Two parallel data models.** `src/app/data/sportsData.ts` (`LiveMatch`, `UpcomingMatch`, `Standing`, `NewsArticle`) vs `src/app/data/mockData.ts` (`Match`, `Prediction`, `Standing` — different shape). `ScoreSimulator.ts` has a ~200-line `mapSupabaseMatchToLiveMatch(dbMatch: any)` shim with `console.log` spam and nested-ternary field sniffing (`homeTeam || home || home_team || localteam_name…`).
- 🟠 **Two client API paths.** `footballApi.ts`/`betigoloApi.ts` use the Supabase edge-function proxy (good); `allSportsApi.ts` uses `corsFetch()` in `apiClient.ts`, which tries direct fetch then **sends the RapidAPI key through public CORS proxies** (`corsproxy.io`, `api.codetabs.com`, `thingproxy`, `allorigins.win`). Fragile (proxies throttle/die), slow (sequential retries), and leaks the key to third parties.
- 🟠 **Developer UI exposed to users.** The "Fetching live data… / Supabase Edge Function / Live API Data / Demo Data" badge row + "Auto-refreshes every 30s" is a debugging affordance, not a product feature — and the latter is rendered in `text-[rgb(17,16,16)]` (near-black on near-black, i.e., an actual visibility bug).

### 3.2 Visual / Design System

- 🔴 **Hardcoded colors everywhere.** `bg-[#0d1117]`, `text-[#00d4ff]`, `from-[#00d4ff] to-[#00ff88]` etc. appear in virtually every component, bypassing `src/styles/theme.css` tokens. A rebrand = a thousand find-and-replace edits.
- 🔴 **Leftover/contradictory styling.** `TabNavigation.tsx` has inline `style={{ backgroundColor: 'rgba(158, 86, 16, 1)', textShadow: '1px 1px 3px rgba(0,0,0,1)' }}` (orange) against a cyan/green theme. `HeroSection.tsx` has `[box-shadow:1px_1px_3px_0_rgba(252,121,9,1)]` and `[text-shadow:1px_1px_3px_rgba(0,0,0,1)]`. These are clearly stale experiment remnants.
- 🟠 **No typography system.** `src/styles/fonts.css` is **empty** (0 lines) → system font stack. `theme.css` sets `--font-weight-medium: 500` for buttons/inputs and default heading weights — flat, not "classic professional sports media."
- 🟠 **Three stacked navigation rows.** Header sport tabs (All/Football/Basketball/Soccer/Baseball/Tennis) + Breadcrumb + TabNavigation (9 tabs incl. Webhook) = a heavy, noisy masthead. Also `football` and `soccer` are distinct filter keys with overlapping content — confusing.
- 🟡 **Inconsistent radii/shadows.** Mix of `rounded-lg/xl/2xl`, glow shadows (`shadow-[#00d4ff]/20`), and flat cards with no elevation hierarchy.
- 🟡 **Emoji checkmarks** (`✓` in About page values list) mixed with lucide icons.
- 🟡 **Empty theme surfaces.** `src/styles/globals.css` and `fonts.css` are 0 lines; `default_shadcn_theme.css` sits unused at root.

### 3.3 UX & Monetization

- 🔴 **Auto premium popup after 2 seconds** for every non-premium visitor (in `AppLayout` `useEffect`), plus a persistent promo banner, plus a Premium tab, plus "Unlock Premium" CTAs → three overlapping monetization surfaces; feels aggressive and cheap.
- 🟠 **Internal tools in main nav.** `Webhook`, `Subscription`, `Settings` tabs are visible to all users. Webhook Simulator is a developer tool (and indexed by the sitemap/SEO meta).
- 🟠 **Pricing mismatch.** UI sells "KSh 100 / unlimited predictions" while `ROADMAP.md` + `seoMetaData` advertise Basic $4.99/mo and Pro $9.99/mo tiers. Also `PremiumUpgrade.tsx` hardcodes a **live Paystack public key as fallback** when `VITE_PAYSTACK_PUBLIC_KEY` is missing.
- 🟠 **Fake forms.** `Contact.tsx` sets `submitted=true` locally (no network call) even though `supabase/functions/send-contact-email` exists and `CONTACT_FORM_SETUP.md` documents wiring. `Footer.tsx` newsletter subscribe is also local-only.
- 🟠 **Footer navigation reloads the page.** `handleNavigation` uses `window.location.href` for internal links, ignoring the `onNavigate` SPA prop that informational pages already accept — inconsistent and slow.
- 🟡 **Bell icon is decorative** (no notification system, static red dot).

### 3.4 Data / Backend / Security

- 🔴 **`.env` committed with real secrets**; `VITE_RAPIDAPI_KEY` ships in the client bundle; keys flow through third-party proxies (see 3.1). `FUNCTION_SECRET_CHECKLIST.md` already flags this — it remains unaddressed.
- 🟠 **`server/` duplication** — `routes/` vs `src/routes/` duplicate the same route file; also a `netlify/functions/server.js` copy inside the stale bundle. Three Express-ish servers (root `server/`, netlify function, Supabase edge `server` function) all doing overlapping jobs.
- 🟠 **No caching layer in production path** — `ScoreSimulator` caches to `localStorage` (5 min), but the edge proxy (`supabase/functions/rapidapi`) doesn't cache; `API_RATE_LIMIT_FIX.md` documents recurring quota exhaustion.
- 🟡 **`utils/supabase/info.tsx`** hardcodes project id + anon key (anon key is public by design, but the file's "AUTOGENERATED" header fights every manual edit).
- 🟡 **No test setup** (no vitest/jest), no CI config, no lint config beyond defaults.

### 3.5 Performance / SEO / Accessibility

- 🟠 **851 kB single JS chunk** — no route-level code splitting, no lazy loading of heavy tabs (Predictions, Sure Bets, Premium).
- 🟠 **SEO is client-side only.** `routes.tsx` unused means `/predictions` etc. don't exist as URLs; `setPageMeta` mutates the DOM at runtime. Sitemap (`src/utils/sitemapGenerator.ts`) lists routes the app cannot actually serve.
- 🟠 **Accessibility gaps:** gray-on-dark contrast (e.g., `text-gray-400` on `#0d1117`), no visible focus states, tab nav is a div-of-buttons without `role="tablist"`, popup lacks focus trap/escape handling.
- 🟡 **Images hot-linked from a CloudFront URL** in `HeroSection` (single remote image, no fallback, no `loading` optimization) while `ImageWithFallback` exists and is unused in the live tree.

---

## 4. Design Direction — "Professional & Classic"

Reference feel: **ESPN / BBC Sport / Sky Sports / The Athletic / FotMob scoreboard** — trusted, editorial, calm. Not a demolition: we keep the dark theme, the ScoreHub identity, and every feature; we replace the *execution details*.

### 4.1 Principles

1. **One accent color.** Drop the cyan→green dual-gradient as the default treatment. Choose **one** brand accent (recommended: a classic "pitch green" `#16a34a`-family or refined electric blue) used sparingly for live indicators, CTAs, and links. Gradients reserved for the hero and premium moments only.
2. **Scoreboard aesthetics.** Matches are scoreboards: thin borders, uppercase micro-labels with wide tracking, **tabular numerals** for scores (`font-variant-numeric: tabular-nums` — prevents the "jittering score" problem), team crests as circles.
3. **Editorial typography.** A strong display face for headlines (e.g., condensed/serif — `Oswald`-style condensed sans or `Source Serif 4` for classic feel) + a clean UI sans (Inter / Manrope) for body/UI. All sizes/weights via CSS variables, not ad-hoc classes.
4. **Restraint.** Fewer glow shadows, more 1px borders and subtle elevation. Depth via layering (`#0d1117` page → `#161b22` cards → `#1c2128` raised surfaces), not via neon.
5. **Consistency.** Every radius, shadow, spacing, and color comes from `theme.css` tokens. Kill inline `style={{...}}` leftovers.
6. **Hierarchy.** One nav model (see Phase 2): a single primary nav, breadcrumbs only on detail pages, sports filter as a segmented control, not a third nav row.

### 4.2 Proposed Token Palette (dark, classic)

| Token | Value | Used for |
|---|---|---|
| `--background` | `#0d1117` (keep) | page bg |
| `--surface` | `#161b22` | cards, nav |
| `--surface-raised` | `#1c2128` | hover, modals |
| `--border` | `rgba(255,255,255,0.08)` | hairline dividers |
| `--accent` (primary) | `#2f81f7`→`#00b8d9` family (pick one; recommend a single "ScoreHub blue/cyan" kept as **the** accent) | live dot, CTAs, active states |
| `--accent-success` | `#3fb950` | "live" indicators, correct picks |
| `--text-primary` | `#f0f6fc` | headings |
| `--text-secondary` | `#a8b3bf` | body |
| `--text-tertiary` | `#6e7681` | meta labels |
| `--premium` | `#d4a72c`-family gold | premium only |

### 4.3 Component-Level "Classic" Redesign Map (all non-destructive)

| Component | Today | Classic target |
|---|---|---|
| `Header.tsx` | 2 nav rows + search + auth; sport tabs inline | One row: logo · search · primary nav (Live, Predictions, Results, Premium) · auth. Sport filter moves to a segmented control above the scoreboard. |
| `TabNavigation.tsx` | orange pill bar, 9 tabs incl. Webhook | Refined tab bar (token colors), 5 user tabs max; Webhook/Subscription moved to account menu (Phase 4). |
| `LiveScoreCard.tsx` | gradient card | Flat surface card, hairline border, tabular score numerals, crest circles, clean "LIVE" tag with subtle pulse. |
| `HeroSection.tsx` | remote cloudfront photo + neon headline + stray orange shadows | Keep photo + headline; remove stray shadows; headline in display font; gradient text only on one word max. |
| `FeaturedMatch.tsx` / `MatchDetail.tsx` | — | Scoreboard-style detail: header w/ crests + score, tabs (Overview / Stats / Head-to-head), consistent grid. |
| `SureBets.tsx`, `PredictionsList.tsx`, `LeaderboardPage.tsx` | dense cards | Consistent card system: shared `SectionHeading`, shared `Stat`, shared table styles (standings-style). |
| `Footer.tsx` | newsletter + links | Keep structure; SPA navigation (no reload); real newsletter endpoint (Phase 4). |
| Info pages (`About`, `Contact`, …) | plain stacked divs | Shared `PageShell` component: page header, breadcrumb, prose styling, CTA panels. |

---

## 5. The Upgrade Roadmap (6 phases)

Each phase: **shippable on its own**, ordered so risk increases only after the foundation is clean. Estimated effort uses the roadmap's own convention.

### Phase 0 — Repository Hygiene & Safety Net *(1–2 days, 🔴 do first)*

**Purpose:** remove trip hazards so everything later is reviewable. Zero product changes.

1. Tag/backup: `git tag pre-upgrade-audit` on current head; note the hash `8b929ed` in README.
2. Move the stale duplicate `Livescoredashboard/` → `archive/Livescoredashboard-<date>/` (or delete; keep `netlify.toml` logic in mind — see Phase 5 deployment cleanup). Grep confirms nothing in live `src/` imports it.
3. Move root strays (`DashboardHome.tsx`, `AboutPage.tsx`, `ContactPage.tsx`, `DashboardLayout.tsx`, `PredictionCard.tsx`, `PredictionsList.tsx`, `PremiumUpgrade.tsx`, `ScoreSimulator.tsx`, `UserProfile.tsx`, `apiClient.ts`, `default_shadcn_theme.css`, `_redirects/main.tsx`) → `archive/`. `_redirects/main.tsx` content (`/* /index.html 200`) should be preserved as a real `public/_redirects` file if Netlify SPA fallback is needed.
4. Dedupe `server/`: keep `server/src/routes/betigolo-history.ts` as canonical, delete `server/routes/`.
5. Add CI smoke build: GitHub Action `npm ci && npm run build` on PRs (and `tsc --noEmit` if a tsconfig lands).
6. Write `CONTRIBUTING.md` + fill `guidelines/Guidelines.md` with the Phase-1 design rules so AI/manual edits stay consistent.

**Acceptance:** `git ls-files` shows one app tree; build green in CI; `npm run dev` unchanged.

---

### Phase 1 — Design Foundation (no feature changes) *(3–4 days)*

**Purpose:** make the app look professional & classic at the token level, fixing every visual bug found in the audit.

1. **Tokens:** extend `src/styles/theme.css` with the palette in §4.2 (`--surface`, `--text-secondary`, `--accent`, `--premium`, radius scale). Add `fonts.css` with a real font pairing (display + UI sans, `@fontsource` packages or Google Fonts `<link>`), plus a `.font-display` utility and `tabular-nums` utility for scores.
2. **Global sweep:** replace hardcoded `#0d1117`/`#00d4ff`/`#00ff88`/`gray-*` text classes in `sports/*`, `pages/*`, `components/*` with tokens. This is mechanical and safe (visual diff review per commit).
3. **Bug fixes (explicit):**
   - `TabNavigation.tsx`: remove `backgroundColor: 'rgba(158,86,16,1)'` + text-shadow inline style.
   - `HeroSection.tsx`: remove `[box-shadow:...rgba(252,121,9,1)]` and `[text-shadow:...]` leftovers.
   - `AppLayout.tsx`: fix `text-[rgb(17,16,16)]` "Auto-refreshes every 30s" → proper `text-gray-500` (or move it into the debug panel, Phase 4).
4. **Component refresh (classic look, same props/behavior):** `Header`, `TabNavigation`, `LiveScoreCard`, `LiveScores`, `FeaturedMatch`, `HeroSection`, `StatsBar`, `Footer`, `PredictionsList` cards, `SureBets` cards, `LeaderboardPage`. All keep identical props/exports so `AppLayout` doesn't change.
5. **Shared primitives:** add `PageShell` (page header + prose), `SectionHeading`, `Stat`, `Crest` (circle logo w/ fallback via existing `ImageWithFallback`), `ScoreText` (tabular-nums). Refactor info pages onto `PageShell`.
6. **Typography pass:** headings via `.font-display`; uppercase tracked micro-labels for section headers ("LIVE SCORES", "STANDINGS", "TOP SCORERS").

**Acceptance:** screenshot review — no neon gradients on interactive chrome, no orange artifacts, no invisible text; scores don't jitter; all pages render with tokens.

---

### Phase 2 — Real Routing & Page Structure *(2–3 days)*

**Purpose:** every tab becomes a real URL with back/forward support. The single biggest "professional" upgrade, and it unblocks SEO + deep links.

1. **Mount the router:** `src/main.tsx` renders `RouterProvider` with `createBrowserRouter` (already in `routes.tsx`). Convert tabs to routes:
   - `/` → dashboard · `/predictions` · `/results` · `/sure-bets` · `/leaderboard` · `/premium` · `/settings` · `/subscription` · `/match/:id` (MatchDetail) · existing info routes.
2. **Route-based layout:** `AppLayout` becomes a layout route with `<Outlet/>`; extract each tab's body from the monolith into route components (`DashboardPage`, `PredictionsPage`, …). The promo banner and popup become layout-level components (or move to a `PremiumBanner` component).
3. **Navigation:** `Header`/`Footer`/`Breadcrumb` use `Link`/`useNavigate` (SPA, no reload). Breadcrumb derives from route params.
4. **Scroll & meta:** route `onEnter`/effect sets `setPageMeta` per route (reuse `seoMetaData` keys); `ScrollToTop` on route change.
5. **Sport filter & search as URL state** (`?sport=football&q=...`) so filters are shareable.
6. Delete `activeTab`/`activePage` state machinery from `AppLayout`; keep `routes.tsx` as single source of truth.

**Acceptance:** every tab has a URL; back button works; `/match/:id` reachable; `document.title` correct per route; no page reloads on navigation.

---

### Phase 3 — Data & API Hardening *(3–4 days)*

**Purpose:** reliable, secure data with zero third-party proxy dependence.

1. **Kill `corsFetch` public proxies.** Make the Supabase `rapidapi` edge function the *only* path: extend it with the `allsports` provider (live matches, news, transfers) mirroring the `providers` map that already exists. `apiClient.ts` reduces to a thin typed client over the edge function (or is archived).
2. **Type the data layer.** Replace `any` shims with real types: define a single `Match`/`LiveMatch` canonical type in `src/app/types/` (or one `sportsData.ts`); port `mapSupabaseMatchToLiveMatch` into a typed, tested normalizer (`normalizers/`), removing `console.log`.
3. **Cache at the edge.** Add in-memory/TTL cache (kv) inside `supabase/functions/rapidapi` per `API_RATE_LIMIT_FIX.md` guidance (e.g., 60s live, 5min standings/news); client keeps its 5-min localStorage cache as a fallback.
4. **Secrets hygiene:** remove `VITE_RAPIDAPI_KEY` from the bundle — keys live only in edge-function env (`RAPIDAPI_*`). Rotate the currently-committed keys. Move `.env` out of git (`.gitignore`) after rotation; keep `.env.example`. Remove the hardcoded Paystack live key fallback in `PremiumUpgrade.tsx`.
5. **Server consolidation:** decide ONE backend for non-Supabase needs. Recommended: keep Supabase edge functions as the platform; retire root `server/` if its only route (`betigolo-history`) can live in the edge function (it already has a `betigoloHistory` provider). Otherwise keep `server/` but single-source the route file.
6. **Data-source indicator:** keep internally (it's useful) but render only in dev mode (`import.meta.env.DEV`) or move behind a "Data status" item in Settings.

**Acceptance:** no browser request leaves the app except to `*.supabase.co` (verify in DevTools); demo-fallback rate drops (measure via existing `source` reporting); no keys in bundle (`grep` dist for `rapidapi`).

---

### Phase 4 — UX & Monetization Refinement *(2–3 days)*

**Purpose:** professional revenue behavior — no popups, no internal tools in nav, real forms.

1. **Replace the 2-second auto-popup** with a user-triggered model: the promo banner + Premium tab remain, plus a one-time dismissible inline banner after 3rd tab interaction (or simply remove the popup entirely — recommended; banner + tab are enough).
2. **Nav cleanup:** hide `Webhook` and `Subscription` from main tabs. Webhook Simulator moves under Settings (dev section) and is removed from sitemap/SEO keys. Settings gains "Subscription" entry. User menu gains "My Subscription".
3. **Pricing consistency:** decide one model — recommended: keep the live KSh 100 product *and* add the roadmap's tiered comparison as the Premium page content (Basic/Pro for international, KSh 100 for local) or simply align all copy to KSh 100. Update `seoMetaData.premium` copy to match.
4. **Wire real forms:** `Contact.tsx` posts to `send-contact-email` edge function (per `CONTACT_FORM_SETUP.md`); `Footer` newsletter posts to a new `subscribe` edge function or the same email function; both show real error/success states.
5. **Notification placeholder:** hide the decorative Bell red dot until alerts exist, or wire it to a "coming soon" tooltip.

**Acceptance:** no timed popup; nav shows only user-facing items; contact form delivers email (test in staging); sitemap excludes `/webhook`.

---

### Phase 5 — Performance, SEO, Accessibility, Testing *(3–4 days)*

**Purpose:** fast, crawlable, inclusive — the polish that makes it "professional."

1. **Code splitting:** `React.lazy` per route in `routes.tsx` (Predictions, Sure Bets, Premium, Leaderboard, MatchDetail). Target: main chunk < 300 kB gzip. Extract `recharts` (if used) or heavy libs to manual chunks.
2. **SEO:** routes now exist (Phase 2) so add a pre-rendered per-route `index.html`-level default meta + keep runtime `setPageMeta`; regenerate `sitemap.xml` from the real route list; add `og-image` asset locally instead of remote; verify robots.
3. **A11y pass:** contrast (text-secondary on surface ≥ 4.5:1), `:focus-visible` rings, `role="tablist"`/`aria-selected` on tab nav, dialog focus trap + `Escape` on popup/modal, `alt`/labels on hero image & buttons, skip-to-content link.
4. **Testing:** add Vitest + Testing Library; unit tests for the data normalizers and auth plan-expiry logic; smoke test for router (routes render). CI runs them.
5. **Deployment cleanup:** consolidate Netlify config at root (`netlify.toml` with `publish = "dist"`, SPA redirects, functions dir) — ported from the stale bundle; remove `_redirects/main.tsx` oddity; verify `public/robots.txt`/`sitemap.xml` ship in `dist`.

**Acceptance:** Lighthouse ≥ 90 (performance/SEO/accessibility on `/` and `/predictions`); CI green; gzip main chunk ≤ 300 kB.

---

### Phase 6 — Post-Launch Roadmap Features (from ROADMAP.md, after stability) *(ongoing)*

These are the roadmap's own next bets, in its recommended order, now buildable because the architecture supports them:

1. **Favorite teams** (Phase 2.1 of ROADMAP) — settings UI exists; add team follow + filter on dashboard.
2. **Personalized homepage** (2.3) — reorder sections by favorites.
3. **Alerts** (2.2) — replace the decorative bell with real in-app + email alerts.
4. **Expert profiles / accuracy leaderboard details** (4.3, 1.3) — leaderboard exists; add predictor profile pages.
5. **Betting/odds integration** (3.1) — only after legal review; edge proxy is already the right seam.

---

## 6. The "No-Demolition" Contract

These are explicitly **kept** through every phase — if a phase seems to threaten one, stop and reassess:

- ✅ All 9 user-facing sections: Live Scores, Predictions, Results, Sure Bets, Leaderboard, Premium, Settings, Subscription, auth (sign in/up).
- ✅ Dark theme + ScoreHub name/brand + cyan/blue identity (toned, not removed).
- ✅ Supabase stack (auth, user_plans, edge functions) and Paystack payments — no platform migration.
- ✅ React 18 + Vite + Tailwind 4 + shadcn-style components — no framework rewrite, no Tailwind→CSS-in-JS migration.
- ✅ All existing pages/content/legal docs and their routes (About, Contact, Terms, Privacy, etc.).
- ✅ Demo-data fallback so the app never shows a blank screen when APIs are down.
- ✅ Existing deployment target (Netlify) and Supabase project.
- ✅ `ROADMAP.md`'s monetization vision — refined, not abandoned.

**Migration rule:** every phase lands as a PR with a green build; UI phases come with before/after screenshots; anything deleted is first moved to `archive/` and only removed from git after one full release cycle.

---

## 7. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Token sweep changes visuals in unexpected places | Per-component commits with screenshots; keep the diff reviewable; tokens map 1:1 to today's colors first (`--accent` = `#00d4ff` initially), then evolve |
| Router conversion breaks deep state (selected match, filters) | Keep state in URL params; test back/forward per route; phase it after Phase 1 so visuals are stable |
| Edge proxy becomes single point of failure | Keep client localStorage cache + demo fallback (existing pattern); add edge caching; monitor via existing `source` badge in dev |
| Key rotation breaks staging/prod | Rotate after moving keys to edge-function env; verify with staged roll-out; `.env.example` documents the new variables |
| Scope creep (rewriting everything) | This plan is the scope; "No-Demolition" contract in §6 is the guardrail; each phase has acceptance criteria |
| Shallow git history limits rollback | Tag `pre-upgrade-audit`; archive (don't force-delete) superseded trees for one release cycle |

---

## 8. Suggested Sprint Sequence

| Sprint | Phase | Outcome |
|---|---|---|
| Sprint 1 | 0 + 1 (hygiene, tokens, headline visual fixes) | Clean repo, classic look, zero feature loss |
| Sprint 2 | 2 (routing) | Real URLs, back button, shareable filters |
| Sprint 3 | 3 (data hardening) | No proxies, no client keys, typed data, cached edge |
| Sprint 4 | 4 (UX/monetization) | No popup, clean nav, working forms, consistent pricing |
| Sprint 5 | 5 (perf/SEO/a11y/tests) | Fast, crawlable, accessible, CI-guarded |
| Ongoing | 6 | Roadmap features on the new foundation |

**Total estimated: ~4–5 weeks of focused work** to reach a professional-classic, production-grade state — with the app shippable at the end of every sprint.

---

## 9. Success Metrics (track before/after)

- **Bundle size:** main JS gzip ≤ 300 kB (currently 231 kB — will rise with features unless split; the *split* is the metric).
- **API reliability:** % of sessions on `source: demo` (currently the norm when quota runs out) → target < 10%.
- **Nav/UX:** % sessions reaching Predictions/Premium (funel), popup dismissal rate → 0 (popup gone).
- **SEO:** indexed URLs (sitemap routes actually serving), per-route titles in Search Console.
- **Conversion:** premium checkout starts per 1,000 visits; contact-form submissions actually arriving.
- **Quality:** CI green on every PR; Lighthouse a11y/SEO ≥ 90.

---

*Prepared from a full audit of `main` and `arena/019fc4a3-livescoredashboard2` (identical trees), all 307 tracked files, with a verified production build baseline (`npm ci && npm run build` ✅, 851.59 kB JS / 192.29 kB CSS).*
