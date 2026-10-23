-- ============================================================================
-- Harden premium entitlement: stop clients from granting themselves premium.
--
-- Problem
-- -------
-- `user_plans` had an UPDATE policy for authenticated users with no WITH CHECK
-- and no column restriction, so any signed-in user could run
--
--   supabase.from('user_plans')
--     .update({ plan: 'premium', plan_expires_at: '2099-01-01' })
--     .eq('user_id', <their own id>)
--
-- from the browser console and get premium for free. `payment_logs` was
-- writable too, so the payment audit trail could be forged.
--
-- Fix
-- ---
-- Entitlement is now server-authoritative:
--   * SELECT  — users may read their own plan/payments.
--   * WRITE   — service role only (edge functions `verify-payment` and
--               `paystack-webhook`), which verify against Paystack first.
--
-- The signup trigger (handle_new_user) and the referral trigger
-- (handle_referral_claimed) both run as SECURITY DEFINER, so they write as the
-- table owner and are unaffected by these grants.
--
-- Idempotent: safe to run more than once.
-- Apply via: Supabase Dashboard → SQL Editor, or `supabase db push`.
-- ============================================================================

-- ── user_plans ──────────────────────────────────────────────────────────────
alter table public.user_plans enable row level security;

-- Drop the permissive write policies (names from supabase_setup.sql §3, plus
-- the "Users upsert own plan" variant the dashboard editor created — the live
-- project has that one, not "Users insert own plan", so both are dropped).
drop policy if exists "Users update own plan" on public.user_plans;
drop policy if exists "Users insert own plan" on public.user_plans;
drop policy if exists "Users upsert own plan" on public.user_plans;

-- Re-assert read access for the owner.
drop policy if exists "Users read own plan" on public.user_plans;
create policy "Users read own plan"
  on public.user_plans for select
  using (auth.uid() = user_id);

-- Defense in depth: remove the statement-level write grants as well. RLS alone
-- would deny writes (no matching policy), but an explicit revoke makes the
-- intent legible and survives someone later adding a permissive policy.
revoke insert, update, delete on public.user_plans from authenticated;
revoke insert, update, delete on public.user_plans from anon;

-- ── payment_logs ────────────────────────────────────────────────────────────
alter table public.payment_logs enable row level security;

-- Drop the client-side write policy (supabase_setup.sql §4).
drop policy if exists "Users insert own payments" on public.payment_logs;

drop policy if exists "Users read own payments" on public.payment_logs;
create policy "Users read own payments"
  on public.payment_logs for select
  using (auth.uid() = user_id);

revoke insert, update, delete on public.payment_logs from authenticated;
revoke insert, update, delete on public.payment_logs from anon;

-- ============================================================================
-- Atomic claim + grant.
--
-- Two independent paths can activate a purchase: the client (verify-payment,
-- immediately after the Paystack callback) and Paystack's webhook. Both may
-- fire for the same reference within milliseconds of each other, so the claim
-- and the grant must be a single atomic operation — otherwise the same
-- reference grants 24h twice.
--
-- `payment_logs.reference` is UNIQUE, so the INSERT below is the claim: exactly
-- one caller inserts, every other caller gets `granted: false` and is handed
-- back the entitlement that already exists. No double-granting, no lock needed.
--
-- Callers must verify the payment with Paystack BEFORE calling this function;
-- it trusts its arguments and is executable only by the service role.
-- ============================================================================

create or replace function public.grant_premium_for_reference(
  p_user_id    uuid,
  p_reference  text,
  p_amount     integer,
  p_currency   text,
  p_hours      integer default 24,
  p_plan_name  text default 'Premium Daily Pass'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claimed_id uuid;
  v_current    timestamptz;
  v_expires    timestamptz;
  v_plan       text;
begin
  -- Claim the reference. on conflict do nothing → v_claimed_id is null if taken.
  insert into public.payment_logs (
    user_id, provider, reference, plan, amount, currency,
    status, expires_at, updated_at
  )
  values (
    p_user_id, 'paystack', p_reference, 'premium', p_amount, p_currency,
    'success', now() + make_interval(hours => p_hours), now()
  )
  on conflict (reference) do nothing
  returning id into v_claimed_id;

  if v_claimed_id is null then
    -- Replay: report the entitlement that already exists, change nothing.
    select up.plan, up.plan_expires_at
      into v_plan, v_expires
      from (select 1) as x
      left join public.user_plans up on up.user_id = p_user_id;

    return jsonb_build_object(
      'granted', false,
      'plan', coalesce(v_plan, 'free'),
      'plan_expires_at', v_expires
    );
  end if;

  -- Stack on any premium time the user already has (mirrors handle_referral_claimed).
  select plan_expires_at into v_current
    from public.user_plans
   where user_id = p_user_id;

  v_expires := greatest(coalesce(v_current, now()), now())
               + make_interval(hours => p_hours);

  insert into public.user_plans (
    user_id, plan, plan_name, plan_expires_at, is_active, updated_at
  )
  values (
    p_user_id, 'premium', p_plan_name, v_expires, true, now()
  )
  on conflict (user_id) do update
     set plan            = 'premium',
         plan_name       = excluded.plan_name,
         plan_expires_at = excluded.plan_expires_at,
         is_active       = true,
         updated_at      = now();

  return jsonb_build_object(
    'granted', true,
    'plan', 'premium',
    'plan_expires_at', v_expires
  );
end;
$$;

-- Only edge functions (service role) may call this.
revoke all on function public.grant_premium_for_reference(uuid, text, integer, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.grant_premium_for_reference(uuid, text, integer, text, integer, text)
  to service_role;

-- ============================================================================
-- Optional: never persist an expired pass.
--
-- Not required for correctness — the client derives 'free' whenever
-- plan_expires_at is in the past (see fetchUserPlan in AuthContext.tsx) — but it
-- keeps the table honest for admin queries and analytics.
--
-- Uncomment the cron schedule if the pg_cron extension is enabled on the
-- project (Dashboard → Database → Extensions → pg_cron).
-- ============================================================================

create or replace function public.expire_stale_plans()
returns void
language sql
security definer
set search_path = public
as $$
  update public.user_plans
     set plan = 'free',
         plan_name = null,
         plan_expires_at = null,
         is_active = false,
         updated_at = now()
   where plan <> 'free'
     and plan_expires_at is not null
     and plan_expires_at < now();
$$;

-- Only the service role should be able to trigger this.
revoke all on function public.expire_stale_plans()
  from public, anon, authenticated;
grant execute on function public.expire_stale_plans() to service_role;

-- select cron.schedule(
--   'expire-stale-plans',
--   '*/15 * * * *',
--   $$select public.expire_stale_plans()$$
-- );
