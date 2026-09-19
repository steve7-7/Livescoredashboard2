# ScoreHub — Upgrade Ideas (additive, low-risk)

> > **Status (2026-09-18): §2.1, §2.2, §2.3 and §2.4 are DONE** — see "Step 1–3" below and
> `PREMIUM_SECURITY.md`. Tests went 149 → 162; CI now exists. The rest of this file is
> still open.

**Purpose:** a menu of upgrades that make the app better **without breaking what works**.
> Every item below was verified against the repo at commit `9f4ada9`, not assumed from the docs.
> Companion to `UPGRADE_PLAN.md` (which covers the already-completed Phases 0–5) — this file is
> what comes *next*, plus four things that are already broken and shouldn't be built on top of.

---

## 1. Verified baseline (measured in this session)

| Check | Result |
|---|---|
| `npm ci` | ✅ clean install |
| `npm run build` | ✅ green, ~7 s |
| `npm test` | ✅ **149 tests / 26 files pass** (~37 s) |
| `npm run typecheck` | ✅ (script exists; run separately — `vite build` does **not** type-check) |
| Routes | ✅ real, code-split (`routes.tsx`, per-route `React.lazy`) |
| Main chunk | ⚠️ **810.65 kB (224.07 kB gzip)** — still over Vite's 500 kB warning |
| CSS | 203 kB (32 kB gzip) |
| Deploy target | **Vercel** (`vercel.json`, 28 per-route rewrites) |

**Chunk composition** (measured by a temporary `manualChunks` build, then reverted):

| Chunk | Size | Gzip |
|---|---|---|
| app + React + Radix | 446.56 kB | 123.22 kB |
| `@supabase/supabase-js` | 218.95 kB | 56.79 kB |
| `motion` | 96.70 kB | 31.97 kB |
| `react-router` | 94.64 kB | 32.21 kB |
| `lucide-react` | 39.82 kB | 8.22 kB |
| `date-fns` | 20.30 kB | 5.74 kB |

**The good news:** the foundation is genuinely solid. The router is real, secrets were moved off the
client, edge functions proxy the APIs, tests exist, and every user-facing feature has a working
happy path. That means most upgrades below are **additive** — new tables, new components, new edge
functions — not rewrites.

**Unused dependencies** (0 importers in `src/`): `@mui/material`, `@mui/icons-material`,
`@emotion/react`, `@emotion/styled`, `recharts`, `canvas-confetti`, `react-slick`, `react-dnd`,
`react-dnd-html5-backend`, `react-responsive-masonry`. Dead weight in every install and audit.

---

## 2. Read this first — four things already broken

These aren't upgrade ideas, they're **defects**. Building growth features on top of them means
scaling the defect too. All four are small, isolated fixes.

### ✅ 2.1 Premium is self-grantable from the browser console (revenue leak) — FIXED

> **Resolution:** clients now have SELECT-only access to `user_plans`/`payment_logs`
> (`supabase/migrations/20260918120000_harden_premium_rls.sql`). A new `verify-payment`
> edge function re-verifies the reference against Paystack's `transaction/verify` API and
> grants via `grant_premium_for_reference()`. Paystack's verify API **is** now called.

**Evidence:**
- `src/app/context/AuthContext.tsx:204` — `upgrade(paystackRef)` writes
  `plan: 'premium'` + a 24 h expiry straight to `user_plans` **from the client**. It accepts any
  string as the reference and never verifies it.
- `supabase_setup.sql:84` — policy `"Users update own plan" … for update using (auth.uid() = user_id)`
  has **no `WITH CHECK` and no column restriction**.

**Impact:** any signed-in user can open DevTools and run

```js
supabase.from('user_plans')
  .update({ plan: 'premium', plan_expires_at: '2099-01-01' })
  .eq('user_id', (await supabase.auth.getUser()).data.user.id)
```

and get premium for free. Worth noting the price point here: **KSh 100/day**. This is not a
theoretical hole; it is trivially discoverable by anyone who has ever opened a Supabase app.

**Same class:** `payment_logs` has a `"Users insert own payments"` policy — users can fabricate
payment records, so the audit trail (`paid_at`, `reference`) isn't trustworthy either.

**Fix (money path — test carefully):**
1. Narrow the policy: `user_plans` → **SELECT only** for `authenticated`; all writes via the service
   role. `payment_logs` → SELECT only for users, INSERT only from edge functions.
