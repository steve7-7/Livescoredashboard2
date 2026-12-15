# SportSRC V1: isolated non-football broadcasts

## Scope

Non-football broadcast listings and detail pages use the keyless V1 endpoint already consumed by `/broadcasts`, the homepage broadcast strip and NBA/NFL video widgets. This change strengthens that path; it does not replace scoreboards with broadcast data or modify the V3 edge function, its allowlist, secret, authentication, deployment, or football routing/fallback.

The Broadcasts category selector exposes the provider catalog with its shipped fallback: basketball, American football, hockey, baseball, motor sports, fight, tennis, rugby, golf, cricket, AFL, darts, billiards and other. Football remains on its existing proxy route. The homepage strip keeps its existing six-sport selection; it does not issue fourteen additional requests per refresh.

## Implementation

- Non-football listing reads go directly to `https://api.sportsrc.org/?data=matches&category=...`, with no provider secret or proxy authentication.
- A per-category raw-response cache is reused across live/upcoming views and matchdays. Concurrent non-cancellable reads for the same category share one request. Failed requests are not cached. Explicit `maxAgeMs: 0` forces a new read unless an identical read is already in flight.
- Requests with a caller-owned abort signal remain independent so cancelling one subscriber cannot cancel another. These can still reuse a completed raw cache entry.
- Every raw-cache read normalizes against the current clock, then applies status/date filters. Cached bytes do not freeze a live fixture's inferred state indefinitely.
- Rows labelled as another category, or with no category (which the generic legacy normalizer otherwise defaults to football), are excluded from non-football listings. No football match is silently relabelled as basketball or tennis.
- Channels and named events without two teams remain supported. No fake teams, scores or fixtures are added. V1 statuses remain kickoff-time estimates, not verified live-score telemetry; channel availability is not proof of playable video.
- Non-football V1 detail cache keys include sport as well as source/ID, preventing identical IDs in different categories from returning the wrong feeds. Explicitly mismatched detail categories are rejected. Football detail keys/requests are unchanged.
- Cache clearing also clears the non-football raw/pending maps. Already-running shared reads cannot repopulate the raw cache after clearing unless they are still the current pending entry.

## Regression coverage

`src/app/services/sportSrcV1Sports.test.ts` covers every non-football fallback category, shared reads, mixed-category rejection, failure recovery, channels, inferred status transitions, detail-cache collisions and mismatched detail categories. Existing service and edge-function tests continue covering football routing, authentication, fallback, date handling and proxy behavior.

This is a frontend service change only. No provider key, paid jackpot API, database mutation or edge deployment is required. The prior public check established catalog/listing availability, not end-to-end player availability or freshness guarantees. Local tests use mocked transport; no new live provider request is made by the tests.

Validation: **2,961 tests / 281 files passed**, including 19 new non-football V1 regressions. Typecheck, production build, environment contract, NBA/NFL/team/Free Money SEO checks, bundle budget/secret scan, design tokens and diff checks passed. Existing matchday mocks now explicitly identify basketball rows; ticker refresh assertions verify one shared request per refresh rather than two. No V3 function, `/streams` implementation, credentials or database state was changed, and no deployment/commit/push was performed.

## Click-to-start player and match thumbnails

Clicking a non-decorative **V1 non-football** `PlayCard` now carries a route-bound playback intent in React Router state. After the selected match's own detail response is ready, the match page selects its first announced feed and mounts exactly one iframe. Card grids and decorative ticker copies never load players or fetch detail merely to decorate thumbnails. Direct cold links still use the existing Watch now action. Football (including V1 fallback) and V2-labelled/V3-proxied links do not opt into this behavior.

Playback intent must match source, sport and provider ID; the returned match metadata must also match before automatic selection. Missing feeds or incomplete match metadata retain manual/empty-state behavior. Selection is scoped to the current route so another fixture cannot briefly inherit the previous player's iframe. Language/feed switching remains manual after the initial selection.

The iframe keeps the exact provider-supplied URL and existing autoplay/fullscreen permissions. No guessed `autoplay`/`mute` query parameters are appended and no browser policy is bypassed. Browser/provider rules may still require pressing Play inside the iframe, particularly for sound; a visible note explains this. Mounting the player is not proof that a cross-origin player is playing successfully, and provider ads remain outside this application's control.

Cards retain real provider `poster` artwork and composed crest/channel fallbacks. A failed poster no longer permanently suppresses a different poster URL on the same artwork component. No screenshot scraping, fake thumbnail generation or live-video preview downloads are introduced. Match artwork is not represented as a live stream screenshot.

Click-to-start validation: **2,969 tests across 281 files passed**, including real card-navigation intent, cold-link/manual football regression, mismatched intent, empty feeds, manual language switching, pending next-fixture isolation and poster recovery. Typecheck, production build, environment contract, all four SEO gates, bundle budget/secret scan, design tokens and diff checks passed. These are local/mock-backed checks, not proof of cross-origin player autoplay. No commit, push, deployment or V3/edge mutation occurred.

