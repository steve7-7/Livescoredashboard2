# Referral cash commissions (local implementation, not deployed)

## Rule
A referred account must claim its link before its first successful Premium
purchase. Each subsequent verified Premium-pass purchase accrues 15% of the
charged pass price to the referrer, in the purchase currency. Signup alone
awards nothing. Currency totals are never converted or combined. Integer minor
units are rounded down (KES 100 -> KES 15; USD 0.99 -> USD 0.14).

## Deployment boundary
Apply `20261105190000_referral_cash_commissions.sql` after the existing referral
and entitlement migrations, coordinated with the frontend release. No live
migration, RLS change, money transfer, or edge deployment has been performed.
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
- Existing claim insert policy remains, restricted to attribution columns; new
  trigger overrides forged reward fields and rejects self/invalid/late claims.

## Payout policy and request workflow (not deployed)
- Payout-details setup unlocks at **KSh 300 (30,000 minor units)** in pending
  KES commission. This is NOT the withdrawal threshold.
- Payout requests require at least **KSh 3,000 (300,000 minor units)** in
  unreserved pending KES commission and saved details.
- Supported destinations: **M-Pesa** and **bank transfer**. USD is separate;
  there is no USD withdrawal or automatic conversion rule.
- Apply `20261106010000_referral_payout_requests.sql` after the earlier two
  referral migrations. The database enforces both thresholds and ownership.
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
