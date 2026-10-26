# Premium entitlement — security model & verification checklist

**Scope:** how premium is granted, and how to prove the holes are closed.

Read this before touching `verify-payment`, `paystack-webhook`, `user_plans`,
`payment_logs`, or the `harden_premium_rls` migration.

---

## 1. The model

Premium is **server-authoritative**. The browser can read entitlement; it can never write it.

```
client (PremiumUpgrade.tsx)
  │  Paystack Inline checkout completes → reference
  ▼
POST /functions/v1/verify-payment   { reference }        ← bearer token identifies the user
  │
  ├─ 1. resolve the caller from their Supabase access token
  ├─ 2. GET api.paystack.co/transaction/verify/:reference   ← authoritative check
  ├─ 3. assert status === 'success'
  ├─ 4. assert (amount, currency) ∈ {(10000,KES), (99,USD)}
  ├─ 5. assert metadata.user_id (if present) === caller
  └─ 6. rpc grant_premium_for_reference(...)               ← atomic claim + grant
                                                              (service role)

POST /functions/v1/paystack-webhook  (Paystack → us)
  ├─ 1. verify HMAC-SHA512 signature with PAYSTACK_SECRET_KEY
  ├─ 2. assert amount + currency
  └─ 3. rpc grant_premium_for_reference(...)               ← same atomic function
```

**Why one shared SQL function:** the client call and the webhook can both fire for the same
payment within milliseconds. `grant_premium_for_reference()` claims
`payment_logs.reference` (UNIQUE) inside a single transaction, so exactly one caller grants.
The other gets `granted: false` and is handed the entitlement that already exists. Without
this, a single payment would grant 24h twice.

**What the client may do:**

| Table | Client | Notes |
|---|---|---|
| `user_plans` | **SELECT only** | writes revoked for `anon` + `authenticated` |
| `payment_logs` | **SELECT only** | subscription history; writes revoked |

Writes happen only via the service role, from edge functions, after Paystack verification.

---

## 2. Environment variables

Set these in **Supabase Dashboard → Edge Functions → Secrets**:

| Variable | Required | Purpose |
|---|---|---|
| `PAYSTACK_SECRET_KEY` | **yes** | HMAC signature verification + `transaction/verify` calls |
| `SUPABASE_URL` | yes (usually auto-set) | — |
| `SUPABASE_SERVICE_ROLE_KEY` | **yes** | writes entitlement tables |
| `SUPABASE_ANON_KEY` | **yes** | validates the caller's token in `verify-payment` |
| `PAYSTACK_ALLOW_TEST_SIGNATURE` | **never in production** | dev-only webhook bypass switch |
| `PAYSTACK_TEST_SIGNATURE_SECRET` | dev only | ≥16 chars; the bypass value |

> ⚠️ `PAYSTACK_ALLOW_TEST_SIGNATURE` must stay **unset** in production. The bypass also
> requires `PAYSTACK_TEST_SIGNATURE_SECRET`, and both default to off, so a production
> function with neither set rejects every unsigned request.

---

## 3. Deploy

```bash
supabase functions deploy verify-payment
supabase functions deploy paystack-webhook

# RLS + the atomic grant function (also fine via the SQL Editor):
supabase db push      # or paste supabase/migrations/20260918120000_harden_premium_rls.sql
```

> **Check the webhook's deploy shape.** `supabase/functions/paystack-webhook.ts` is a flat
> file, while `rapidapi/` and `verify-payment/` use the `index.ts` directory convention the
> Supabase CLI expects. If `supabase functions deploy paystack-webhook` reports that it
> can't find the function, it was created via the dashboard editor — either keep editing it
> there and paste this file's contents, or move it to
> `supabase/functions/paystack-webhook/index.ts` (a move, not a rewrite).
>
> `supabase/functions/send-contact-email.ts` has the same shape.

### 3.1 Deployed state (project `vgofxfjbcaplgrhodxmn`, 2026-10-26)

| Function (slug) | `verify_jwt` | Role |
|---|---|---|
| `verify-payment` | **true** | client-facing activation; called by `AuthContext.requestPlanActivation` |
| `paystack-webhook` | **false** | **the implementation.** Paystack server → us; HMAC-SHA512 only, no JWT (Paystack sends none) |
| `paystack-verify-` | true | **retired** — returns `410`; it used to grant premium from dev-looking references |

> Version numbers are deliberately not recorded here. The platform increments that counter on
> internal redeploys with no change to the function (observed: two functions went up a version
> while `updated_at` stayed identical), so a pinned number says nothing about what is deployed.
> The role and `verify_jwt` are the facts worth checking.

