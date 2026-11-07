# Soccer Jackpots API research — 2026-11-07

Implementation follow-up: see `docs/jackpot-snapshots.md`. The guarded local foundation is now prepared; the live importer and UI remain disabled.

Research only. No authenticated/provider data endpoint was called. No API key was saved, no code was integrated, no migration or deployment was performed. A credential appeared in the user's request: rotate it and provision its replacement through server-side secret management, not chat or browser configuration.

## Public sources inspected

- Provider RapidAPI documentation: https://rapidapi.com/mabao-analytics-mabao-analytics-default/api/soccer-jackpots-api1
- Provider public pricing: https://rapidapi.com/mabao-analytics-mabao-analytics-default/api/soccer-jackpots-api1/pricing
- Provider marketing site was discoverable through search but direct retrieval failed. Do not use marketing accuracy claims as independently verified evidence.

## Confirmed from documentation, not a live API response

- Published documentation version is v1.2.
- `/jackpots?id=1320` is documented as retrieving ONE jackpot by ID, with predictions and opening odds. ID 1320 is a documentation example, not established as a current SportPesa or Betika jackpot or a stable bookmaker ID.
- A separate `/jackpots` listing supports documented query examples `_sort=created_at:desc`, `status=jackpot_pending`, `_limit=-1`, `start_date=2024-05-26`, `categories=48`. These are examples, not verified current IDs/dates or proof of which parameters are mandatory.
- `/categories` lists jackpot categories; the documentation explicitly names Sportpesa Mega Jackpot and Betika Midweek Jackpot as examples. Actual category IDs and all variants are unverified. Do not infer category identity from the sample `categories=48`.
- Additional `/fixtures`, `/bets`, and `/odds-feeds` endpoints exist. Each separate request would consume additional request budget; do not fan out to them under a one-request allowance.
- Pricing page displayed BASIC at $0/month, **1 request/day, hard limit**. Published paid tiers are not authorization to subscribe or spend. The user's actual subscription, remaining quota, quota reset time zone, response shape/pagination and redistribution/storage rights were not inspected or independently verified.
- Provider describes its odds as opening odds and says fixtures can update up to 15 minutes after play starts. Do not present these as live bookmaker odds, live scores or guaranteed picks.

## Existing repository integration surface

- `src/app/components/predictions/JackpotBoard.tsx` currently consumes existing odds and builds ScoreHub's own unofficial jackpot-shaped slate.
- `src/app/utils/jackpotSlate.ts` deliberately selects/reorders priced fixtures and defaults to 13 legs; it must NOT generate or reorder named bookmaker jackpot lists.
- `/predictions` and `/sure-bets` mount the current board and have pinned truthful-copy/SEO tests. Preserve the existing unofficial label wherever that slate remains. Update appropriate copy and tests if adding a separately attributed bookmaker feed; do not relabel synthesized fixtures as SportPesa/Betika.
- Existing server/Supabase patterns can support storage. Do not alter ESPN/NBA contracts, auth, payment, referral/payout or streaming systems for this feature.

## Recommended one-request architecture (not implemented)

1. Confirm a single documented listing request can return both operators with complete fixture lists and category identity; inspect a saved response/example without spending today's quota first. A by-ID request cannot be assumed to return both books. A discovery `/categories` request also counts against the allowance.
2. Reserve a provider-wide quota slot atomically in durable storage BEFORE making a network request. Enforce a unique quota-period/attempt record across operators, tabs, concurrent visitors, deployments and instances. Establish the provider reset window rather than assuming Nairobi or UTC; a conservative rolling 24-hour cooldown can avoid repeated app attempts while reset semantics are unknown. This cannot account for calls made outside this app/test consoles.
3. A privileged manual import performs at most one bounded GET attempt, with redirects and automatic retries disabled. Once reserved, do not automatically release/retry on timeouts, 429/5xx or process crashes: the provider may already have counted the attempt. Persist outcome and redact logs.
4. Store successful raw and normalized data, provider IDs/category/operator identity, ordered fixture legs, opening odds, timestamps and closing/edition identifiers in Supabase. Validate before publication; retain the previous valid snapshot if import/persistence fails. Never cache an error as a successful jackpot.
5. Public jackpot reads ONLY load the stored published snapshot. No cache miss, refresh button, navigation or TTL expiry is allowed to initiate a provider request. Requests for an absent snapshot show unavailable/last known data, not invented book lists.
6. Render SportPesa and Betika tabs using confirmed mappings and actual provider rows. Preserve published leg order/count and market type; do not pad to 13/17 games or infer missing prices, prizes, stakes, closing times or predictions. Clearly attribute the third-party feed, show import time, distinguish opening odds and archive closed/expired editions. Check operator details before staking; no affiliation or outcome guarantee.
7. A once-imported snapshot cannot remain live: edits, postponements, odds, results and future editions require an explicitly budgeted later import or another authorized source. No schedule, automatic refresh or paid-tier upgrade is authorized by this research.

