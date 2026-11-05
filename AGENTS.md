# Base44 Dev Environment

## What this is
ScoreHub — a Vite 6 + React 18 + TypeScript frontend that talks to a remote Supabase backend. No local database or backend service runs in compose; the only container is the Vite dev server.

## Setup
- `docker compose -f docker-compose.base44.yml up -d` starts the app on host port 3000 (Vite dev server inside the container on 5173).
- Dependencies install on container startup via `npm ci` (uses `package-lock.json`, not pnpm despite the pnpm workspace file).
- The `.env` file at repo root already holds the public-by-design keys (Supabase URL, Supabase anon key, Paystack public key). Vite reads it automatically. No external secrets are required to boot — the app has demo fallback data.

## No external credentials needed to boot
- RapidAPI keys live only in Supabase edge-function environment, never in the browser.
- Supabase anon key and Paystack public key are public by design.
- The app boots and renders with demo data even if Supabase is unreachable.

## Verifying it works
- `curl -sf http://localhost:3000/` should return the ScoreHub HTML with Vite HMR client scripts.
- The container has a healthcheck that probes `http://localhost:5173/` inside the container.
- `npm run typecheck` — type-check (vite build does NOT type-check).
- `npm test` — unit tests (vitest).

## Vite config notes
- `vite.config.ts` already sets `host: '0.0.0.0'` and `allowedHosts: true` for sandbox preview compatibility.
- The config includes custom Vite plugins for local API routes, SEO prerendering, and sitemap generation.
- Scoreboards use `/api/matches/scoreboard?league=soccer/eng.1&dates=YYYYMMDD` (date optional); basketball pages also use `/api/matches/basketball`. Vite mounts the same handlers Vercel serves in production. Dev middleware must forward query parameters. Keep handler imports relative and free of frontend `@/` dependencies, because Vite loads them before its aliases are active.
- Previews hub and match-event resolution also use the scoreboard proxy; its optional validated `limit` preserves the hub's 100-event request. Loader errors mentioning `scoreboard.ts?league=...` indicate API requests fell through to Vite source transformation; check the running config/middleware before changing the handler.
- ESPN can return 400/404 without CORS headers for unsupported leagues. The scoreboard proxy treats those as empty boards while preserving outages as 503; match normalization and fallback policies stay in the client.
- Basketball page/hook tests must mock `basketballMatches`, not just `espnMatches`; scoreboard feed tests stub the same-origin endpoint.

## ESPN transport (consolidated)
- Every ESPN JSON read is same-origin: scoreboards via `/api/matches/scoreboard` (+ `/api/matches/basketball`), everything else via the allowlisted `/api/espn` proxy (`host=site|web|core`) built with `espnApiUrl` from `src/app/services/espnProxy.ts`. Direct provider calls can fail CORS even when shell `curl` requests succeed, so never fetch `*.espn.com` from browser code.
- The `core` host (`sports.core.api.espn.com`) serves league metadata, stat leaders and athlete names; its allowlist lives in `CORE_API_PATHS` in `api/espn.ts`. League metadata requires `/v2/sports/{sport}/leagues/{slug}` — the path without `/leagues/` returns 404.
- Basketball stat leaders (NBA/WNBA/NCAA) come from `/api/leaders?league=…&stat=…&limit=…` (`api/leaders/index.ts`), which reads ESPN's v3 leaders API server-side. When adding an API handler, mount it in `localApiRoutes` in `vite.config.ts` so dev matches the Vercel deployment.
- Prediction requests share in-flight calls and honour provider 429 cooldowns (see `fetchSupabaseApi`); an exhausted external quota still requires provider-side recovery.
- For transport changes, run `tests/api/espn.test.ts` plus the affected service tests, then open `/nba-scores` and verify both the match feed and the leaders-tab switching in a real browser. A successful `curl` alone does not prove browser CORS behaviour.

## Vercel function packaging
- Keep executable API entrypoints only in `api/`. Vercel can count colocated `.test.ts` files as Serverless Functions, exhausting the Hobby plan's 12-function limit.
- API tests live in `tests/api/` and are included in both Vitest discovery and `tsconfig.node.json`.
- Run `npm run check:vercel` before deployment. Production builds and CI run this guard automatically. Do not remove endpoint coverage or upgrade billing to work around deploying test files.
