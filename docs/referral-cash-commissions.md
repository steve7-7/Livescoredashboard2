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

## Not implemented: payout operations
All earnings begin **pending**, not withdrawable. There is no withdrawal button,
Paystack transfer, bank-details capture, or payout scheduler. Cash payouts need
an agreed minimum, payout method, verification, refund hold, reconciliation,
and auditable paid/reversal transitions. Already-paid refunds require manual
reconciliation. Never mark entries paid without confirmed cash payment.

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
Earnings shown pending are not available for withdrawal. No new paid status or
money transfer is created by viewing/refreshing the dashboard. A missing RPC
shows unavailable, not invented registration dates, plan statuses, or balances.
