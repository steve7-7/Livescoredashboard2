# Optional ESPN → Supabase match-summary cache

## Scope and rollout status
Database migration **applied live** on 2026-11-07 to Live Score Dashboard
(`vgofxfjbcaplgrhodxmn`), recorded as
`20261107003803_espn_match_summary_cache`. Post-migration checks confirmed RLS,
zero cache rows, no anonymous/authenticated table or RPC access, service-role
CRUD/RPC access, and invoker-security on the save function. No service credentials were read or
changed during migration. No scheduled job was enabled. See the application rollout record below for deployment status.
Existing payment, Premium, referral, profile and streaming tables and permissions
are untouched.

The local migration filename remains `20261107100000_espn_match_summary_cache.sql`;
its SQL is already applied under the live version above. Do **not** replay it on
this project merely because the timestamps differ; reconcile migration history
before any future automated migration push.

This first phase covers verified basketball/NFL-family **match summaries** only.
The existing `/api/espn` summary routes, server-rendered match pages and PNG
previews use the same cache service. Scoreboards, news, standings, other sports,
SportSRC video playback and the current ESPN-scoreboard match sitemap retain
existing behavior. This does not add historical sitemap discovery or an ESPN
licence; review provider usage/caching terms before enabling.

## Request flow
1. Validate the fixed scope/league/event-ID allowlist.
2. If enabled, read a service-only Supabase row for that exact identity.
3. Revalidate payload event/competition IDs, league, distinct team identities,
   timestamps and TTL bounds on **every read**. A database row is not proof by
   itself. Fresh valid rows avoid an upstream request.
4. Fetch the fixed ESPN summary URL on a miss/expiry (preserving the proxy’s
   allowlisted `site` / `web` host choice). Accept only a bounded,
   identity-verified response. Invalid responses never overwrite good cache data.
5. Write through the service-only monotonic RPC: older responses cannot overwrite
   a newer snapshot. Cache read/write failures do not prevent fresh ESPN reads.
6. A network error, 429 or provider 5xx may use a still-eligible old snapshot.
   HTTP 400/404 and identity mismatches invalidate rather than resurrect it.
   No snapshot or an expired stale limit yields retryable unavailability.

Requests for one identity coalesce inside a server instance. This is **request-
driven caching**, not background polling, a distributed lock or a refresh SLA.
There are no cron invocations or automatic charges. Idle fixtures are not fetched.

| Provider state | Fresh lifetime | Maximum snapshot age for stale fallback |
| --- | --- | --- |
| Live/unknown/delayed/postponed | 30 seconds | 5 minutes |
| Upcoming | 5 minutes | 6 hours |
| Final | 24 hours | 30 days |

Postponed/suspended/delayed states never receive the long final lifetime merely
because the provider labels them `post`. Records are retained until operational
cleanup; age limits prevent serving expired rows even before deletion. Retention
cleanup and capacity alerts should be scheduled separately after review.

## Freshness and indexing
Summary JSON keeps the existing ESPN response shape with an additional
`_scorehubCache` object (`state`, `source`, `fetchedAt`, `freshUntil`). HTTP exposes
`X-ScoreHub-Data-State`, `X-ScoreHub-Data-Source`, and `X-ScoreHub-Fetched-At`.
The browser does not put stale replies into its normal detail cache and caps
fresh entries by the server freshness deadline.

Fresh snapshots show a last-verified timestamp. Stale snapshots show cached scores
and a clear last-verified timestamp, never a current-live badge. They have
`noindex, follow`, omit `SportsEvent`, retain the named canonical and use
`Cache-Control: no-store`. A Refresh match data button retries verification.
Stale preview-image requests return retryable 503 rather than generating a live
sharing card. Successful CDN cache lifetimes cannot exceed remaining freshness;
there is no unlabelled summary stale-while-revalidate window. Freshly verified
responses restore normal metadata on subsequent requests.

Match HTML replaces the root contents of both empty development shells and
nested production home prerenders, preserving original application scripts.
This ensures the visible snapshot agrees with its match metadata and warnings.

