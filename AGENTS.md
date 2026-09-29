# Base44 Dev Environment

## Overview
ScoreHub — a Vite 6 + React 18 + TypeScript frontend (live sports scores dashboard).
Backend is Supabase (auth, Postgres, edge functions); the app has demo fallback data
and boots without any external credentials.

## Running the app
```bash
docker compose -f docker-compose.base44.yml up -d
```
- Vite dev server on port 5173, mapped to host port 3000.
- `npm ci` runs on container startup before `npm run dev`.
- Source is bind-mounted; edits hot-reload via Vite HMR.
- `node_modules` lives in a named volume (not the bind mount).

## Key facts
- Supabase URL and anon key are **hardcoded** in `utils/supabase/info.tsx` — no
  env vars needed for the Supabase client to initialize.
- `.env` exists with empty VITE_ values; the app works without them (feature
  flags default off, Paystack key defaults to empty string).
- API routes (`/api/highlights/latest`, `/api/matches/trending`) are mounted
  in the Vite dev server via `vite.config.ts` `localApiRoutes()` plugin.
- Vite config already sets `server.host: '0.0.0.0'` and `allowedHosts: true`.
- No database or migrations to run — Supabase is remote.

## Verifying it works
- `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/` → 200
- Container healthcheck probes `http://localhost:5173/` via Node `fetch`.
