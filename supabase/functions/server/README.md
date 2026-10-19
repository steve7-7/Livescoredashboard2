# `server` edge function — deployed-name caveat

**Read this before deploying or debugging.** This directory is named `server`, but every
route inside `index.tsx` is prefixed `/make-server-ed1dd9fb/…`:

```
app.get("/make-server-ed1dd9fb/health", …)
app.get("/make-server-ed1dd9fb/matches/live", …)
app.get("/make-server-ed1dd9fb/highlights/:matchId", …)
app.get("/make-server-ed1dd9fb/highlights", …)
…11 routes total
```

Supabase derives the invoked function name from the **directory name**, so:

| Deployed as | URL that works | Client call sites |
|---|---|---|
| `server` (plain `supabase functions deploy server`) | `…/functions/v1/server/make-server-ed1dd9fb/highlights` | **all 10 break** |
| `make-server-ed1dd9fb` (Figma Make's generated name) | `…/functions/v1/make-server-ed1dd9fb/highlights` | all 10 work |

Ten client call sites across six files assume the **second** form:

- `src/app/components/ApiStatus.tsx` — `/health`, `/test-api`, `/matches/live`, `/streams/live`, `/highlights`
- `src/app/components/HighlightViewer.tsx` — `/highlights/:matchId`
- `src/app/components/LiveStreamViewer.tsx` — `/stream/:matchSlug`
- `src/app/components/sports/FeaturedMatch.tsx` — `/match/:matchId`
- `src/app/components/sports/ScoreSimulator.ts` — `/matches/live`
- `src/app/components/sports/UpcomingMatchesHook.ts` — `/matches/upcoming`

If the function is deployed as `server`, **all ten 404** — highlights, streams, live scores,
featured match, and the API health panel. This fails quietly: `useNewsHook` has a
`status === 404` branch that returns without setting an error, so several sections simply
render demo data with no diagnostic.

## To resolve

Pick one and make it true:

1. **Deploy under the scaffold name** — keeps all ten call sites correct:
   ```bash
   supabase functions deploy make-server-ed1dd9fb --no-verify-jwt   # from this directory
   ```
2. **Rename this directory to `make-server-ed1dd9fb`** so the default `functions deploy`
   produces the URL the client expects.

Either way, verify with a live call — a 404 here looks identical to "no data today":

```bash
curl -s -H "Authorization: Bearer $ANON_KEY" \
  https://<project>.supabase.co/functions/v1/make-server-ed1dd9fb/health
```

## Secrets this function reads

Verified against `index.tsx`; line numbers are the `Deno.env.get` calls.

| Route | Env var | Line |
|---|---|---|
| `/health` | — (no key) | 44 |
| `/test-api` | `RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY` | 49 |
| `/matches/upcoming` | `RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY` | 58 |
| `/matches/live` | `RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY` | 154 |
| `/match/:matchId` | `RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY` | 233 |
| `/stream/:matchSlug` | `RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY` | 318 |
| `/streams/live` | `RAPIDAPI_ALLSPORTS_KEY` | 401 |
| `/highlights/:matchId` | `RAPIDAPI_LIVE_FOOTBALL_STREAMING_KEY` | 468 |
| `/highlights` (list) | `RAPIDAPI_FREE_FOOTBALL_HIGHLIGHTS_KEY`, falling back to `RAPIDAPI_FREE_FOOTBALL_API_DATA_HIGHLIGHTS_KEY` | 550 |
| `/standings/:leagueId` | `RAPIDAPI_FREE_FOOTBALL_STANDINGS_KEY` | 626 |
| `/event/:eventId` | `RAPIDAPI_FREE_FOOTBALL_EVENT_KEY` | 712 |

The list route accepts both spellings because the code and
`FUNCTION_SECRET_CHECKLIST.md` (line 71) disagree; either name will work.

> **Two near-identical names, different providers.** `/stream/:matchSlug` wants
> `RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY` while `/highlights/:matchId` wants
> `RAPIDAPI_LIVE_FOOTBALL_STREAMING_KEY`. They are easy to swap.

## Stream endpoint contract

`/streams/live` is the card-listing endpoint. It calls AllSports, unwraps the provider's
`events`/`response`/`data` envelope and always returns:

```json
{ "success": true, "matches": [], "count": 0 }
```

A card then calls `/stream/:matchSlug` for its selected match. That endpoint returns
`{ success: true, streamData, matchSlug }` when coverage exists. `streamData` may be a
plain URL or provider JSON containing an embed URL. Missing coverage, missing secrets,
upstream errors and malformed responses use non-200 statuses so the client can show the
right state instead of mistaking an error for an empty live feed.

### Coverage probe (client-side)

A healthy `/streams/live` is not proof of playable video: the provider can return 200
with dozens of live events while `/stream/:id` answers `{"url": ""}` for all of them
(lapsed plan, exhausted quota, upstream 500). Without a check the Watch page labels every
card "Watch" and every click lands on the off-air panel.

`src/app/services/streamCoverage.ts` samples up to three live matches — one per league
first — and calls `/stream/:id` for each:

| Probe result | UI |
| --- | --- |
| At least one playable URL | Cards keep Watch; probed matches that came back empty are marked preview |
| Every probe answered with no URL | Whole listing flips to video-unavailable; cards show the demo player |
| Network failure / timeout | `unknown` — nothing flips, because that is the viewer's connection |

The verdict is cached for 5 minutes and shared across mounts, so a page with 50 cards
costs at most three upstream calls. `unknown` is never cached. The Retry button forces a
fresh probe. Covered by `src/app/services/streamCoverage.test.ts` and
`src/app/hooks/useLiveStreams.test.tsx`.

> `FUNCTION_SECRET_CHECKLIST.md` proposes splitting these routes into dedicated functions
> (`match-highlights`, `highlights-list`, `live-matches`, `standings`, …). None of that
> exists yet, and its own instruction is *"Deploy functions before switching client
> callers."* If you do split them, update the ten call sites above in the same change.

## Error contract for `/matches/live` and `/matches/upcoming`

These two routes used to return `[]` with **HTTP 200** for every failure mode, so a
missing key, an exhausted quota, an upstream outage and a genuinely quiet day were
indistinguishable to the client. Worse, an upstream `429` never reached the browser,
which made the quota branch in `useMatches` unreachable dead code.

They now report real status codes:

| Cause | Status | Body |
| --- | --- | --- |
| Secret not set | `503` | `{ error, missing: "<SECRET_NAME>" }` |
| Upstream quota | `429` | `{ error, details, upstreamStatus: 429 }` |
| Any other upstream failure | upstream status | `{ error, details, upstreamStatus }` |
| Upstream returned non-JSON | `502` | `{ error, details }` |
| Threw in the handler | `500` | `{ error, details }` |
| Quiet day | `200` | `[]` |

`useMatches` maps these to three distinguishable UI states — quota (demo data plus a
quota notice), not-configured (demo data plus the secret name in the error), and quiet
day (empty list, no error). Covered by `src/app/hooks/useMatches.test.tsx`.

> **This is a deploy-order change.** Until `server` is redeployed, the live function
> still returns `[]` + 200 for everything, and the client will keep showing demo data
> with no error. The client tolerates both shapes, so deploying either side first is
> safe.
