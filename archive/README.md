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
| `matchcenter-classics-2026-09-18/` | The "classic" `HeroSection`/`LiveScores`/`Standings`/`MatchCard`/`PredictionDetailModal` + `usePredictions`/`useStandings` hooks. `/matches` now composes the maintained `components/sports/` sections instead; these had no remaining importers | 2026-09-18 | One release cycle after this commit |

> **Correction to the 2026-08-03 row.** `dead-components-2026-08-03/` claims "zero importers",
> but five of those files (`HeroSection`, `LiveScores`, `Standings`, `MatchCard`,
> `PredictionDetailModal`) were still live in `src/app/components/` and still imported by
> `MatchCenter.tsx` — the archival had copied them rather than removing the originals. That is
> why `/matches` stayed on the pre-token-sweep design while every other route was converted.
> The originals are now in `matchcenter-classics-2026-09-18/`.
>
> Note the two sets are **not** identical: the archived `MatchCard`/`PredictionDetailModal`
> carry the design-token fixes (`bg-surface`, `text-accent`) while the live copies that were
> removed still used raw hex (`bg-[#161b22]`, `text-[#00d4ff]`). If either component is ever
> needed again, start from the token-correct copies here.

> Note: the SPA fallback rule from the old `_redirects/main.tsx` (`/* → /index.html 200`)
> is preserved live in `public/_redirects`.
