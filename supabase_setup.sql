-- Run this once in your Supabase SQL Editor:
-- Dashboard → SQL Editor → New Query → paste & run

-- 1. User plans table (tracks free/premium + expiry)
create table if not exists public.user_plans (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  plan        text not null default 'free' check (plan in ('free', 'premium')),
  plan_expires_at timestamptz,
  updated_at  timestamptz not null default now()
);

alter table public.user_plans enable row level security;

-- Users can only read/write their own plan
create policy "Users read own plan"
  on public.user_plans for select
  using (auth.uid() = user_id);

create policy "Users upsert own plan"
  on public.user_plans for insert
  with check (auth.uid() = user_id);

create policy "Users update own plan"
  on public.user_plans for update
  using (auth.uid() = user_id);

-- 2. Payment logs table (audit trail for Paystack payments)
create table if not exists public.payment_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users(id) on delete cascade,
  provider    text not null default 'paystack',
  reference   text not null,
  amount      integer not null,
  currency    text not null default 'KES',
  plan        text not null,
  expires_at  timestamptz,
  created_at  timestamptz not null default now()
);

alter table public.payment_logs enable row level security;

create policy "Users read own payments"
  on public.payment_logs for select
  using (auth.uid() = user_id);

create policy "Users insert own payments"
  on public.payment_logs for insert
  with check (auth.uid() = user_id);

-- 3. Auto-create user plan on signup
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.user_plans (user_id, plan, plan_expires_at)
  values (new.id, 'free', null)
  on conflict (user_id) do nothing;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