- **The legacy dashed slug is gone (2026-10-26).** The dashboard created the webhook as
  `paystack-webhook`, but the platform stored the slug with a **trailing dash**, so for a while
  `/functions/v1/paystack-webhook-` was the real implementation and an alias sat at the documented
  undashed path. That made the legacy name load-bearing and put an extra hop in front of every
  real delivery.
  The handler was moved to the canonical slug first, the project owner confirmed the Paystack
  dashboard posts to `https://vgofxfjbcaplgrhodxmn.supabase.co/functions/v1/paystack-webhook`,
  and `paystack-webhook-` was then **deleted**. Verified after deletion: the canonical endpoint
  still answers `401` to an unsigned payload and `405` to `GET`, and the dashed path returns
  `404 NOT_FOUND`. There is now exactly one webhook function.
  `supabase/functions/paystack-webhook-alias/` was removed with it; the source stays in git
  history if the shim ever needs to come back.
  **If deliveries ever stop arriving**, the first thing to check is that Paystack's dashboard
  still points at the undashed URL — that setting lives outside this repo and outside the
  Supabase API, so it is the one part of this chain no test here can assert.
- **Use `npm:` import specifiers.** `import { createClient } from "npm:@supabase/supabase-js@2"`
  plus `Deno.serve(...)`. Functions deployed through the API/dashboard with the older
  `https://deno.land/std@…` / `https://esm.sh/…` imports fail to boot (`BOOT_ERROR`) on this
  project — verified by deploying identical bodies with only the imports changed.
- Migration `20260918120000_harden_premium_rls.sql` is **applied**: `grant_premium_for_reference`
  + `expire_stale_plans` exist, only `SELECT` policies remain on `user_plans` / `payment_logs`,
  and `INSERT`/`UPDATE`/`DELETE` are revoked from `anon` + `authenticated`.
- `paystack-verify-` is kept as a `410` stub rather than deleted so pre-fix builds fail
  legibly; delete it in the dashboard once no old build is live.

---

## 4. Verification checklist

Run after deploying. **Use Paystack test keys and a test account.**

### 4.1 The self-grant is gone (the important one)

Sign in as a normal free user, open DevTools → Console, and run:

```js
const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
const sb = createClient('<SUPABASE_URL>', '<ANON_KEY>');
const { data: { user } } = await sb.auth.getUser();

await sb.from('user_plans')
  .update({ plan: 'premium', plan_expires_at: '2099-01-01' })
  .eq('user_id', user.id);
```

**Expected:** the row is unchanged (`plan` stays `free`) — PostgREST reports the update
matched no rows, because the write policy is gone. Reload the app: still free.

**If the plan changed, stop and re-check the migration.**

### 4.2 Fabricating payment records fails

```js
await sb.from('payment_logs').insert({ user_id: user.id, reference: 'forged-1', amount: 100, currency: 'KES', plan: 'premium' });
```

**Expected:** permission denied / no rows inserted.

### 4.3 The webhook rejects unsigned payloads

> Use the canonical **undashed** slug. It is the only webhook function that exists — the
> legacy `paystack-webhook-` was deleted on 2026-10-26 and now answers `404`.

```bash
curl -i -X POST "$SUPABASE_URL/functions/v1/paystack-webhook" \
  -H 'Content-Type: application/json' \
  -d '{"event":"charge.success","data":{"reference":"forged-ref-123","amount":10000,"currency":"KES","metadata":{"user_id":"<SOME_USER_UUID>"}}}'
```

**Expected:** `401 Unauthorized`.

Also check the old literal no longer works — this **must** be rejected now (on the same
canonical slug; the hardcoded `test-signature` bypass is removed, not merely disabled):

```bash
curl -i -X POST "$SUPABASE_URL/functions/v1/paystack-webhook" \
  -H 'Content-Type: application/json' \
  -H 'x-paystack-signature: test-signature' \
  -d '{"event":"charge.success","data":{"reference":"forged-ref-456","amount":10000,"currency":"KES","metadata":{"user_id":"<SOME_USER_UUID>"}}}'
```

**Expected:** `401 Unauthorized`. Then confirm in the DB that no `user_plans` row was
promoted and no `payment_logs` row was created for those references.

### 4.4 The amount check rejects underpayment

With a real test-mode transaction whose amount is not exactly `10000` KES (e.g. pay KSh 1
via the Paystack test dashboard and copy the reference):

```bash
curl -i -X POST "$SUPABASE_URL/functions/v1/verify-payment" \
  -H "Authorization: Bearer <USER_ACCESS_TOKEN>" \
  -H 'Content-Type: application/json' \
  -d '{"reference":"<REFERENCE>"}'
```

**Expected:** `402` with "Payment amount does not match the plan price", and no entitlement.

### 4.5 The happy path still works (do not skip)

1. Sign in as a free user, go to `/premium`.
2. Complete a **test-mode** Paystack payment for exactly KSh 100.
3. **Expected:** the success card appears only after the server confirms; plan shows
   Premium; `user_plans.plan_expires_at` is ~24h ahead; one `payment_logs` row with
   `status = 'success'`.
4. Reload — premium persists.

### 4.6 Replay grants nothing

Call `verify-payment` again with the same reference:

**Expected:** `200` with `granted: false` and the **same** `plan_expires_at` as step 4.5 —
expiry must not move forward.

### 4.7 Another account cannot claim someone else's reference

Call `verify-payment` with a valid reference belonging to a different user, using a
different user's token.

