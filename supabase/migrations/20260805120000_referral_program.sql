-- ============================================================================
-- Referral Program
-- ============================================================================
-- Every user gets a shareable referral code (stored on user_preferences).
-- A new account that signs up via a ?ref=CODE link claims one referral row;
-- a trigger resolves the referrer and rewards BOTH sides with +24h premium,
-- stacked on top of any existing premium time.
--
-- Flow:
--   1. Owner opens Settings -> get_or_create_referral_code() assigns a code
--   2. Friend clicks /?ref=CODE, code is remembered by the web app
--   3. Friend signs up -> app inserts one row into public.referrals
--   4. handle_referral_claimed() rewards both plans server-side
-- ============================================================================

-- 1. Referral code on the preferences row -----------------------------------
alter table public.user_preferences
  add column if not exists referral_code text;

-- Case-insensitive uniqueness, NULLs allowed (codes are assigned lazily).
create unique index if not exists idx_user_preferences_referral_code
  on public.user_preferences (upper(referral_code))
  where referral_code is not null;

-- 2. Referrals table ---------------------------------------------------------
create table if not exists public.referrals (
  id               uuid primary key default gen_random_uuid(),
  referrer_id      uuid references auth.users(id) on delete cascade,
  referred_user_id uuid not null unique references auth.users(id) on delete cascade,
  referral_code    text not null,
  status           text not null default 'pending' check (status in ('pending', 'completed', 'rewarded')),
  reward_hours     integer not null default 24,
  created_at       timestamptz not null default now(),
  rewarded_at      timestamptz
);

-- One referral claim per new account, enforced above via the unique column.
create index if not exists idx_referrals_referrer on public.referrals(referrer_id);
create index if not exists idx_referrals_status on public.referrals(status);

alter table public.referrals enable row level security;

-- Referrers see their invites; referred users see their own claim row.
drop policy if exists "Referral participants can read" on public.referrals;
create policy "Referral participants can read"
  on public.referrals for select
  using (auth.uid() = referrer_id or auth.uid() = referred_user_id);

-- A signed-in user may only claim a referral for THEMSELVES (the trigger
-- fills referrer_id/server-side state; clients cannot update rows).
drop policy if exists "Users claim own referral" on public.referrals;
create policy "Users claim own referral"
  on public.referrals for insert
  with check (auth.uid() = referred_user_id);

-- 3. Get-or-create the caller's referral code --------------------------------
create or replace function public.get_or_create_referral_code()
returns text as $$
declare
  v_code text;
begin
  select referral_code into v_code
    from public.user_preferences
   where user_id = auth.uid();

  if v_code is not null then
    return v_code;
  end if;

  -- Base code from the user id; add a numeric suffix on (rare) collision.
  v_code := upper(substr(replace(auth.uid()::text, '-', ''), 1, 8));
  while exists (select 1 from public.user_preferences where upper(referral_code) = v_code) loop
    v_code := upper(substr(replace(auth.uid()::text, '-', ''), 1, 6)) || lpad(floor(random() * 100)::text, 2, '0');
  end loop;

  update public.user_preferences
     set referral_code = v_code
   where user_id = auth.uid();

  return v_code;
end;
$$ language plpgsql security definer set search_path = public;

revoke all on function public.get_or_create_referral_code() from public;
grant execute on function public.get_or_create_referral_code() to authenticated;

-- 4. Claim handler: resolve referrer + reward both sides ---------------------
create or replace function public.handle_referral_claimed()
returns trigger as $$
declare
  v_referrer uuid;
begin
  -- Resolve the code to a referrer.
  select user_id into v_referrer
    from public.user_preferences
   where upper(referral_code) = upper(new.referral_code);

  if v_referrer is null then
    raise exception 'Invalid referral code';
  end if;

  if v_referrer = new.referred_user_id then
    raise exception 'Cannot refer yourself';
  end if;

  new.referrer_id := v_referrer;
  new.status := 'rewarded';
  new.rewarded_at := now();

  -- Referrer: +reward_hours premium, stacked on any active premium time.
  insert into public.user_plans (user_id, plan, plan_name, plan_expires_at, updated_at)
  values (
    v_referrer, 'premium', 'Premium (Referral Reward)',
    now() + make_interval(hours => new.reward_hours), now()
  )
  on conflict (user_id) do update
     set plan = 'premium',
         plan_expires_at = greatest(coalesce(user_plans.plan_expires_at, now()), now())
                           + make_interval(hours => new.reward_hours),
         updated_at = now();

  -- Referred friend: welcome bonus of the same duration.
  insert into public.user_plans (user_id, plan, plan_name, plan_expires_at, updated_at)
  values (
    new.referred_user_id, 'premium', 'Premium (Referral Welcome Bonus)',
    now() + make_interval(hours => new.reward_hours), now()
  )
  on conflict (user_id) do update
     set plan = 'premium',
         plan_expires_at = greatest(coalesce(user_plans.plan_expires_at, now()), now())
                           + make_interval(hours => new.reward_hours),
         updated_at = now();

  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists on_referral_claimed on public.referrals;
create trigger on_referral_claimed
  before insert on public.referrals
  for each row execute procedure public.handle_referral_claimed();
