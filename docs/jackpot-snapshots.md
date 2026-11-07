# Stored SportPesa / Betika jackpot snapshots

## Current state: public tabs enabled in code; manual import control armed

- The UI and public reader are **on by default**. `VITE_ENABLE_JACKPOT_SNAPSHOTS=false` remains an explicit kill switch. Both tabs read only published Supabase data and show honest empty states until reviewed records exist. The existing unofficial ScoreHub slate is unchanged. This code change has not been deployed.
- Applied to the Live Score Dashboard production database on 2026-11-07 as **`20261107172248_jackpot_snapshot_import`**. The source file remains `20261107170000_jackpot_snapshot_import.sql`; these are the same migration, not two migrations to replay. No new server/edge endpoint, schedule or API subscription was created. No provider request, credential lookup or app deployment was performed.
- Provider response fields and SportPesa/Betika category IDs remain unverified. Example-based adapters now exist for offline review (see below), but **no live schema has been verified**. The public contract is ScoreHub's own reviewed-publication format, not a claim about the upstream JSON schema.
- The API key shared in chat must be rotated. Never put the replacement or the service-role credential in chat, Git, a `VITE_` variable, a frontend request, or logs.

## How the quota guard works

`supabase/migrations/20261107170000_jackpot_snapshot_import.sql` adds only jackpot-specific tables/functions. It does not touch ESPN, authentication, payments, referrals, payouts or streaming.

`reserve_jackpot_import()` locks one provider-wide control row, checks an explicit arm flag and a conservative 24-hour rolling cooldown, disables the arm flag and inserts a reserved attempt **in the same committed transaction**. The importer waits for this acknowledgement before sending any provider request. SportPesa and Betika share that same allowance; they are not separate budgets.

Every attempt needs manual re-arming. Failures, timeouts, 429/5xx, unknown database acknowledgements and crashes do **not** release the slot. There are no automatic retries or redirect following. If an acknowledgement is lost, inspect the private ledger; never assume no request was counted. A 24-hour rolling guard is conservative protection, not proof of RapidAPI's reset timezone. Calls made in RapidAPI's test console or other applications are outside this guard and must be checked before arming.

The database is authoritative across processes/instances; an in-memory cache or visitor session is not used to enforce quota. The library remains default-off. The manually invoked CLI now defaults its import switch on, but still requires explicit request/schema and storage/redistribution approvals before capture.

## Deployment / first-use prerequisites

