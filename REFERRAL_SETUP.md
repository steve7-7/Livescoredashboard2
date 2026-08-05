# Referral Program Setup

ScoreHub's referral program rewards both sides with **+24 hours of Premium** for every friend who signs up through your link. Rewards stack on top of any active premium time.

## How it works

1. **Get your link** — sign in and open **Settings → Refer & Earn**. Your personal referral code and link (`https://<site>/?ref=CODE`) are created on first use (via the `get_or_create_referral_code` RPC) and can be copied or shared (native share, WhatsApp, X).
2. **Friend clicks the link** — the web app captures `?ref=CODE` once, remembers it locally, and cleans the URL.
3. **Friend signs up / signs in** — the app claims exactly one referral for that account (idempotent, one claim per account enforced by a unique DB column). The code is also stored in the auth metadata at signup as a fallback.
4. **Rewards** — a database trigger (`handle_referral_claimed`) resolves the code to the referrer, rejects self-referrals, grants **+24h premium to both accounts** (stacking on `user_plans.plan_expires_at`), and marks the referral `rewarded`.
5. **Track** — Settings shows friends joined, rewards earned, total premium hours, and the latest referral rows.

A promo card on the Premium page ("Want Premium for free?") links to the referral section.

## Database setup (one-time)

Apply the migration in the Supabase SQL editor or CLI:

```
supabase/migrations/20260805120000_referral_program.sql
```

It creates/alters:

| Object | Purpose |
|---|---|
| `user_preferences.referral_code` (+ unique index) | Per-user shareable code (assigned lazily) |
| `public.referrals` | Claim rows; RLS lets participants read their own, users can only claim for themselves, no client updates |
| `get_or_create_referral_code()` RPC | Returns the caller's code, generating a collision-safe one on first call |
| `handle_referral_claimed()` trigger (BEFORE INSERT) | Resolves referrer, rejects invalid/self codes, upserts `user_plans` rewards |

### Frontend files

- `src/app/services/referrals.ts` — capture/claim/share helpers (all best-effort; never block auth)
- `src/app/hooks/useReferrals.ts` — code + stats for the signed-in user
- `src/app/components/ReferralsSection.tsx` — the Settings card
- `src/app/context/AuthContext.tsx` — claims pending referrals on sign-in, stores code in signup metadata
- `src/app/App.tsx` — captures `?ref=` at startup

## Behaviour without the migration

The app degrades gracefully: the Settings card falls back to a locally derived
code, sharing still works, and claim inserts simply no-op (logged errors only).
Nothing crashes.

## Notes & limits

- One referral claim per referred account (`referrals.referred_user_id` is unique).
- Self-referrals and unknown codes are rejected by the trigger.
- There is intentionally **no cap** on the number of referrals per user; add a
  check in `handle_referral_claimed()` if you later need one.
- `reward_hours` defaults to 24 and is stored per referral, so you can run
  promotions (e.g. double-hours weekends) by inserting a different value.
- RLS insert policy only allows claiming for `auth.uid()`, so users cannot
  invent referral rows for other accounts.
