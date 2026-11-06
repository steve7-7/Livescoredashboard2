-- Forward-only change: preserve historical premium awards; never backfill cash.
-- Deploy only after reviewing payout/refund operations. This records pending
-- cash commission, NOT a transfer or an automatically withdrawable balance.
begin;

alter table public.referrals alter column reward_hours set default 0;
create or replace function public.handle_referral_claimed()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_referrer uuid;
begin
  select user_id into v_referrer from public.user_preferences
   where upper(referral_code) = upper(new.referral_code);
  if v_referrer is null then raise exception 'Invalid referral code'; end if;
  if v_referrer = new.referred_user_id then raise exception 'Cannot refer yourself'; end if;
  if exists (select 1 from public.payment_logs where user_id = new.referred_user_id and status = 'success' and plan = 'premium') then
    raise exception 'Referral must be claimed before the first premium purchase';
  end if;
  new.referrer_id := v_referrer;
  new.status := 'pending';
  new.reward_hours := 0;
  new.rewarded_at := null;
  new.created_at := now();
  return new;
end; $$;
revoke all on function public.handle_referral_claimed() from public, anon, authenticated;
-- Restrict claims to attribution fields: no forged referrer, rewards, or dates.
revoke insert, update, delete on public.referrals from anon, authenticated;
grant select on public.referrals to authenticated;
grant insert (referral_code, referred_user_id) on public.referrals to authenticated;

create table public.referral_commissions (
  id uuid primary key default gen_random_uuid(),
  referral_id uuid not null references public.referrals(id),
  referrer_id uuid not null references auth.users(id),
  referred_user_id uuid not null references auth.users(id),
  payment_id uuid not null unique references public.payment_logs(id),
  payment_reference text not null unique,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  purchase_amount_minor bigint not null check (purchase_amount_minor > 0),
  rate_basis_points integer not null default 1500 check (rate_basis_points = 1500),
  commission_amount_minor bigint not null check (commission_amount_minor >= 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'reversed')),
  created_at timestamptz not null default now(),
  check (referrer_id <> referred_user_id)
);
create index referral_commissions_owner on public.referral_commissions(referrer_id, created_at desc);
alter table public.referral_commissions enable row level security;
revoke all on public.referral_commissions from public, anon, authenticated;
-- Buyers do not see their referrer's earnings. No browser writes or payout RPC.
grant select on public.referral_commissions to authenticated;
grant all on public.referral_commissions to service_role;
create policy "Referrers read own commissions" on public.referral_commissions
 for select to authenticated using (auth.uid() = referrer_id);

-- AFTER INSERT runs inside the SAME transaction as grant_premium_for_reference.
-- Its unique payment claim means verify-payment + webhook races/retries cannot
-- double-credit. Existing edge endpoints and RPC signatures stay unchanged.
create or replace function public.record_referral_commission()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_referral public.referrals%rowtype;
begin
  if new.status <> 'success' or new.plan <> 'premium' or new.provider <> 'paystack' or new.amount <= 0 then return new; end if;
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
create trigger on_verified_payment_referral_commission after insert on public.payment_logs
 for each row execute function public.record_referral_commission();

-- If the trusted payment record is refunded/invalidated, it no longer earns.
-- Already-paid reversals require manual reconciliation (no automatic clawback).
create or replace function public.reverse_referral_commission()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'success' then
    update public.referral_commissions set status = 'reversed'
      where payment_id = new.id and status <> 'reversed';
  end if;
  return new;
end; $$;
revoke all on function public.reverse_referral_commission() from public, anon, authenticated;
create trigger on_payment_refund_reverse_commission after update of status on public.payment_logs
 for each row execute function public.reverse_referral_commission();
commit;
