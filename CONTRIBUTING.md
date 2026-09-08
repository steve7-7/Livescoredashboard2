# Contributing to ScoreHub

Thanks for helping make ScoreHub more professional! Read this before touching the codebase.

## The no-demolition contract

We upgrade incrementally — **never by rewriting what works**. Every user-facing feature
(live scores, predictions, results, sure bets, leaderboard, premium, auth, settings) survives
every change. The full contract is in `UPGRADE_PLAN.md` §6. If a change threatens one of
those features, stop and reassess.

## Repo layout

```
src/                    # Live Vite + React app (single app tree — the ONLY app tree)
  main.tsx              # entry (renders App)
  app/
    App.tsx             # providers + layout
    routes.tsx          # react-router route table (single source of truth for routes)
    components/
      sports/           # page sections & layout chrome (Header, LiveScores, Footer, …)
      predictions/      # prediction card components
      ui/               # shadcn-style primitives (Button, Card, Badge, …)
      figma/            # fallback utilities
    pages/              # top-level pages (PredictionsList, PremiumUpgrade, info pages, …)
    context/            # AuthContext (Supabase auth + plans)
    data/               # types + fallback demo data (sportsData.ts, mockData.ts)
    hooks/              # data hooks (useMatches, useStandings, usePredictions, …)
    services/           # API clients (supabaseApi, footballApi, betigoloApi, allSportsApi)
    utils/              # SEO meta, sitemap generator
supabase/functions/     # edge functions (rapidapi proxy, paystack-webhook, …) — the ONLY backend
public/                 # static assets (robots.txt, sitemap.xml, _redirects)
archive/                # superseded code, kept one release cycle (see archive/README.md)
```

## Getting started

```bash
npm ci                  # install (root app; lockfile committed)
npm run dev             # dev server (default http://localhost:5173)
npm run build           # production build -> dist/
npm test                # unit tests (vitest)
npm run typecheck       # type-check src/ + utils/ and vite.config.ts
```

The build **must not depend on `.env`** — CI builds with no environment variables.

## Type checking

`npm run typecheck` runs `tsc --noEmit` over two projects:

| Config | Covers | Notes |
|---|---|---|
| `tsconfig.json` | `src/`, `utils/` | app tree, DOM libs, `@/*` → `./src/*` |
| `tsconfig.node.json` | `vite.config.ts` | Node libs — kept separate so `path`/`fs`/`__dirname` resolve |

`supabase/` (Deno edge functions), `archive/` and `scripts/` are excluded on purpose — they
run under different runtimes and would need their own configs.

**Run it before pushing.** `vite build` uses esbuild, which strips types without checking
them, so type errors otherwise ship silently. That is how two interfaces both named
`Prediction` in `data/mockData.ts` went unnoticed: TypeScript merged them, and every use of
the name became an error nobody ever saw.

Strictness is deliberately **off** (`"strict": false`). The repo had no typecheck at all, so
enabling it in one step buries the useful errors in implicit-any noise. Tighten it one flag
at a time — `noImplicitAny` is the natural next step — and fix what surfaces in the same PR.

## Continuous integration

> **Status: pending.** The workflow below is written and verified locally but is **not yet
> committed** — the GitHub App used for automation lacks the `workflows` permission, so
> pushing `.github/workflows/ci.yml` is refused. Grant that permission (repo → Settings →
> GitHub Apps, or the app's installation settings) and the file can be added as-is. Until
> then, run the same four commands yourself before pushing.

`.github/workflows/ci.yml` runs on every push to `main` and on every pull request. It is the
same four commands you run locally, in the same order:

```
npm ci  →  npm run typecheck  →  npm test  →  rm -f .env && npm run build
```

Notes on two of those steps:

- **`npm ci`, not `npm install`.** The lockfile is committed; CI must not resolve a different
  dependency tree than local dev.
- **The build step deletes `.env` first.** `.env` is currently tracked in git, so a plain
  checkout *does* contain real credentials — deleting it is what actually verifies the
  documented "build requires no environment variables" contract, instead of passing because
  keys happened to be present. If you untrack `.env` (`git rm --cached .env`), that `rm`
  becomes a no-op and the guarantee still holds.

A push to the same branch cancels any in-flight run of it. `dist/` is uploaded as a
7-day artifact. There is no lint step — no linter is configured yet.
Never introduce a build-time dependency on local secrets.

## Conventions

- **Imports:** use the `@/` alias for `src/` (`@/app/components/ui/Button`). No relative
  paths that escape the current folder.
- **Colors & design tokens:** never hardcode hex/rgb in components. Use the CSS variables
  in `src/styles/theme.css` (via `bg-background`, `text-foreground`, `border-border`, etc.)
  or Tailwind's neutral palette. Design rules: see `guidelines/Guidelines.md`.
- **Components:** extend the shadcn-style primitives in `src/app/components/ui/`; build
  page sections out of them. Keep files small; extract helpers into their own files.
- **No developer-facing UI in production.** Debug affordances (data-source badges, webhook
  simulators) belong in `import.meta.env.DEV` blocks or behind Settings, never on the main
  nav in production builds.
- **No `console.log` in data paths** (e.g. the score mapping shims) — remove before committing.
- **Secrets:** never commit keys. `.env` is gitignored (it was removed from tracking in
  Phase 3 — **rotate any keys that were ever committed**). `VITE_*` vars ship to the browser
  and must be public-safe (e.g. `VITE_PAYSTACK_PUBLIC_KEY`); secret keys (RapidAPI) live only
  in Supabase edge-function env vars (`RAPIDAPI_*`) and are read server-side. The browser
  never holds an API key and never talks to third-party CORS proxies.
- **Dead code:** move it to `archive/<name>-<date>/` instead of deleting outright; remove
  from git only after one full release cycle. Never leave orphaned files at the repo root.
- **Duplication:** there is exactly one app tree (`src/`), one backend (Supabase edge
  functions — the Express `server/` was retired in Phase 3), one route table
  (`src/app/routes.tsx`). If you find a duplicate, archive the stale copy.

## Branching & PRs

- Work happens on `arena/*` branches and lands on `main` via pull request.
- CI runs `npm ci && npm run build` (frontend) and `npm run build` (server) on every PR —
  keep it green.
- UI changes: include before/after screenshots in the PR description.
- Each phase of `UPGRADE_PLAN.md` lands as its own PR with its acceptance criteria met.

## Docs map

- `UPGRADE_PLAN.md` — the master upgrade plan (phases, no-demolition contract, risks).
- `ROADMAP.md` — product roadmap (features after the upgrade).
- `guidelines/Guidelines.md` — design-system rules for AI/manual edits.
- `archive/README.md` — what is archived and when it can be deleted.
- `*.md` at root (PAYSTACK_*, CONTACT_FORM_*, API_RATE_LIMIT_FIX.md, …) — operational runbooks.

## Backup

The pre-upgrade snapshot is tagged `pre-upgrade-audit` (commit `8b929ed`). If you need to
restore the original tree: `git checkout pre-upgrade-audit`.
