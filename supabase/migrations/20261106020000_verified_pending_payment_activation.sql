-- Does not verify, delete, or activate any existing payment on deployment.
-- Existing verification endpoints must confirm Paystack success before this RPC.
begin;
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
  v_payment public.payment_logs%rowtype;
begin
  if p_user_id is null or nullif(btrim(p_reference),'') is null or p_amount<=0 or p_amount is null
     or p_currency !~ '^[A-Z]{3}$' or p_currency is null or p_hours<=0 or p_hours is null then
    raise exception 'Invalid verified payment';
  end if;
  -- Serialize grants per account, including different references, to stack time.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,2));
  -- Only trusted, externally verified calls may promote unfinished records.
  insert into public.payment_logs (
    user_id, provider, reference, plan, amount, currency,
    status, expires_at, updated_at
  )
  values (
    p_user_id, 'paystack', p_reference, 'premium', p_amount, p_currency,
    'success', now() + make_interval(hours => p_hours), now()
  )
  on conflict (reference) do update
    set status='success', plan='premium', amount=excluded.amount,
        currency=excluded.currency, expires_at=excluded.expires_at, updated_at=now()
    where payment_logs.user_id=excluded.user_id and payment_logs.provider='paystack'
      and (payment_logs.status='pending' or payment_logs.status is null)
  returning id into v_claimed_id;

  if v_claimed_id is null then
    select * into v_payment from public.payment_logs where reference=p_reference;
    if v_payment.user_id is distinct from p_user_id or v_payment.provider is distinct from 'paystack' then
      raise exception 'Payment reference ownership/provider mismatch';
    end if;
    if v_payment.status is distinct from 'success' then
      raise exception 'Payment is not eligible for activation';
    end if;
    -- Successful replay: report current entitlement without extending it.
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


-- Legacy NULL statuses must never count as verified payments.
create or replace function public.record_referral_commission()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_referral public.referrals%rowtype;
begin
  if new.status is distinct from 'success' or new.plan is distinct from 'premium' or new.provider is distinct from 'paystack' or new.amount is null or new.amount <= 0 then return new; end if;
  select * into v_referral from public.referrals
    where referred_user_id = new.user_id and created_at <= new.created_at;
  if not found or v_referral.referrer_id is null or v_referral.referrer_id = new.user_id then return new; end if;
  insert into public.referral_commissions (
    referral_id, referrer_id, referred_user_id, payment_id, payment_reference,
    currency, purchase_amount_minor, commission_amount_minor
  ) values (
    v_referral.id, v_referral.referrer_id, new.user_id, new.id, new.reference,
    upper(new.currency), new.amount, floor(new.amount::numeric * 15 / 100)::bigint
  ) on conflict (payment_id) do nothing;
  return new;
end; $$;
revoke all on function public.record_referral_commission() from public, anon, authenticated;

-- New successful inserts already earn through the original trigger. Promotion
-- of a pending/unknown-status row must use the same deduplicated ledger path.
create trigger on_verified_pending_payment_referral_commission
 after update of status on public.payment_logs
 for each row when (old.status is distinct from 'success' and new.status='success')
 execute function public.record_referral_commission();
commit;