### Follow-up: V3-backed football card playback enabled

The user subsequently approved the same click-to-start behavior for V3-backed football. `PlayCard` now also sends route-bound playback intent for `source: 'v2', sport: 'football'` (the existing compatibility labels for V3-proxied data). The match page verifies that returned match ID, sport and source match the selected route, then selects the first available feed. Thus the earlier V1-only playback scope above is superseded for V3-backed football cards.

This is strictly a frontend selection change: the V3 edge code, secret name, authentication, caching, football routing and original provider embed URLs remain unchanged. V1 football fallback links still use manual playback. Cold football deep links remain manual; no grid player/preload or automatic listing fetch was added. Empty feeds or mismatched source/identity never start an automatic player. Provider/browser restrictions on video and sound still apply and are explained next to the player. Poster/crest fallback behavior is unchanged in this follow-up.

## Broadcast play-card information hierarchy

The user approved adapting the reviewed schedule-site information hierarchy without copying branding or changing card dimensions. `PlayCard` now has a bounded status/sport rail, using the existing sport emoji mapping, and a readable competition/kickoff overlay. Real team names remain below the artwork with full-name tooltips, and round text takes less of their horizontal space. The generic `Broadcasts` league placeholder is suppressed; grouped grids still suppress repeated league names. Finished cards explicitly say Ended.

Artwork remains 16:9, team-name footer padding/type sizes remain unchanged, and the existing responsive grid, compact upcoming rows and player/feed layout are retained. New overlay colors use existing theme tokens rather than hard-coded brand colors. Provider posters/crest fallbacks, decorative ticker copies, route-bound click-to-start behavior and the single selected iframe remain intact. No feed-count, TV-channel, HD or rights badge is invented from listing data, and no new provider fetch or preload is added.

Card hierarchy validation: **2,977 tests / 281 files passed**, plus typecheck, production build/function/chunk budgets, environment contract, all four SEO gates, bundle secret scan, design tokens and diff checks. The homepage ticker's existing no-invented-clock assertions remain intact; its pill selector now targets the theme token class rather than the replaced hard-coded red class. This is local/mock-backed validation, not a pixel-perfect browser or third-party video playback audit. No V3 function change, provider request, commit, push or deployment occurred.

## SportSRC V3.5 (live 9 Dec 2026): signed links and locked competitions

The provider's V3.5 release changed the **football/V3-proxied path only**; the
keyless V1 endpoint described above for the fourteen other sports is untouched
and keeps its existing listing/detail behaviour.

### What changed upstream

- `sources[].embedUrl` is a signed link that must be **opened within ~5 minutes**
  (`sources[].expiresAt`, unix seconds). Once the player has rendered it keeps
  playing for hours. The release notes ask clients to request `detail` when the
  viewer presses play and never store/cache the URL past `expiresAt`.
- The iframe must **not** carry a `sandbox` attribute (the player refuses a
  sandboxed frame) and must keep sending a `Referer`.
- New additive fields: per-feed `expiresAt`, per-row `has_stream`, row
  `score.display`, and league-level `locked` plus top-level `locked_leagues` /
  `locked_matches`. `locked` is emitted only when true; absent means playable.
- On the configured key (FREE plan, football only) a league outside the 20 free
  competitions arrives with `league.locked: true`, the full fixture/score/status
  intact, and every source as `embedUrl: ""` with no `expiresAt`.

### Implementation

- **Edge function `sportsrc`** (`supabase/functions/sportsrc/index.ts`):
  - A cached `detail` carrying signed links is served only while its earliest
    `expiresAt` is at least 60 s away; otherwise it is refetched. It is never
    stored by a shared cache (`Cache-Control: no-store`), and a fresh response
    whose ticket is already nearly expired is not cached.
  - Locked fixtures pass through untouched so the page can show the real
    fixture alongside the lock state. Upstream 403s surface the provider's own
    `message` in `details` so a plan limit is not mistaken for a bad key.
- **Service** (`src/app/services/sportSrcStreams.ts`): carries `locked` on the
  league, `expiresAt` (epoch ms) on the feed and `locked` on the detail; reads
  `score.current` with a `score.display` fallback (never inventing 0-0 from
  `"- - -"`); `isEmbedOpenable`; the detail cache refuses entries whose ticket
  has entered the 60 s safety margin; locked details are marked `locked` instead
  of becoming an empty feed list.
- **UI**: `PlayCard`, `BroadcastsPage` compact rows and `BroadcastMatchPage`
  render locked fixtures with a real score and a "not available on this plan"
  state (no play affordance, no "no feeds" misdiagnosis). Nothing is filtered
  out with `?locked=0`. `BroadcastMatchPage` refreshes a stale ticket when the
  viewer presses play, keeps the iframe without `sandbox`, and drops the "open
  in new tab" link (the provider refuses a top-level open).

Validation is local/mock-backed (Vitest) plus live probes against the deployed
proxy; it is not a cross-origin playback audit. `sportsrc` is deployed; the
branch is pushed.
