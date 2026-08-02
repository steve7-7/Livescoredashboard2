# Archive

Snapshots of superseded code, kept for one full release cycle before deletion
(per the migration rule in `UPGRADE_PLAN.md` §6). **Nothing in `src/`, `server/`,
`supabase/`, or the build depends on anything in this folder.**

| Folder | Contents | Archived | Can delete after |
|---|---|---|---|
| `Livescoredashboard-2026-08-03/` | Older duplicate app bundle (118 files) — snapshot of a previous version of the app, incl. `netlify.toml`, `netlify/functions/server.js`, `src/imports/` | 2026-08-03 | One release cycle after Phase 5 lands |
| `root-strays-2026-08-03/` | Orphaned root-level components/utilities (`DashboardHome.tsx`, `apiClient.ts`, `_redirects/main.tsx`, …) never imported by the live app | 2026-08-03 | One release cycle after this commit |
| `server-stale-2026-08-03/` | Superseded Express entry (`index.ts`) + duplicate route (`routes/betigolo-history.ts`); canonical copy lives in `server/src/` | 2026-08-03 | One release cycle after this commit |
| `dead-components-2026-08-03/` | 13 dead frontend components (old LiveScores/MatchCard/LiveStreams/HighlightViewer/PredictionBadge/…) — zero importers (Phase 1) | 2026-08-03 | One release cycle after Phase 1 |
| `server-2026-08-03/` | Entire Express backend (`server/`) — retired in Phase 3; its only route (`/api/betigolo/history`) is served by the `rapidapi` Supabase edge function (`service=betigoloHistory`), which the client already uses | 2026-08-03 | One release cycle after this commit |
| `dead-services-2026-08-03/` | `apiClient.ts` (public-CORS-proxy `corsFetch`) — retired in Phase 3; all API calls now route through Supabase edge functions with server-side keys | 2026-08-03 | One release cycle after this commit |

> Note: the SPA fallback rule from the old `_redirects/main.tsx` (`/* → /index.html 200`)
> is preserved live in `public/_redirects`.
