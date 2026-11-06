# Referral cash commissions

## Rule
A referred account must claim its link before its first successful Premium
purchase. Each subsequent verified Premium-pass purchase accrues 15% of the
charged pass price to the referrer, in the purchase currency. Signup alone
awards nothing. Currency totals are never converted or combined. Integer minor
units are rounded down (KES 100 -> KES 15; USD 0.99 -> USD 0.14).

## Deployment boundary
The live database migrations were applied on **2026-11-06** to the application
project `vgofxfjbcaplgrhodxmn` (Live Score Dashboard). The inspected database
used the legacy `referred_id` / `reward_days` schema, not the August base
migration. An additive compatibility migration was tested and applied first;
legacy columns, earnings and all six existing invite codes were preserved.
Do not blindly replay the August base migration over this database.

Recorded live migration history (connector-assigned versions):

| Version | Migration |
| --- | --- |
| `20261106012438` | `legacy_referral_compatibility` |
| `20261106012448` | `referral_cash_commissions` |
| `20261106012456` | `private_referral_dashboard` |
| `20261106012507` | `referral_payout_requests` |

The compatibility SQL is tracked as `20261105185000_legacy_referral_compatibility.sql`;
its guard skips the already-modern August schema on fresh installations. The
other three SQL files retain their original repository timestamps. Live history
uses the versions above; do not run these non-idempotent migrations again.

Live read-only checks confirmed enabled triggers/RLS, owner-only claim policy,
no browser access to raw payout tables, service-only destination saves, all
legacy active codes mapped, and zero cash commissions/payout requests created
by rollout. The old arbitrary-user/day-reward RPC path was replaced with
owner-bound, attribution-only wrappers. No money transfer or edge deployment
has been performed.
The existing verify-payment and paystack-webhook endpoints still call the same
`grant_premium_for_reference` RPC. Its payment insert fires the commission
trigger in that transaction. Do not enable this by changing marketing copy alone.

New claims have reward_hours=0; historical bonus Premium and claim attribution
are retained. No historical payments are backfilled into cash commissions.
No automatic premium award is made on new referral claims.

## Safety
- Only verified payment writes made by the server create commission records.
- Unique payment id/reference prevents duplicate commission on webhook/client
  retries; transaction rollback also rolls back the commission.
- Browser users may only read their own earnings. They cannot mark paid, change
  the rate, forge a balance, or call the privileged payment-grant RPC.
- A trusted update of payment_logs.status to refunded/failed reverses related
  commission. The current payment webhook does not process refund events:
  refund ingestion/reconciliation must be implemented before paying earnings.
- The legacy permissive claim policy was replaced with an owner-only policy; the
  trigger overrides forged reward fields and rejects self/invalid/late claims.

## Payout policy and request workflow (database deployed; edge pending)
- Payout-details setup unlocks at **KSh 300 (30,000 minor units)** in pending
  KES commission. This is NOT the withdrawal threshold.
- Payout requests require at least **KSh 3,000 (300,000 minor units)** in
  unreserved pending KES commission and saved details.
- Supported destinations: **M-Pesa** and **bank transfer**. USD is separate;
  there is no USD withdrawal or automatic conversion rule.
- The payout-request database migration is applied after the commission and
  dashboard migrations. The database enforces both thresholds and ownership.
- Requests reserve the eligible commission records atomically using a per-owner
  lock and unique commission reservations. Repeated requests cannot reserve the
  same earnings twice. Request creation does not mark any commission paid.
- Destination details are snapshotted into the request, so a later edit cannot
  silently redirect a submitted request. Recorded refunds flag related requests
  as `needs_review`. They must not be paid without reconciliation.