2. Add an edge function (`verify-payment`) that calls Paystack
   `GET https://api.paystack.co/transaction/verify/:reference` with the secret key, then asserts
   `status === 'success'`, `amount === EXPECTED_PRICE`, `currency === 'KES'`, and that the
   transaction's customer matches the calling user — **then** grants premium via the service role.
3. Repoint `upgrade()` at that function; it becomes a thin "verify → refresh plan" call.
4. Re-test with Paystack **test** keys; the existing `WebhookSimulator` (dev-only, in Settings)
   is the harness for this.

> ⚠️ Note: Paystack's verify API is currently called **nowhere** in this repo —
> `grep -rn "transaction/verify" src/ supabase/` returns nothing. Verification does not exist yet
> in any form.

### ✅ 2.2 The webhook accepts unsigned payloads in production — FIXED

> **Resolution:** the `test-signature` literal bypass is gone. A dev-only bypass requires
> `PAYSTACK_ALLOW_TEST_SIGNATURE=true` **and** a ≥16-char `PAYSTACK_TEST_SIGNATURE_SECRET`
> (both unset by default, so production fails closed). Exact amount + currency are now
> enforced. See `PREMIUM_SECURITY.md` §4 for the curl checks.

**Evidence:** `supabase/functions/paystack-webhook.ts:113`

```ts
const isTestMode = signature === "test-signature";
const isValid = isTestMode || await verifyPaystackSignature(rawBody, signature);
```

`supabase/WEBHOOK_SETUP.md:21` says this is "in development mode" — but there is **no environment
check in the code**. `isTestMode` is true in every environment whenever that literal string is sent.

**Impact:** the function is publicly reachable at
`https://<project>.supabase.co/functions/v1/paystack-webhook`. Anyone can POST a
`charge.success` payload with `x-paystack-signature: test-signature` and any `metadata.user_id`
in `user_plans`, and the function's **service-role** client will grant that account premium — with
no payment and no valid signature. Blast radius includes granting premium to arbitrary users, not
just yourself.

**Compounding:** even for a *legitimately signed* payload, the handler only checks `amount > 0`
(line ~162). It never compares the amount to the actual price, so a 1-unit charge buys the same
24 h of premium as a 100 KES one.

**Fix:**
1. Delete the `test-signature` bypass (or gate it behind `Deno.env.get('PAYSTACK_TEST_MODE') === 'true'`
   **and** a random per-environment secret — never a guessable literal).
2. Verify every transaction server-side against Paystack's verify API before granting.
3. Assert `amount === EXPECTED_PRICE`, `currency === 'KES'`, plan matches the paid amount.
4. Cross-check that `metadata.user_id` belongs to the transaction's customer.

### ✅ 2.3 There is no CI, despite the docs saying there is — FIXED

> **Resolution:** `.github/workflows/ci.yml` added — typecheck → test → build → bundle budget
> + secret scan → dist assertions. The stale CI claims in `UPGRADE_PLAN.md` are corrected.
> Note it may need GitHub App *Workflows* permission before it will actually run.

`UPGRADE_PLAN.md` Phase 0 says "added CI (frontend + backend builds)" and Phase 5 says "CI updated".
**`.github/workflows/` does not exist in this repo.** (`ls .github/workflows` → not found.)

This matters more than the other three for the question you actually asked. **CI is the mechanism
that makes "don't break it" enforceable rather than aspirational.** Without it, every upgrade below
is guarded only by the person remembering to run the suite.

**Fix — 20 lines, and it protects everything after it:**
`typecheck` → `test` → `build`, plus a cheap bundle-budget assertion so the 810 kB chunk can't
silently grow. The plan itself notes the workflow "awaits GitHub App Workflows permission" — so
check that, then land it.

### ✅ 2.4 There is no error boundary — one render error is a white screen — FIXED

> **Resolution:** `ErrorBoundary` (outermost, in `App.tsx`) plus `RouteErrorBoundary`
> around the layout's `<Outlet>`, so a crashed page keeps the header/nav/footer and recovers
> on navigation. A `compact` variant covers section-level failures. 7 tests.