1. Review the public provider documentation and a **saved response example**. Confirm a single listing returns the intended complete jackpots, their operator/category identity, fixture order, market types and required filters. Do not spend a discovery request on `/categories` without budgeting it; the published Basic plan is one request/day. Do not treat example ID `1320` or category `48` as a verified mapping.
2. Verify the actual subscription, remaining quota/reset semantics and permission to store/redisplay the feed. Rotate the exposed key and securely configure a dedicated `RAPIDAPI_JACKPOTS_KEY` on a trusted operator host.
3. **Already completed:** the new jackpot migration is applied. Do not replay it or the earlier ESPN migration. The control row was subsequently armed at the user’s request (see activation record below); category mappings remain unapproved.
4. Securely provision `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for the manual tools only. Do not use the browser/anon role for importing or publishing.
5. Only after review, explicitly arm the private control row using a trusted service-role SQL session:
   ```sql
   update public.jackpot_import_control
   set enabled=true where provider='soccer-jackpots-api1';
   ```
   This does not override the 24-hour cooldown. Never alter the timestamp to force a retry after a production attempt.
6. With `JACKPOT_IMPORT_ENABLED=true`, `JACKPOT_LISTING_CONFIRMED=true` and `JACKPOT_STORAGE_APPROVED=true` supplied securely in that operator environment, run:
   ```sh
   node scripts/import-jackpot-snapshot.mjs
   ```
   The fixed-host request is the documented `/jackpots` listing with `status=jackpot_pending`, `_sort=created_at:desc`, `_limit=-1`. `JACKPOT_START_DATE` is optional and must be a real `YYYY-MM-DD` date; confirm the correct filtering behavior before use. No arbitrary URL, per-book request, fixture/odds fan-out or hardcoded jackpot ID is supported. One request attempts to capture the listing; it does not guarantee the listing contains both operators until the response contract is verified.
7. A successful response is stored in the **private quarantine** with its database-generated capture timestamp. Empty lists may be captured; they do not produce fabricated public editions. Errors never replace a published snapshot. Capture does not automatically publish anything.

## Review and publication

After inspecting the private capture, an authorized operator must confirm each category-to-operator mapping in `jackpot_category_mappings`. No mappings or current bookmaker IDs are seeded by this change.

Prepare a reviewed JSON file following `shared/jackpotSnapshot.mjs`:

- `version`: number `1`; `source`: `soccer-jackpots-api1`.
- `operator`: `sportpesa` or `betika`; actual `providerCategoryId` and `providerJackpotId`.
- Actual edition `title`, `closesAt`, and `capturedAt` matching the source attempt's database timestamp.
- `legs`, in the source's published order: actual `number`, `fixtureId`, `homeTeam`, `awayTeam`, `kickoffAt`, `market`, `options`.
- Each option has its supplied `label` and numeric `openingOdds`, or explicit `null` when unavailable. No invented odds, padding, automatic favourite/prediction, prize or stake is generated. All timestamps use UTC ISO strings with seconds and `Z`; the UI formats them in Nairobi time.

Compare the reviewed file with the raw capture, including leg count/order and every source ID. Structural validation alone does **not** establish correspondence to an unknown provider schema. Implement and fixture-test a source-specific adapter once that schema is known; until then publication is explicitly manual.

Use the service-only publication tool, with `JACKPOT_PUBLICATION_REVIEWED=true`:

```sh
node scripts/publish-jackpot-snapshot.mjs <captured-attempt-uuid> <reviewed-normalized-file.json>
```

Publication never calls RapidAPI. It validates and allowlists normalized fields; SQL independently validates the internal shape, requires a captured attempt, a reviewed category mapping, and matching capture timestamp, and rejects older captures replacing newer publications. Public copies contain only normalized display fields, not raw captures or attempt/control metadata. Keep real captures and working normalized files outside Git.

## Public UI / failures

After the migration, mapping review and publication, enable `VITE_ENABLE_JACKPOT_SNAPSHOTS=true` in the frontend build configuration through the normal tested deployment process.

`StoredJackpotBoard` mounts on the existing predictions/sure-bets surface. It reads only published Supabase rows for the selected operator, with bounded GET responses and cancellation. Switching operators does not import anything. A missing table, absent publication, invalid identity or network failure shows an honest unavailable/empty state. No fallback contacts RapidAPI and no synthetic slip is relabelled as a bookmaker jackpot.

The UI preserves each edition's count and order, names the third-party source, labels opening prices, marks closed editions as archives, and warns about imports over 24 hours old. Unknown prices remain unavailable. Always verify operator details before staking; no prediction or return is guaranteed. A saved import cannot automatically reflect later fixture changes, price changes or results.

## Tests and safe local checks

- `tests/db/jackpotImport.test.ts`: isolated PGlite migration, role/RPC/raw-table restrictions, disabled state, reservation consumption/cooldown, reviewed publication and public-column permissions.
- `tests/api/jackpot-import.test.ts`: entirely mocked network transport; one call after reservation, no retries/fan-out, error/timeout handling, credential-echo redaction, invalid payloads and normalized publication validation.
- Public-reader and UI tests verify default-off behavior, stored-only reads, operator identity, empty/error/closed/outdated states, order/count and missing prices.

A safe command that performs no network request, regardless of other environment settings:

```sh
JACKPOT_IMPORT_ENABLED=false node scripts/import-jackpot-snapshot.mjs
```

These tests use clearly labelled synthetic test fixtures only. No live provider data or credentials are required to run the suite. Migration application, activation and the first real API capture remain pending the prerequisites above.

## Local validation for this implementation

- Full suite: **2,919 tests passed across 279 files** (includes preserved earlier NBA/browser work and 21 new jackpot tests).
- Typecheck, default production build/function/chunk budgets, environment contract, NBA/NFL/team/Free Money SEO checks, bundle secret scan, design-token guard and diff checks passed.
- An additional build with `VITE_ENABLE_JACKPOT_SNAPSHOTS=true` passed budgets, bundle secret scan and token checks. The opt-in build does not activate a live feature or import data.
- Operator-switch tests ensure a previously selected book's edition is immediately hidden while the next stored read loads. No fake bookmaker rows or prices ship in production code.
- The disabled CLI was exercised successfully: it printed that no request was made. All enabled importer tests use mocked transport; migration tests use an isolated local PGlite database.
- At initial implementation validation no live changes had been made. The user subsequently authorized the jackpot migration; its application and live verification are recorded below. No provider request, secret configuration, API plan purchase, app deployment, PR or merge was performed. Earlier unrelated working-tree changes remain preserved.

## Production migration verification — 2026-11-07

- User-authorized migration `20261107172248_jackpot_snapshot_import` is present in Supabase migration history for Live Score Dashboard (`vgofxfjbcaplgrhodxmn`). Only jackpot-specific schema was applied; earlier migrations were not replayed.
- All four jackpot tables have RLS enabled. Anonymous/authenticated roles can read only the published display columns, not raw captures, import controls or source-attempt IDs; they cannot reserve, finish or publish. Service-role grants were confirmed.
- Control is `enabled=false`, `last_attempt_at=null`; attempts, mappings and publications are all **0**. No reservation was invoked during verification.
- The validator was reconciled immediately after application to remove an accidentally transcribed redundant label condition. Its final function-body hash matches the tested local SQL exactly, as do finish/publish bodies. RPCs remain security-invoker.
- The database foundation is live; provider capture, reviewed mappings/publication and frontend activation are still pending. No API quota was consumed.

## Example-based endpoint implementation (manual, default off)

The user clarified that the supplied category, jackpot and prediction JSON are **examples to implement against**, not authenticated captures. `scripts/lib/jackpot-responses.mjs` now implements those example shapes for offline review. This is intentionally not a claim that live provider payloads have been verified.

### One selected endpoint per manual capture

The existing `scripts/import-jackpot-snapshot.mjs` accepts these mutually exclusive commands:

```sh
node scripts/import-jackpot-snapshot.mjs jackpots
node scripts/import-jackpot-snapshot.mjs categories
node scripts/import-jackpot-snapshot.mjs bets ACTUAL_FIXTURE_ID
node scripts/import-jackpot-snapshot.mjs odds-feeds ACTUAL_FIXTURE_ID
node scripts/import-jackpot-snapshot.mjs fixtures "ACTUAL TEAM NAME"
```

**These are alternatives, not a batch to execute.** All five endpoints use the same database reservation, manual arm, cooldown and default-off approvals. There is no per-fixture loop, automatic category discovery, retry, redirect, scheduler or public network route. The existing `JACKPOT_LISTING_CONFIRMED=true` approval is retained for compatibility; when selecting another endpoint, it explicitly confirms that selected request/parameters, not just a listing. Storage approval applies to the selected endpoint's response too. Constructing a request plan or reviewing a saved response spends no quota.

- `jackpots` remains the default and does not filter by guessed category IDs. An optional reviewed date still comes from `JACKPOT_START_DATE`.
- `categories` requests `_sort=created_at:desc&_limit=-1`; this is a requested limit, **not proof that the server returns a complete dictionary**.
- `bets` sends the selected fixture ID as `bet_id`.
- `odds-feeds` sends it as `odd_id`.
- `fixtures` requests `Previous_Fixture` with the URL-encoded team-description filter.
- Arbitrary hosts, URLs, paths, extra query options, malformed IDs and dates are rejected before reservation. No key is embedded in a URL or saved configuration.

Non-listing responses are stored privately as `{captureContract:"soccer-jackpots-endpoint-v1", endpoint, query, data}` so category/prediction/odds/history captures are not mistaken for raw jackpot listings. The original listing capture shape is unchanged. These envelopes are not public snapshots. This change requires no new database migration, and has not armed or called the live importer.

### Offline adapters and review

```sh
node scripts/review-jackpot-response.mjs categories PRIVATE_SAVED_RESPONSE.json
node scripts/review-jackpot-response.mjs jackpots PRIVATE_SAVED_RESPONSE.json
node scripts/review-jackpot-response.mjs bets PRIVATE_SAVED_RESPONSE.json ACTUAL_FIXTURE_ID
```

The review command reads a bounded local file (raw JSON or the private non-listing capture envelope), emits an allowlisted review result and performs **no network request or database mutation**. Review output is private operator material, not an instruction to publish. Do not commit raw feed files or keys.

- Categories preserve supplied IDs, provider, name, country, slug and game count. SportPesa/Betika are candidate operator labels only; example IDs `1`/`2` are not hardcoded or inserted into production. Other providers remain reviewable but do not become public tabs automatically.
- Listings preserve actual edition identity and increasing source fixture order; declared count must match the rows. Missing fixture IDs remain `null` and missing prices remain `null`; neither is synthesized. The source `Active` string is never used to claim currentness.
- Predictions require exact equality between the requested fixture ID and every returned `bet_id`; matching team names is insufficient. Percentages must be bounded, sum to approximately 100 (rounding tolerance 0.5 percentage points), and the selected probability must match the selected outcome. They remain provider-supplied estimates, not odds or independently validated confidence.
- `prepareReviewedJackpot()` bridges a parsed listing to the existing public contract only with explicit reviewed category metadata, captured/closing timestamps and confirmation of the opening-odds/`1X2` market semantics. It never derives a closing time from kickoff. Missing fixture IDs or required metadata reject publication preparation. The supplied 17-row example with IDs absent from rows 6–17 therefore remains review-only. The existing publication CLI/DB review gates remain in effect.
- No response shape was supplied for odds-feeds or historical fixtures. Those endpoints support guarded private capture only; **no invented schema adapter, public renderer or automatic merge is added** for them.

No user examples were inserted into Supabase or substituted for real editions. Real provider schema/completeness and storage permissions still require review before any capture or publication.

Endpoint/adapters validation: **2,939 tests across 280 files passed**, including 20 new endpoint/response/offline-review tests. Typecheck, production build/function/chunk budgets, environment contract, all four SEO gates, bundle secret scan, design-token guard and diff checks passed. Provider transports were mocked; no live API call, re-arming, database change, app deployment, commit or push occurred in this endpoint implementation step.

## User-requested activation — 2026-11-07

- Public tabs and saved-only reads now default on through `jackpotFeature.ts`; an explicit frontend environment value `false` still disables both. `.env.example` is updated. This is a code/build change, **not an app deployment**. No existing local frontend override was found.
- Explicitly invoking the manual CLI now defaults `JACKPOT_IMPORT_ENABLED` to `true`. Explicit `false` disables it; request/schema and storage review approvals, server credentials and durable reservation remain mandatory. Merely starting the website does not run the CLI.
- The user authorized arming the shared production database control. The update returned `enabled=true`, `last_attempt_at=null`. No timestamp was reset and no reservation or provider call was made. The next successful reservation automatically disarms it and retains the shared rolling cooldown.
- A follow-up status SELECT was rejected by the connector's duplicate-write detector (despite being a read), so it was not retried. The successful UPDATE return above is the confirmation of arming. The pre-update status showed 0 attempts and 0 publications.
- Capture is not automatic and cannot yet run in this network-restricted workspace. Real server-only credentials and explicit request/storage review are still required; examples are not published data or approved mappings.
- Validation after activation code: **2,942 tests / 280 files passed**; typecheck, production build, env contract, all four SEO checks, bundle budget/secret scan, design-token and diff guards passed.
