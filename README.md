# ScoreHub — Live Score Dashboard

Real-time sports scores, predictions, results, sure bets, and premium insights across
football, basketball, soccer, baseball, and tennis — with Supabase auth, Paystack
payments, and live API data (with demo fallback).

> Status: **professional & classic upgrade in progress** — see `UPGRADE_PLAN.md`.
> Pre-upgrade snapshot tagged `pre-upgrade-audit` (commit `8b929ed`).

## Stack

- **Frontend:** Vite 6 · React 18 · TypeScript · Tailwind CSS 4 · shadcn-style UI components · react-router 7
- **Backend:** Supabase (auth, Postgres, edge functions) and a Vercel function for public ESPN highlights — the Express `server/` was retired in Phase 3
- **Payments:** Paystack (premium subscriptions)
- **Data:** RapidAPI sports feeds via Supabase edge-function proxy · demo fallback data

## Getting started

```bash
npm ci          # install dependencies (lockfile committed)
npm run dev     # start dev server → http://localhost:5173
npm run build   # production build → dist/
npm test        # unit tests (vitest)
npm run typecheck  # type-check src/ + utils/ (vite build does NOT do this)
```

## Vercel packaging

Keep API handlers in `api/` and API tests in `tests/api/`. Colocated tests can
be deployed as functions and exhaust Vercel Hobby's 12-function limit.
`npm run check:vercel` checks the limit and rejects API test files; it runs in
production builds and CI. The app currently has eight API entrypoints.

The build requires **no environment variables** (CI verifies this). Runtime config:

```bash
cp .env.example .env   # optional local runtime vars (see .env.example)
```

> **Security:** `.env` is no longer tracked (Phase 3). RapidAPI keys live only in the
> Supabase edge-function environment; the browser holds no API keys. If you ever committed
> real keys, **rotate them** in the provider dashboards.

## Base44 development preview

Run `docker compose -f docker-compose.base44.yml up -d` for a source-mounted Vite
server on port 3000. Dependencies are installed from the lockfile on startup.
The Compose service passes through `BASE44_PREVIEW_MODE` (never forces it on);
no application behavior currently depends on the flag, so leaving it unset
preserves normal behavior. No external credentials are needed for ESPN feeds.

`GET /api/matches/scoreboard?league=basketball/nba&dates=20261016` forwards only
validated scoreboard league paths and optional eight-digit dates to ESPN's fixed
host. The live and upcoming match clients use this same-origin route because
ESPN's CORS headers are not reliable across browser origins. Basketball stat
leaders come from `GET /api/leaders?league=nba&stat=points&limit=8`, and every
other ESPN read goes through the allowlisted `GET /api/espn` proxy (`site`, `web`
and `core` hosts). Both Vite and Vercel run the same handlers; scores, filtering,
polling and fallback rules are unchanged.

## Highlights feed

`GET /api/highlights/latest` serves published ESPN videos (newest first, no invented
clips). Vercel runs `api/highlights/latest.ts` in production; `npm run dev`
mounts the same handler in Vite, so the browser always uses a relative URL.
Responses include `success`, `highlights`, `source` (`espn` or `cached`), and
`fetchedAt`. The server caches successful feeds for five minutes; when ESPN is
unreachable it returns a labeled cached result or a 503 JSON response. The
homepage falls back to ESPN's public feed directly if this route is down.
Muted hover previews request playable media only on hover, not when listing clips.

`GET /api/matches/trending` serves the scrolling match ticker above the
homepage hero from ESPN scoreboards. "Trending" is a transparent editorial sort (in-play/close
scores, then near-term fixtures and recent results), **not** a viewer-count
metric. It refreshes every 30 seconds, uses a five-minute labeled stale cache
if ESPN is down, and returns an empty/503 JSON response instead of demo scores.
Vite mounts the same Vercel handler locally; the ticker may fall back to the
page's independently verified score feed, but never to seeded demo matches.
The CSS marquee repeats verified items to fill wide screens, pauses on hover/focus,
and stops for reduced-motion users. A short real feed still scrolls without gaps.

## Project structure

```
src/                    # live app (the only app tree)
  app/
    components/sports/  # layout + page sections (Header, LiveScores, Footer, …)
    components/ui/      # shadcn-style primitives
    pages/              # top-level pages
    context/            # auth (Supabase)
    data/               # types + demo fallback data
    hooks/              # data hooks
    services/           # API clients
    routes.tsx          # route table
api/highlights/latest.ts # Vercel function + Vite dev handler for public ESPN clips
api/matches/trending.ts  # Vercel function + Vite dev handler for ESPN scoreboards
supabase/functions/     # edge functions (API proxy, paystack webhook, contact email, …)
server/src/             # optional Express backend
public/                 # static assets + Netlify SPA fallback
archive/                # superseded code (see archive/README.md)
```

## Documentation

| Doc | Purpose |
|---|---|
| `UPGRADE_PLAN.md` | Master plan: audit findings, design direction, 6 upgrade phases, no-demolition contract |
| `UPGRADE_IDEAS.md` | Verified upgrade menu + known defects, with effort/risk per item |
| `PREMIUM_SECURITY.md` | How premium is granted, and the checklist to verify it — **read before touching payments** |
| `ROADMAP.md` | Product roadmap (post-upgrade features) |
| `CONTRIBUTING.md` | Dev workflow, conventions, branching |
| `guidelines/Guidelines.md` | Design-system rules for UI work |
| `PAYSTACK_*.md`, `CONTACT_FORM_*.md`, `API_RATE_LIMIT_FIX.md`, `FUNCTION_SECRET_CHECKLIST.md` | Operational runbooks |

## Security

- **Premium is server-authoritative.** The browser can *read* `user_plans` but never write it.
  A pass is granted only by the `verify-payment` edge function (or the Paystack webhook), which
  re-verifies the reference — amount, currency and ownership — against Paystack's API. Both
  paths go through `grant_premium_for_reference()`, which claims each reference atomically so a
  payment can never grant twice. See `PREMIUM_SECURITY.md`.
- **The webhook has no signature bypass.** It verifies HMAC-SHA512 and, in addition, checks the
  charged amount against the plan price. A test bypass exists for local development only and is
  off unless explicitly enabled by environment variable.
- **No provider keys reach the browser.** RapidAPI keys live in edge-function secrets; the
  Supabase anon key and Paystack *public* key are public by design. CI scans the built bundle
  for secret-like values and fails the build if any appear.
- ⚠️ **`.env` is still tracked in git** (despite `.gitignore`). It currently holds only
  public-by-design keys, but it is a trap for the next person who adds a real secret. Run
  `git rm --cached .env` once you have confirmed your Vercel/host env vars are set — and never
  put a secret key in a `VITE_*` variable.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request:
`npm ci` → `typecheck` → `test` → `build` → bundle budget + secret scan → dist asset checks.

`vite build` does **not** type-check, so run `npm run typecheck` locally too (or let CI do it).
The bundle budget (default 260 kB gzip for the largest chunk) and the secret scan live in
`scripts/check-bundle-budget.mjs` and can be run by hand after a build.