`grep -r "ErrorBoundary" src/` → **nothing**. A single thrown render error (a malformed API
payload, an undefined field, a bad `localStorage` value) blanks the entire app with no message and
no recovery. For a data-driven app that consumes third-party sports feeds through a normalizer
layer, this is the most likely *user-visible* failure mode.

**Fix:** one `<ErrorBoundary>` around the route tree with a "reload / go home" fallback, plus a
per-section boundary around the score widgets so a feed failure degrades to a card instead of the
whole page. Purely additive, zero effect on the happy path.

> ⚠️ Related: the leaderboard is **100% fabricated** — `useLeaderboard.ts:21` defines
> `mockLeaderboardData` (12 invented "predictors" with DiceBear avatars, e.g. "The Oracle, 78.5%,
> 142 predictions") and `fetchLeaderboard` is literally `await new Promise(r => setTimeout(r, 500))`
> labelled "Simulate API call with mock data". `PredictorProfile.tsx` consumes the same fake data.
>
> There is also **no `predictions` or `results` table** in `supabase_setup.sql` or
> `supabase/migrations/` — the schema has no place to store a prediction, let alone settle one.
> So the app's flagship monetized claim ("Prediction Accuracy Leaderboard", ROADMAP Phase 1.3)
> currently ships invented accuracy numbers. For a betting-adjacent product that's a **trust and
> regulatory liability**, and no upgrade in Tier 2 should be attempted before it's resolved.
> Item 3.1 below is the fix.

---

## 3. Tier 1 — High impact, low risk (additive, isolated)

These add capability without touching the money path or the existing data model.

### 3.1 Make the leaderboard real ⭐ *the flagship upgrade*

**Why:** it's the core monetized promise and currently the app's biggest credibility gap
(see 2.4). It's also the prerequisite for predictor profiles, expert follows (ROADMAP 4.3), and
any "we're accurate" marketing claim.

**Shape:**
1. **Schema (additive, `IF NOT EXISTS` like existing migrations):**
   `predictions` (id, match_id, sport, market, selection, confidence, odds, kickoff_at, created_by,
   published_at) and `prediction_results` (prediction_id, outcome `hit|miss|void`, settled_at,
   settled_by). The `prediction_results` row is the *only* thing that counts toward accuracy —
   predictions without a settled result are excluded from the denominator.
2. **Settlement job:** edge function + `pg_cron` (or a scheduled GitHub Action) that pulls final
   scores and writes outcomes. Reuse the existing normalizer layer — it already handles the
   provider shapes.
3. **Accuracy derivation:** a SQL view (`predictor_accuracy`) computing hit-rate from settled rows
   only. Leaderboard reads the view, never the client.
4. **Honesty guardrails:** enforce a minimum sample size before ranking (e.g. ≥ 20 settled
   predictions), display the sample count and the date range next to every accuracy figure, and
   show a "not enough data yet" state rather than a ranked list.
5. **Until it's real:** label the current mock clearly as sample/demo data. Given ROADMAP 3.2,
   don't rank invented predictors above real ones.

**Why it can't break anything:** new tables, a new view, a new edge function. `useLeaderboard`
keeps its exact return shape (`{ leaderboard, loading, error, refetch }`), so
`LeaderboardPage` and `PredictorProfile` don't change.

### 3.2 Real analytics — you currently cannot measure your own roadmap

**Evidence:** no `gtag`/Plausible/PostHog/Umami anywhere. The only "analytics" strings are prose on
marketing pages.

**Why it matters:** `ROADMAP.md` lists success metrics — *prediction card CTR, premium conversion
rate, DAU, feature adoption* — and **none of them are measurable today**. You are optimizing a
funnel you can't see. This is arguably the cheapest high-leverage change on this list.

**Pick:** a privacy-friendly, script-light option (Plausible/Umami/Fathom) fits the "professional
and classic" direction better than a heavy tag manager, and avoids a cookie banner for EU traffic.
PostHog if you want funnels + session replay + flags in one.

**Instrument the four that matter:** route views, prediction-card click, premium CTA click →
checkout start, checkout complete. Those four numbers make every future "upgrade" idea falsifiable.

**Why it can't break anything:** one `<script>`/provider in `index.html` or `AppProviders`; no
change to app logic. Keep it out of `src/` logic so tests stay hermetic.

### 3.3 Ship it as a PWA (offline shell + installable)

**Evidence:** no `manifest`, no service worker, no offline handling.

**Why:** this is a *live score* app — the archetypal thing users want on a home screen. A PWA gives
you install-without-an-app-store, a launch icon, and — most valuably — a **cached shell with
last-known scores**, so a flaky connection shows the last scores with a "last updated" stamp
instead of a blank page. That's the same failure mode the demo-data fallback exists to solve, but
it degrades far more gracefully.

**Shape:** `vite-plugin-pwa` with `registerType: 'autoUpdate'`, precache the shell, runtime-cache
score responses (`stale-while-revalidate`), never cache authenticated endpoints.

**Why it can't break anything:** opt-in plugin, offline behaviour is additive, and `autoUpdate`
avoids the classic "users stuck on a stale build" trap. Verify the service worker doesn't intercept
Supabase calls.

### 3.4 Supabase Realtime instead of polling — real "live", fewer API calls

**Evidence:** `ROADMAP.md` Phase 5.2 asks for exactly this ("Replace `ScoreSimulator` with WebSocket
or polling"). No `channel(`/`realtime` usage anywhere in `src/`.

**Why:** live scores are the product. Polling every 30 s is both slower than a real push and the
thing that burns your RapidAPI quota (the reason `API_RATE_LIMIT_FIX.md` exists and why demo
fallbacks dominate). Pushing DB changes means one upstream API call serves every connected user.

**Shape:** edge function writes scores to a `live_matches` table on its existing TTL schedule →
client subscribes to `postgres_changes` → polling stays as a fallback with backoff. Keep the
existing hook signatures.

**Why it can't break anything:** add the subscription *alongside* the current polling path behind a
flag (the app already has `VITE_ENABLE_*` flags), so you can A/B the two and roll back instantly.
RLS applies to Realtime, so read-only public tables only.

### 3.5 ⌘K command palette (search + jump)

**Evidence:** `cmdk` is already a dependency (1 importer — an unused-ish UI primitive), and
`useSportFilter` already drives `?q=` URL state.

**Why:** fast team/league/match lookup is what heavy sports users want, and it makes the app feel
like a real product rather than a page. Also a discovery surface for the SEO landing pages.

**Why it can't break anything:** self-contained component over data you already fetch; no route or
data changes.

### 3.6 Dynamic OG images for shared predictions (viral loop)

**Evidence:** you already have `predictionShare.ts`, `SharePredictionButton.tsx`, and
`predictionShare.test.ts` — sharing is built. But shared links resolve to the single static
`public/og-image.png` (**810 kB, 1424×752** — oversized for OG; crawlers prefer ~1200×630 and
under ~300 kB).

**Why:** a shared prediction that unfurls into a card showing the pick, the odds, and the
predictor's *real* accuracy is a marketing asset that compounds. This is the cheapest growth loop
available to you — and it's the natural companion to 3.1 (accuracy figures are what make the card
credible).

**Shape:** an edge function rendering per-prediction OG images (Satori/`@vercel/og`) wired to
`setPageMeta`, plus re-compress the static fallback.

**Why it can't break anything:** a new route on the edge function; the existing share flow and its
tests stay untouched.

### 3.7 `aria-live` score announcements (accessibility + correctness)

**Evidence:** `grep -rn "aria-live" src/` → **nothing**.

A live score app that silently mutates numbers is the textbook case for a polite live region —
screen-reader users currently get no indication a goal happened. Cheap to add, and it pairs
naturally with the existing in-app alerts engine (`deriveMatchAlerts`).

---

## 4. Tier 2 — Growth bets (do after Tier 1)

### 4.1 Scale the programmatic SEO landing pages

**Evidence:** you already have `seoPages.ts` (799 lines), `seoMeta.ts` (425 lines), a
`sitemapGenerator`, and 28 per-route Vercel rewrites including
`/premier-league-live-scores`, `/football-live-scores`, `/nba-scores`, `/mlb-scores`,
`/tennis-scores`. The infrastructure is done; only the inventory is small.

**Idea:** generate landing pages per league and (carefully) per big-club fixture, each backed by
**real** live data, standings and upcoming fixtures. This is the most direct path to organic
acquisition for a scores site.

**Guardrail:** thin/duplicated pages get penalized. Every page needs genuinely distinct content
(real standings, real form, real fixtures) and should be omitted from the sitemap until it has
that. Don't generate variations of the same empty page.

### 4.2 Finish alert delivery (email/push)

**Evidence:** ROADMAP 2.2 is half-done — in-app alerts (`deriveMatchAlerts`, `useMatchAlerts`,
`AlertsProvider`, `NotificationsPanel`) exist and are tested; delivery doesn't. The
`newsletter_subscribers` table and `subscribe-newsletter` / `send-contact-email` edge functions
establish the pattern.

**Why:** re-engagement is where retention comes from in sports apps — a "your team kicks off in
15 min" email converts far better than any in-app banner. It also gives the AlertsContext a real
purpose.

**Shape:** match-start + full-time digests by email first (reuse the Resend/email edge function
pattern), daily-not-momently, one-click unsubscribe. Push only after email proves out.

### 4.3 Onboarding that uses the personalization you already built

**Evidence:** `FavoriteTeamsContext`, `MyMatches`, the Favorites filter, and the Settings team
picker all exist and are tested — but personalization only works if a user discovers it.

**Why:** a 3-step first-run flow ("pick your sports → pick your teams → done") makes `MyMatches`
and the favorites sort immediately meaningful. It converts existing capability into visible value
with no new backend.

**Guardrail:** skippable, one-time, never blocks content. Store completion in
`user_preferences` (table exists).

### 4.4 Private leagues / friends leaderboards

Only once 3.1 makes accuracy real. Grouping turns a single-player leaderboard into a social loop,
which is the strongest retention mechanic available here. Depends entirely on 3.1.

### 4.5 Affiliate odds integration — the *safe* monetization step

ROADMAP 3.1 (betting integration) is gated on legal review, and rightly so. But there's a lower-risk
slice: **display** odds from an affiliate feed with clear affiliate disclosure, no bet slip, no
in-app wagering. Revenue without taking on bookmaker licensing exposure. Still needs a compliance
pass — but it's a much smaller one. Reuse the existing edge-proxy seam.

---

## 5. Tier 3 — Engineering hygiene (continuous, do alongside anything above)

| # | Item | Evidence | Effort |
|---|---|---|---|
| 5.1 | **Remove 10 unused deps** (MUI, icons, emotion, recharts, confetti, slick, react-dnd ×2, masonry) | 0 importers each | ~30 min |
| 5.2 | **Extend `manualChunks`** — split `@supabase/supabase-js` (219 kB), `react-router` (95 kB), `lucide-react` (40 kB), `date-fns` (20 kB) | measured above | ~1 h |
| 5.3 | **Split the monoliths** — `SureBets.tsx` (879 lines), `SlideResults.tsx` (815) | largest files | 1–2 d each |
| 5.4 | **Strip `console.*` from prod path** — 65 call sites | `grep -c` | ~2 h |
| 5.5 | **Replace 58 `any` casts** with the normalizers' real types | `grep -c` | 1–2 d |
| 5.6 | **Optimize `og-image.png`** — 810 kB / 1424×752 → ~1200×630, <300 kB | `file public/og-image.png` | ~30 min |
| 5.7 | **Reconcile doc drift** — docs say Netlify + "`.env` untracked"; reality is Vercel + **`.env` is tracked in git** | see below | ~1 h |

**On 5.7 — the `.env` situation is worth an explicit look.** `.gitignore` lists `.env` and the
README states "`.env` is no longer tracked (Phase 3)", but `git ls-files` shows `.env` **is tracked**
and committed. What's actually in it: a `VITE_PAYSTACK_PUBLIC_KEY` starting `pk_live_…`, the
Supabase project URL, and the anon key. Both the Paystack *public* key and the Supabase *anon* key
are designed to be public (they ship in the client bundle), so this isn't a live credential leak
today.

The real risk is the **landmine**: the file looks like the sanctioned place for local env vars, so
the next person to add `PAYSTACK_SECRET_KEY` or a service-role key will commit it automatically.
`git rm --cached .env` costs nothing and closes it. (`FUNCTION_SECRET_CHECKLIST.md` already flags
this class of issue.)

**Perf note on 5.2:** splitting chunks doesn't reduce total bytes, it improves *caching* and lets the
critical path load less. The bigger structural win is not shipping `motion` (97 kB) and
`@supabase/supabase-js` (219 kB) on the first paint of routes that don't need them. Worth profiling
before investing — and worth noting MUI being unused means it contributes **0 kB** to the bundle, so
removing it (5.1) is about install/audit hygiene, not bundle size. Don't expect a win there.

---

## 6. How to do any of this without breaking the app

The repo already has good instincts here — this just makes them explicit and enforceable.

**The safety ladder (in order):**

1. **Land CI first** (§2.3). `typecheck` + `test` + `build` + bundle-budget assertion on every PR.
   Everything below is much safer once this exists. *This is the single highest-leverage step.*
2. **Never modify money or auth without a test.** Tier 0 items 2.1/2.2 change how premium is
   granted — write the test (or a documented manual script against Paystack **test** keys) *before*
   changing the code.
3. **Additive-first schema.** Follow the existing `create table if not exists` / `if not exists`
   migration convention. Add columns and tables; never rewrite or drop one in the same PR that
   changes the code reading it.
4. **Feature-flag the risky ones.** The `VITE_ENABLE_*` pattern already exists — use it for Realtime
   (3.4) and any data-source swap, so rollback is an env change, not a redeploy.
5. **Preserve hook signatures.** Most consumers depend on a hook's shape, not its implementation.
   `useLeaderboard`, `useMatches`, `usePredictions` can all be rebuilt internally without touching
   a single component — that's what makes 3.1 and 3.4 low-risk.
6. **One idea per PR**, build green, tests added, `archive/` before permanent deletion (existing
   repo convention). Small diffs are reviewable diffs.
7. **Verify in a preview before merging** — the app has real external dependencies (Supabase,
   Paystack, RapidAPI), so "tests pass" ≠ "it works".
8. **Re-check the screenshots.** Phases 0–5 fixed a long list of invisible-text and hardcoded-color
   bugs; a token or theme change can silently reintroduce them.

**Definition of done for any upgrade:** build green · tests green and *added to* · no new
`console.*` · no new hardcoded hex · works with APIs down (demo fallback intact) · verified in
preview.

---

## 7. What NOT to do

- **Don't rewrite in Next.js.** The router, per-route SEO, code splitting and edge functions all
  work. A framework migration risks everything for marginal SSR gain — and the app is
  auth/widget-heavy, which is the worst fit for SSR.
- **Don't migrate off Supabase or Paystack.** Both are wired correctly; the bugs in §2 are
  *configuration* bugs, and a migration would carry them along plus add new ones.
- **Don't build betting/wagering features yet.** ROADMAP 3.1 says post-legal-review. §4.5 is the
  safe slice.
- **Don't rank fabricated predictions above real ones** — fix 2.4 / build 3.1 first.
- **Don't add features to `SureBets.tsx` / `SlideResults.tsx`** until they're split (5.3).
- **Don't tune the bundle by guesswork.** Measure first (the table in §1 is a starting point) —
  the unused MUI stack contributes 0 kB, and removing it won't move the number.

---

## 8. Suggested order

| Step | Work | Why now | Effort |
|---|---|---|---|
| 1 | ~~**CI** (§2.3)~~ ✅ done | Makes everything after it safe | 2 h |
| 2 | ~~**Error boundary** (§2.4)~~ ✅ done | Stops the worst user-visible failure | 3 h |
| 3 | ~~**Close the premium holes** (§2.1, §2.2)~~ ✅ done | It's live revenue | 1–2 d |
| 4 | **Analytics** (§3.2) | You can't evaluate steps 5+ without it | 4 h |
| 5 | **PWA + OG optimization** (§3.3, §3.6, 5.6) | Cheap, visible, no backend risk | 1–2 d |
| 6 | **Real leaderboard** (§3.1) | The flagship; unblocks 4.4 | 1–2 wk |
| 7 | **Realtime scores** (§3.4) | Fixes quota burn + the live feel | 3–5 d |
| 8 | **Tier 2 growth bets** | Now measurable and credible | ongoing |

Steps 1–3 are done. **Step 4 (analytics) is the natural next move** — nothing after it can be
evaluated without it. Follow `PREMIUM_SECURITY.md` §6 for the manual deploy steps the fixes
still require.

---

*Method note: every claim above was checked against the working tree — file:line references,
`grep` counts, and build output — rather than taken from the existing planning docs, several of
which are out of date (CI, `.env` tracking, Netlify vs Vercel). Re-verify before acting; line
numbers will drift.*
