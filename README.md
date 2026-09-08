# ScoreHub — Live Score Dashboard

Real-time sports scores, predictions, results, sure bets, and premium insights across
football, basketball, soccer, baseball, and tennis — with Supabase auth, Paystack
payments, and live API data (with demo fallback).

> Status: **professional & classic upgrade in progress** — see `UPGRADE_PLAN.md`.
> Pre-upgrade snapshot tagged `pre-upgrade-audit` (commit `8b929ed`).

## Stack

- **Frontend:** Vite 6 · React 18 · TypeScript · Tailwind CSS 4 · shadcn-style UI components · react-router 7
- **Backend:** Supabase (auth, Postgres, edge functions) — the Express `server/` was retired in Phase 3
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

The build requires **no environment variables** (CI verifies this). Runtime config:

```bash
cp .env.example .env   # optional local runtime vars (see .env.example)
```

> **Security:** `.env` is no longer tracked (Phase 3). RapidAPI keys live only in the
> Supabase edge-function environment; the browser holds no API keys. If you ever committed
> real keys, **rotate them** in the provider dashboards.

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
supabase/functions/     # edge functions (API proxy, paystack webhook, contact email, …)
server/src/             # optional Express backend
public/                 # static assets + Netlify SPA fallback
archive/                # superseded code (see archive/README.md)
```

## Documentation

| Doc | Purpose |
|---|---|
| `UPGRADE_PLAN.md` | Master plan: audit findings, design direction, 6 upgrade phases, no-demolition contract |
| `ROADMAP.md` | Product roadmap (post-upgrade features) |
| `CONTRIBUTING.md` | Dev workflow, conventions, branching |
| `guidelines/Guidelines.md` | Design-system rules for UI work |
| `PAYSTACK_*.md`, `CONTACT_FORM_*.md`, `API_RATE_LIMIT_FIX.md`, `FUNCTION_SECRET_CHECKLIST.md` | Operational runbooks |