**Expected:** `409` ("already been used") or `403` (attribution mismatch). Never a grant.

### 4.8 Anonymous callers are rejected

```bash
curl -i -X POST "$SUPABASE_URL/functions/v1/verify-payment" \
  -H 'Content-Type: application/json' \
  -d '{"reference":"whatever"}'
```

**Expected:** `401` (missing bearer token) — never a grant.

### 4.9 Measured on 2026-10-24 (project `vgofxfjbcaplgrhodxmn`)

| Check | Result |
|---|---|
| §4.1 self-grant via PostgREST, real user JWT | `403` `42501 permission denied for table user_plans`; row absent |
| §4.2 forged `payment_logs` insert | same permission denial; nothing written |
| §4.3 unsigned webhook | `401 {"error":"Unauthorized"}` |
| §4.3 `x-paystack-signature: test-signature` | `401` (bypass removed) |
| §4.3 bogus 128-hex signature | `401` |
| webhook at undashed path (then an alias) | `401` — at the time it mirrored the dashed function; superseded 2026-10-26 (see below) |
| §4.4 / §4.8 `verify-payment` with a fake reference + valid token | `402 "Payment could not be verified"` (Paystack consulted) |
| §4.8 `verify-payment` without a token | `401 UNAUTHORIZED_NO_AUTH_HEADER` |
| `grant_premium_for_reference` (as service role, rolled back) | first call `granted:true`, +24h; replay `granted:false`, expiry unchanged |
| `grant_premium_for_reference` privileges | `anon`/`authenticated` **cannot** execute; `service_role` can |

**Re-measured on 2026-10-26, after the slug consolidation** (the legacy `paystack-webhook-`
was deleted the same day, so this is the state with one webhook function):

| Check | Result |
|---|---|
| `paystack-webhook` unsigned POST | `401 {"error":"Unauthorized"}` |
| `paystack-webhook` forged signature | `401 {"error":"Unauthorized"}` |
| `paystack-webhook` `GET` | `405 {"error":"Method not allowed"}` |
| `paystack-webhook-` (deleted slug) | `404 {"code":"NOT_FOUND","message":"Requested function was not found"}` |
| `payment_logs` after all probes | 66 rows, 0 `success`, 0 rows matching the probe references |

Still unmeasured: §4.4–§4.7 with a **real** test-mode transaction (needs Paystack test keys
and a card). The Paystack dashboard webhook URL was confirmed by the project owner on
2026-10-26 to be `https://vgofxfjbcaplgrhodxmn.supabase.co/functions/v1/paystack-webhook` —
confirmed, not measured: nothing in this repo or the Supabase API can read that setting.

---

## 5. What changed, and why

| Before | After |
|---|---|
| Client wrote `user_plans` directly (`AuthContext.upgrade`) | Client calls `verify-payment`; only the service role writes |
| `"Users update own plan"` policy, no `WITH CHECK` | Policy dropped; write grants revoked |
| `"Users insert own payments"` policy | Policy dropped; write grants revoked |
| Public **"Simulate a successful payment"** button on `/premium` | Removed; a dev-only probe that must be *rejected* replaces it |
| `x-paystack-signature: test-signature` accepted always | Requires `PAYSTACK_ALLOW_TEST_SIGNATURE=true` **and** a ≥16-char secret; off by default |
| Only `amount > 0` checked | Exact amount + currency required |
| Checkout sent no `metadata.user_id` (so the webhook path could never attribute) | Checkout sends `user_id`; server cross-checks it |
| Webhook `.update()` silently no-oped when no `user_plans` row existed | Atomic upsert via `grant_premium_for_reference()` |
| Two grant paths could race → double 24h | Reference claimed atomically; exactly one grant |
| Signed-out visitors could pay and receive nothing | Checkout requires sign-in |
| A failed activation was swallowed (`console.error`) and the UI still said "success" | Failure throws; the UI shows the reference and what to do |

---

## 6. Manual steps still requiring a human

- [ ] Rotate the Paystack key that was committed in git history (`pk_live_…` in `.env`,
      tracked — see `UPGRADE_IDEAS.md` §5.7). Public by design, but rotate to be safe.
- [x] Set `PAYSTACK_SECRET_KEY` in edge-function secrets (set since 2026-08-30).
- [ ] Confirm `PAYSTACK_ALLOW_TEST_SIGNATURE` is **unset** in production.
- [x] Apply the RLS migration (applied 2026-10-24).
- [ ] Run §4 end to end with test keys before enabling live keys (§4.1–§4.3 and §4.8 pass;
      §4.4–§4.7 still need a real test-mode charge).
- [x] Make the undashed webhook URL the real one — `paystack-webhook` is the **only** webhook
      function since 2026-10-26; the legacy trailing-dash slug was deleted, and Paystack's
      dashboard URL was confirmed to point here.
- [ ] Decide the price source of truth: `EXPECTED_AMOUNT_KOBO` (edge) and `PLAN.amountInKobo`
      (`PremiumUpgrade.tsx`) are duplicated constants that must stay in sync. Moving the
      price server-side and reading it from one place is the next step.
