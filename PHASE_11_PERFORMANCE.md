# Phase 11 — dashboard loading and bundle budgets

## Changes

- Split React/React DOM/router and Supabase into stable vendor chunks. Kept the
  framework together to avoid splitting its initialization across chunks.
- Keep Matchday's launcher, accessible dialog title, and exit eagerly available;
  load its grid, pagination, and feed-status content only after opening it.
- A loading fallback and local error boundary leave the dashboard and exit usable
  while optional content loads or fails. Closed Matchday boards no longer build
  their match maps or pagination on every feed update.
- `npm run build:check` builds a manifest and checks raw JS chunk budgets (500 kB
  per chunk, 160 kB for LiveScores). It also verifies MatchdayBoard is a dynamic
  entry, not statically reachable from the app entry or scoreboard chunk.
- CI runs this check in addition to the existing gzip budget, secret scan, and
  design-token checks. The Vite warning threshold has not been raised.

## Measured production builds

Decimal kB, as printed by Vite, with the same dependencies and build environment:

| Chunk | Before (raw / gzip) | After (raw / gzip) |
|---|---:|---:|
| App entry | 873.04 / 248.53 | 422.07 / 116.48 |
| LiveScores | 138.67 / 45.23 | 135.52 / 44.54 |
| Framework vendor | In app entry | 230.64 / 75.58 |
| Supabase vendor | In app entry | 219.42 / 57.01 |

The largest chunk is now under Vite's default 500 kB warning threshold. Vendor
splitting primarily enables independent caching; it does **not** halve the
first-load download. No load-time or Lighthouse speedup is claimed. Matchday's
optional chunk is deferred, rather than part of the eager scoreboard graph.

## Validation

- TypeScript checks passed.
- Full suite: 1,009 tests / 133 files passed after the split.
- Added two further loading/failure tests; both passed alongside the four existing
  Matchday tests.
- Production build and new budget/lazy-graph checks passed.
- Existing bundle/secret scan and design-token checks passed.
- Production-browser smoke testing was attempted but blocked: the Playwright
  Chromium download failed with a network/TLS connection error. Browser runtime
  and real-user performance measurements remain to be verified.

Run locally:

```sh
npm run typecheck
npm test
npm run build:check
node scripts/check-bundle-budget.mjs
node scripts/check-design-tokens.mjs
```