## Secure destination collection
Deploy the new `payout-details` edge function only after review and configure
`PAYOUT_DETAILS_ENCRYPTION_KEY` as a server-only Supabase secret: base64 encoding
of 32 cryptographically random bytes. Do not put it in Vite variables, Git,
logs, or chat. Keep a secure key backup; key rotation requires an explicit
ciphertext migration/key-version plan. Losing the key makes details unreadable.
The endpoint validates the caller with Supabase Auth, caps request bodies, validates
Kenyan M-Pesa/bank fields, encrypts using AES-256-GCM with a fresh IV and owner-
bound associated data, then calls the service-role-only save RPC. Full account
holder names, phone numbers, bank names/codes and account numbers are encrypted;
only method and last four destination digits return to the browser.

Raw destination and request tables are not browser-readable/writable, even by
the owner. The owner-scoped status RPC exposes only balances, masked destination
and request summaries. No PINs, bank passwords, card details or OTPs are requested.
Details are not stored in browser localStorage. If the RPC/function/secret is
unavailable, the UI does not claim that collection or payout succeeded.

## Still not implemented: cash transfer/settlement
The workflow **queues requests for review**, not actual disbursements. There is
no Paystack transfer call, payout scheduler, automatic approval, bank-account or
M-Pesa ownership verification, settlement receipt, rejection/reservation-release
workflow, or automatic paid-status transition. Destination verification, refund
hold/reconciliation, payout fees/timing and an authorised review/settlement
process remain operational prerequisites. Do not manually label pending records
paid without a confirmed cash transfer and auditable settlement record.
Historical paid/refunded requests require reconciliation; the current payment
webhook does not ingest refund events. No money has been sent by these changes.

If the migration/ledger is unavailable, the frontend says tracking is unavailable,
not that a zero cash balance has been verified. Supabase RLS limits the owner's
read, and client queries also explicitly filter by referrer_id.

## Tests
`npx vitest run tests/db/referralCommissions.test.ts` executes the actual old and
new SQL using ephemeral PGlite PostgreSQL (no live database). Covers repeated
purchases, replay deduplication, rounding/currencies, no-signup awards, invalid
claims, rollback, refund reversal, and read/write permission boundaries.


## Private Premium-pass dashboard
The `/premium` page (including the active-pass state) and `/subscription` render
`ReferralDashboard`. Apply `20261105193000_private_referral_dashboard.sql` after
the cash commission migration. `get_referral_dashboard` is authenticated-only,
security-definer with a fixed search path, and explicitly scoped to auth.uid().
It returns referral-record IDs (displayed as REF- plus the complete compact ID),
actual auth registration timestamps, effective Free/Premium status, a 15% rate,
and currency-separated earnings. It never returns registered names, emails,
auth user IDs, or payment references. It does not grant direct read access to
other users' plans/auth records. Expired passes read as Free. Clients fetch in
bounded pages and provide ID/plan/currency filters, copy-link, and refresh.

The timestamps are rendered in the reader's device timezone with timezone label.
Earnings shown pending are not confirmed cash payments. No new paid status or
money transfer is created by viewing/refreshing the dashboard. A missing RPC
shows unavailable, not invented registration dates, plan statuses, or balances.

## Verified pending-payment activation fix (2026-11-06)
Applied to the live project as `20261106014806 verified_pending_payment_activation`;
repository SQL: `20261106020000_verified_pending_payment_activation.sql`.
The service-only grant RPC now promotes an existing same-owner Paystack pending
or NULL-status record after external verification, instead of treating it as a
successful replay. Other owners/providers and terminal non-success states are
rejected. Account-level locking serializes entitlement stacking. Successful
retries do not extend access again. Promotion fires the deduplicated commission
path; NULL-status inserts are explicitly excluded from earning commissions.
Original payment timestamps are preserved; no historical earnings are backfilled.

Post-migration checks: 41 pending and 25 NULL-status records unchanged; zero
commissions; grant execution allowed only to service_role; promotion trigger
is enabled. No reconciliation, Paystack charge, payment deletion, or manual
Premium grant occurred. Historical records still require authoritative Paystack
verification from a trusted environment with provider access. Targeted database
validation: 21 tests passed, including modern/legacy schemas, pending/NULL
promotion, replay safety, owner rejection, refunded-record rejection and stacking;
TypeScript checks passed. This is not an end-to-end Paystack payment test.
