# Development notes

- Browser ESPN scoreboard requests use `/api/scoreboard`; other ESPN JSON feeds use `fetchEspn` through `/api/espn`. Direct provider calls can fail CORS even when shell requests succeed. Vite mounts the same handlers Vercel deploys, so add API handlers to `localApiRoutes` when introducing them.
- Core ESPN league metadata requires `/v2/sports/{sport}/leagues/{slug}` (the path without `/leagues/` returns 404). Prediction requests share in-flight calls and honor provider 429 cooldowns; an exhausted external quota still requires provider-side recovery.
- `vite build` does not type-check. Run `npm run typecheck` and targeted `npm test -- <paths>` inside the web Compose service.
- For scoreboard transport changes, test `api/scoreboard.test.ts` and `src/app/services/espnMatches.test.ts`, then open `/nba-scores` and verify both match-feed requests and leaders-tab switching. A successful curl alone does not prove browser CORS behavior.