## Database and configuration
Migration: `supabase/migrations/20261107100000_espn_match_summary_cache.sql`.
It adds only `espn_match_cache` and `save_espn_match_snapshot`. The table has RLS,
no browser grants/policies, composite identity, payload-size/identity checks,
expiry bounds and a retention index. RPC execution is service-role-only and
invoker-security; it does not expose a public verification or refresh endpoint.
The server independently enforces stricter payload validation before storing and
before serving. Public users read approved sports data via the existing server
handlers, not directly from the table.

For a new environment, apply the migration after review. On the live project
above it is already applied. Enabling application caching still requires
**server-only Vercel/Node** vars:
- `ESPN_MATCH_CACHE_ENABLED=true` (default false)
- `SUPABASE_URL` (HTTPS project origin under `supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY` (never `VITE_`, never Git/browser/logs/chat)

Supabase edge secrets do not automatically configure Vercel. No key should be
copied into the browser's public project configuration. With flag/key/URL missing
or invalid, the optional cache is disabled and verified ESPN fetching still
works. With a missing migration or database outage, fresh ESPN data remains
available; cached fallback is naturally unavailable if its read failed.

### Deployment checks
- Run database tests against the migration and review RLS/function grants.
- Deploy frontend and handlers together; check a known supported fixture twice.
- Expect source `espn` on a miss, then `supabase` during the fresh window.
- Verify no browser can read/write the table or invoke the save RPC.
- Simulate a provider outage in staging; confirm timestamped stale/noindex output,
  no live image generation, and 503 when the stale limit expires.
- Monitor table size, provider response errors, latency and service-only access;
  implement reviewed cleanup for `stale_until < now()` rather than infinite growth.
- To disable, set the flag false. Do not delete records or change other schemas.

Tests use mocks/PGlite and do not establish live ESPN availability, Supabase
connectivity, Google indexing, provider permission, or production operation.

## Application rollout record — 2026-11-07

- Summary-cache implementation and fixes pushed on
  `arena/289c0cea-livescoredashboard2`; no PR merge performed.
- Existing production `SUPABASE_URL` was checked against this project. The
  existing sensitive service-role key was reused without decrypting or copying it.
- Fixed a clean-checkout test dependency on generated `dist` files and Vercel's
  `includeFiles` schema (one brace-glob string, not an array). Added packaging guards.
- The first production attempt built but live checks returned function-startup
  500s. The flag was disabled and the previous production commit `c3e1e208` was
  redeployed as `dpl_HhTv2kRjbui82pzeQThmKaDKYYDP` (READY/PROMOTED). A fresh public
  summary request returned ESPN JSON after recovery. Repeated identical fetch-tool
  URLs can return tool-cached responses; use distinct valid requests for smoke checks.
- Reproduced missing-extension ESM resolution failure in native Node, outside
  Vite. Added explicit `.js` imports across the server dependency graph and a
  transpile-and-import subprocess regression test (failed before, passed after).
- Corrected commit `642e64df445cf3c27645dd81ed0fccb03fcab09a`: 2,885 tests across
  272 files and all local gates passed. GitHub CI run `42323167850` passed,
  including secret scan and design-token integrity.
- Corrected production attempt: `dpl_SKACxRqx7K5PQcJCwSQ4HTph2mtZ`, with the
  production-only flag enabled; Vercel reports READY/PROMOTED with eight functions.
  Public NBA event `401909287` returned fresh `source: espn`, followed by fresh
  `source: supabase` with the same `2026-11-07T01:23:22.620Z` fetched-at time.
  SQL confirmed the matching row (317,071 bytes in JSONB text), 30-second fresh
  window and five-minute stale bound. The public match page loaded with the
  fixture title, statistics and last-verified timestamp.
- A live PNG request did not pass the fetch-tool smoke check (reported HTTP 500).
  Direct sandbox curl could not establish TLS to the public domain. Live image
  output is therefore **not verified**; inspect authenticated Vercel runtime logs
  and validate the native rasterizer/art/font packaging before calling that path
  production-ready. Do not disable deployment protection or expose credentials
  to work around the protected deployment URL. NFL-specific live smoke checks
  and staging outage simulation also remain outstanding.
- Schedules, standings, teams, news, leaders and scoreboards have **not** been
  added to this database cache. Expansion remains gated on summary verification.

Production was deployed from the exact tested branch commit, without merging
`main`. A future production release must include these fixes to retain the cache.

## Preview / NFL follow-up

- Live NFL event `401873037` (Baltimore Ravens / Jacksonville Jaguars) returned
  fresh `source: espn`, then fresh `source: supabase`. SQL confirmed its row at
  `2026-11-07T01:26:54.343Z`, with a 24-hour fresh deadline, 30-day stale bound
  and 628,470-byte JSONB representation. Text-fetch captures of the browser page
  still showed its loading state; that capture does not establish completed UI
  hydration or raw SSR headers.
- The text fetcher's PNG error also occurs for an ordinary ESPN logo. The earlier
  HTTP-500 smoke result is inconclusive for the actual binary image endpoint.
- A local `@vercel/node` packaging exercise traced 97 files, including the app
  shell, theme, Oswald font, preview JS and Linux native rasterizer. The isolated
  packaged image handler returned HTTP 200 with a real 1200×630 PNG. This is
  packaging evidence, not a claim about a live response or exact Vercel version.
- Visual inspection found the preview's padded root used content-box sizing,
  clipping the right edge/footer. Explicit border-box sizing corrects this;
  raster-pixel regression assertions fail without the fix. The native Node smoke
  test now invokes the image handler and checks actual PNG bytes, not only imports.
- `scripts/check-match-live-smoke.mjs` performs read-only public NBA/NFL checks
  against a fixed origin and verified event IDs: fresh response identity/metadata,
  service reuse within the freshness window, PNG content type/signature/IHDR and
  1200×630 dimensions. It uses no credentials and no mutation endpoints.
- The branch-scoped `Match cache public smoke` workflow runs only when its own
  verification files change. It has no schedule and does not poll idle fixtures.
  It checks **current production**, not automatically the pushed candidate.
  Trigger a verification-file update after deploying a tested candidate (the
  GitHub rerun API rejected this branch-only workflow during rollout).
- Broader caching and live staging-outage simulation remain deferred. No live
  scores were fabricated and no production provider outage was induced.

### Follow-up validation results

- Corrected rollout check `42327156902` passed against production: NBA/NFL
  response identity and freshness headers, database-source reuse, and both public
  PNG content types/signatures/IHDR dimensions. The earlier exact timestamp
  assertion was too strict under concurrent refreshes; the guard now permits a
  newer verified database row but still rejects an older row or ESPN-only second
  read while the first remains fresh. Each image probe runs independently so a
  cache diagnostic cannot hide an image failure.
- Local validation: **2,889 tests in 274 files passed**, plus typecheck, build and
  chunk budgets, environment/SEO contracts, bundle secret scan and design tokens.
  GitHub CI `42327156984` passed for commit `06aecbaf2954bf30cccf89a3460ec9cc61fe0984`.
- The token guard now recognizes `boxSizing: 'border-box'` as a real CSS property
  value, not a Tailwind colour class. A pinned fixture test confirms invalid
  `className='border-box'`, unknown classes, invalid shades and direct brand hexes
  still fail. No colour token or guard was weakened to ship the layout fix.
- Production candidate for the clipping fix:
  `dpl_7dfaof3njzFKqhR19mdmhVBhfdhv` (exact commit above) is READY/PROMOTED with
  eight functions. A new verification-file push requests the post-deployment
  public smoke check; the rerun API rejected the branch-only workflow.

### Post-deployment cache-read investigation

- Public run `42328064000` verified both PNG endpoints after deployment and NFL
  reuse, but rejected an NBA second read sourced from ESPN while the preceding
  snapshot remained fresh. The persisted NBA row was valid/current afterward.
  This is an intermittent reuse failure, not an ESPN outage or stale-data proof.
- The one-second cache deadline also covered downloading/parsing the entire
  summary body. Give reads two seconds while retaining one-second mutation
  deadlines and the existing eight-second ESPN deadline. A delayed-body test
  reproduces the old abort and passes with the read headroom; another pins both
  budgets. This mitigates a plausible timing cause, not a proven production
  root-cause diagnosis. Identity, TTLs, byte limits and fail-open behavior stay
  unchanged. Production verification is still required before expanding scope.

- Read-headroom release `c18eb473f69fe42e01876a8504f38c256e28b245` passed
  **2,891 tests across 274 files**, typecheck/build/budget/environment/four SEO/
  secret/token guards and GitHub CI `42328752878`. The delayed-body regression
  was first observed failing with the old one-second deadline.
- Production deployment `dpl_EozuNRun8dnHAK7YRHqx5A6DUqus` is
  READY/PROMOTED for that exact release with eight functions. A verification-only
  workflow comment change requests a fresh post-deployment public check.
- Post-deployment public run `42329407432` passed the independent NBA/NFL PNG
  probes and NFL reuse but again rejected NBA reuse:
  `espn/2026-11-07T02:28:23.880Z` -> `espn/2026-11-07T02:28:25.250Z`.
  The read-headroom change therefore does **not** establish a fix for the live
  NBA reuse problem. Keep broader endpoint expansion on hold; investigate cache
  read validation/write acknowledgement with narrowly scoped diagnostics rather
  than weakening the source check or increasing budgets repeatedly.
- Read-only database diagnostics found the project ACTIVE_HEALTHY in us-east-1;
  aggregate completed snapshot-RPC execution timings were about 27–292 ms
  (21 calls). These measurements do not prove the end-to-end REST transport or
  write acknowledgement succeeded within its deadline. No credentials, payloads,
  auth/payment/referral records, migrations or database configuration were changed.
- NFL browser hydration and a real staging provider-outage exercise remain
  unverified. Existing isolated tests cover provider/network failures, bounded
  stale fallback and cache failures preserving fresh ESPN responses; production
  availability was not deliberately interrupted.

### NBA completion investigation (current working branch)

- Add fixed-vocabulary cache read/write outcome headers on summary responses,
  without exposing raw errors, URLs, keys, database payloads, or changing ESPN
  body/freshness contracts. This distinguishes misses, invalid/expired snapshots,
  failed reads and failed write acknowledgements instead of guessing at timeouts.
- Keep existing read/write/provider deadlines, identity checks and TTL guards.
  Expand the explicit public verification to the second previously verified NBA
  fixture `401909293`; retain strict Supabase reuse checks and independent PNG
  checks. Workflow remains branch-scoped, GET-only, unscheduled and credential-free.
- No migration replay or wider endpoint rollout. Completion requires public
  evidence after deployment; instrumentation alone is not a cache-reuse fix.

- Diagnostic runtime `6d5addb` passed all 2,892 tests/gates and CI `42385345206`;
  deployed READY/PROMOTED as `dpl_4S2rN7nAJGRDQcYfddzxhLzTmrwm`. Public run
  `42386606614` passed all checks: two completed NBA snapshots reused Supabase,
  upcoming NBA `401909938` was an observed miss -> stored -> Supabase hit at
  `2026-11-07T15:29:30.073Z`, NFL reused Supabase, and all four PNGs passed.
- Found a separate reproducible acknowledgement bug: the adapter marked a write
  stored after response headers even if its response body failed. A regression
  test failed before correcting it. Now drain bounded (16 KiB) mutation bodies
  before acknowledging, accept legitimate empty/204/JSON-null void responses,
  and cancel failed/oversized responses to release HTTP connections. Read/write
  deadlines, identity verification and freshness windows remain unchanged.
  This fixes response lifecycle handling; it does not prove the historical
  intermittent misses had only that cause. Recheck public production after deploy.
- A subsequent post-acknowledgement run `42388421776` exposed continued
  intermittent read/write unavailability for the larger completed NBA snapshots;
  the upcoming NBA cold refresh/reuse and server HTML, NFL reuse and all PNGs
  passed. The historical cache issue must not be declared fixed from one green
  run. Add only coarse failure categories (timeout/HTTP status/transport/response)
  to existing diagnostic headers; never surface raw exception strings or bodies.

### Current verified NBA summary state

- Runtime release `8d9de105ef626a5f92129f999e04e85e0a90c848` is
  READY/PROMOTED as `dpl_APEd238BDinjQDj4kNiQHkHyR5fL` (eight functions).
  Later commits change verification comments/documentation only. All **2,896
  tests across 274 files** and type/build/function/budget/environment/four SEO/
  bundle-secret/design-token/diff gates passed. CI `42389127869` passed.
- Post-deployment public smoke `42389598141` passed after previous response
  freshness windows elapsed. Both completed NBA fixtures reused Supabase;
  upcoming `401909938` read an expired row, fetched ESPN, acknowledged the write,
  and the web host reused that exact snapshot at `2026-11-07T16:06:34.757Z`.
- Actual server HTML for Atlanta/Washington and Indiana/Denver passed fresh
  Supabase-source, visible team names, canonical URL and SportsEvent checks;
  these reject loading-only shells. All four NBA/NFL preview probes passed PNG
  type/signature/1200x630 dimensions, and NFL summary reuse passed independently.
- Read-only database checks confirmed final NBA freshness of 86,400 seconds and
  upcoming freshness of 300 seconds, with the original 30-day/6-hour stale limits.
- Summary setup is deployed and currently verified. The acknowledgement bug is
  fixed with a demonstrated red/green regression, but this does **not** establish
  the sole cause of every historical intermittent failure. Keep the strict
  diagnostics and broader rollout hold; sustained during-game/browser hydration
  and a real staging provider-outage exercise remain separate unverified gates.
  No scoreboards/schedules/standings/team endpoint expansion or migration replay.

### Explicit browser and bounded repeat verification

- Add a separate anonymous Chromium check for the completed NBA fixture, three
  samples of NBA `401909938` spaced 35 seconds apart, and the verified NFL fixture.
  It waits for the browser's successful same-origin summary response and compares
  actual React-only match elements, scores, badge, canonical, title, structured
  data and verification timestamp to that response. A loading server shell or
  demonstration data cannot pass. Samples reject backward snapshot timestamps.
- Browser requests are restricted to HTTPS GET/HEAD on the public site, selected
  read-only sports APIs and ESPN crest images. Auth/payment APIs, external
  trackers and mutation methods are blocked. No login, clicks, submissions,
  credentials or service configuration changes. Chromium installs only in the
  explicit GitHub verification job, with an eight-minute job deadline.
- Repetition is finite and does not add a schedule. Crossing the 30-second live
  TTL is not proof of a live-game refresh unless the provider actually returns
  state `in`; annotations explicitly record whether a live state was observed.
  This does not induce a production outage or expand cached endpoint families.

### Browser verification results — 2026-11-07

- Commit `c8bda9a0a2a9e14d3d6ca959b5f09ed46c7d7cb0` passed **2,898 tests
  across 275 files**, all local release gates, and GitHub CI `42390674997`.
- Public workflow `42390675036` passed both independent jobs. `browser-smoke`
  installed Chromium successfully and verified actual React hydration for NBA
  `401909287`, NBA `401909938` (three samples, 35 seconds apart), and NFL
  `401873037`. All browser summary sources were Supabase. Team names, scores,
  status badges, canonical URLs, titles, SportsEvent data and verification
  timestamps matched actual API responses; no uncaught page errors or backward
  timestamps were observed. No production runtime redeployment was necessary:
  this release adds verification tools and dev-only dependencies, not app code.
- The independent public job again verified completed NBA reuse, an expired
  upcoming snapshot -> ESPN -> acknowledged store -> Supabase hit at
  `2026-11-07T16:19:15.769Z`, both NBA server HTML probes, NFL reuse and all four
  PNGs. No cache/source assertion was relaxed to obtain this result.
- **Browser hydration is now verified for those fixtures.** Sustained
  during-game refresh remains unverified: the browser explicitly observed
  `state=post` or `state=pre`, never `in`. A cadence crossing 30 seconds alone
  is not live-state evidence. A real staging provider-outage exercise and broader
  endpoint expansion remain deferred; production services were not interrupted.