## Before implementation / the first authenticated request

- Rotate the exposed credential and configure a dedicated server-only secret securely.
- Obtain saved example JSON/schema for the multi-jackpot listing and confirmed SportPesa/Betika category mappings if available; do not invent response property names or claim guaranteed single-response coverage.
- Verify actual subscription/quota/reset rules and permission to store/redisplay the feed.
- Agree whether the limit means one attempt total or the public BASIC allowance of one per day. No upstream request has been made during this research.

## Listing/category verification follow-up — 2026-11-07

The jackpot database migration is now applied (see `docs/jackpot-snapshots.md`); this follow-up did not modify its mappings or arm the importer.

Re-read the provider's public RapidAPI overview and discussions, visited the provider-linked product homepage (`https://soccerjackpottips.com/`), searched the public web, and searched GitHub code for the exact API identifier. GitHub returned directory/catalog entries, not a provider response fixture or integration schema. The product homepage describes its consumer app, not category IDs or response fields. The discussions page returned no discussions. No authenticated data endpoint was requested; no API key was used.

| Check | Evidence / result |
| --- | --- |
| Listing route | `/jackpots` is documented as loading jackpots with predictions and opening odds. |
| Listing query examples | `_sort=created_at:desc`, `status=jackpot_pending`, `_limit=-1`, `start_date=2024-05-26`, `categories=48`. These are documentation examples, not an independently validated request/response. |
| Category filter | Documentation says a category can be specified to restrict results. Omitting it is the candidate for a multi-operator capture; actual both-book coverage is unverified. |
| SportPesa category | Sportpesa Mega Jackpot is named as an example on `/categories`; no numeric mapping is published in the inspected documentation. |
| Betika category | Betika Midweek Jackpot is named as an example on `/categories`; no numeric mapping is published in the inspected documentation. |
| Example `48` | Appears as a filter example only. Its operator/edition identity is unknown. |
| Example `1320` | A jackpot edition lookup example, not a category mapping or verified current edition. |
| Mandatory date, pagination, nested fixtures/category labels | Not specified sufficiently to verify the current importer request, source field paths, completeness, fixture ordering or single-response coverage. `_limit=-1` alone is not proof of completeness. |

**Outcome: partial documentation verification only; category mappings remain blocked.** Do not enable `JACKPOT_LISTING_CONFIRMED`, insert guessed mappings or publish test fixtures. A saved real `/jackpots` response with embedded category ID/name relationships can resolve the next step without another upstream request. If that response contains only IDs, obtain a provider-supplied category dictionary or separately budget/authorize category discovery; do not silently make a second request. Remove credentials and personal information from any response shared for review.

Implementation clarification: the user confirmed the pasted JSON are example response shapes. Manual endpoint request plans and offline category/listing/prediction adapters are now implemented against those examples; see `docs/jackpot-snapshots.md`. This does not authenticate example IDs, prove currentness/completeness or authorize batch requests. The jackpot database migration is already applied; importer and public UI remain disabled.

Activation follow-up: public saved-data tabs now default on in code and the user-authorized shared production import control is armed for one manual attempt. Manual CLI defaults its import switch on, retaining request/storage approval and credential requirements. No provider call or app deployment occurred; see the activation record in `docs/jackpot-snapshots.md`.
