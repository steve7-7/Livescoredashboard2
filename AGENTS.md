# Development notes

- Browser ESPN scoreboard requests must go through `/api/scoreboard`; direct provider calls can fail CORS even when shell requests succeed. Vite mounts the same handler Vercel deploys, so add API handlers to `localApiRoutes` when introducing them.
- `vite build` does not type-check. Run `npm run typecheck` and targeted `npm test -- <paths>` inside the web Compose service.
- For scoreboard transport changes, test `api/scoreboard.test.ts` and `src/app/services/espnMatches.test.ts`, then open `/nba-scores` and verify both match-feed requests and leaders-tab switching. A successful curl alone does not prove browser CORS behavior.
