-- Compatibility for the inspected production legacy schema. Additive: keep
-- referred_id/reward_days/completed_at and all historical code/earning rows.
begin;
-- The August schema already has the modern columns/RPCs; leave it unchanged.
do $compat$ begin
if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='referrals' and column_name='referred_id') then return; end if;
alter table public.user_preferences add column if not exists referral_code text;
create unique index if not exists idx_user_preferences_referral_code on public.user_preferences(upper(referral_code)) where referral_code is not null;
alter table public.referrals add column if not exists referred_user_id uuid references auth.users(id) on delete cascade;
alter table public.referrals add column if not exists reward_hours integer not null default 0;
alter table public.referrals add column if not exists rewarded_at timestamptz;
update public.referrals set referred_user_id=referred_id where referred_user_id is null;
update public.referrals set reward_hours=reward_days*24,rewarded_at=completed_at;
alter table public.referrals alter column referred_user_id set not null;
create unique index if not exists referrals_referred_user_id_unique on public.referrals(referred_user_id);
alter table public.referrals alter column reward_days set default 0;
-- Abort instead of guessing ownership of an ambiguous legacy invite code.
do $$ begin
 if exists(select 1 from public.referral_codes where is_active=true group by upper(regexp_replace(code,'[^a-zA-Z0-9]','','g')) having count(distinct user_id)>1) then
  raise exception 'Ambiguous legacy referral codes; review required';
 end if;
end; $$;
insert into public.user_preferences(user_id,referral_code)
select distinct on(user_id) user_id,upper(regexp_replace(code,'[^a-zA-Z0-9]','','g'))
 from public.referral_codes where is_active=true order by user_id,created_at,id
on conflict(user_id) do update set referral_code=coalesce(user_preferences.referral_code,excluded.referral_code);

create or replace function public.sync_legacy_referral_columns()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_owner uuid;
begin
 if new.referred_user_id is not null and new.referred_id is not null and new.referred_user_id<>new.referred_id then raise exception 'Referral identity mismatch'; end if;
 new.referred_user_id:=coalesce(new.referred_user_id,new.referred_id);
 new.referred_id:=new.referred_user_id;
 new.reward_days:=0;
 new.referral_code:=upper(regexp_replace(new.referral_code,'[^a-zA-Z0-9]','','g'));
 if not exists(select 1 from user_preferences where upper(referral_code)=new.referral_code) then
  select user_id into v_owner from referral_codes where is_active=true and upper(regexp_replace(code,'[^a-zA-Z0-9]','','g'))=new.referral_code limit 1;
  if v_owner is not null then select referral_code into new.referral_code from user_preferences where user_id=v_owner; end if;
 end if;
 return new;
end; $$;
revoke all on function public.sync_legacy_referral_columns() from public,anon,authenticated;
create trigger a_sync_legacy_referral_columns before insert on public.referrals for each row execute function public.sync_legacy_referral_columns();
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
create trigger on_referral_claimed before insert on public.referrals for each row execute function public.handle_referral_claimed();
alter table public.referrals enable row level security;
drop policy if exists "Users insert referrals" on public.referrals;
drop policy if exists "Users read own referrals" on public.referrals;
create policy "Referral participants can read" on public.referrals for select to authenticated using(auth.uid()=referrer_id or auth.uid()=referred_user_id);
create policy "Users claim own referral" on public.referrals for insert to authenticated with check(auth.uid()=referred_user_id);
revoke insert,update,delete on public.referrals from anon,authenticated;
grant select on public.referrals to authenticated;
grant insert(referral_code,referred_user_id) on public.referrals to authenticated;

create or replace function public.get_or_create_referral_code()
returns text language plpgsql security definer set search_path=public as $$
declare v_owner uuid:=auth.uid(); v_code text;
begin
 if v_owner is null then raise exception 'Sign in required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text,1));
 insert into user_preferences(user_id) values(v_owner) on conflict(user_id) do nothing;
 select referral_code into v_code from user_preferences where user_id=v_owner;
 if v_code is not null then return v_code; end if;
 loop
  v_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
  exit when not exists(select 1 from user_preferences where upper(referral_code)=v_code)
    and not exists(select 1 from referral_codes where upper(regexp_replace(code,'[^a-zA-Z0-9]','','g'))=v_code);
 end loop;
 update user_preferences set referral_code=v_code where user_id=v_owner;
 return v_code;
end; $$;
revoke all on function public.get_or_create_referral_code() from public,anon;
grant execute on function public.get_or_create_referral_code() to authenticated;

-- Retain legacy signatures but eliminate arbitrary-user calls and day rewards.
create or replace function public.get_or_create_referral_code(p_user_id uuid)
returns text language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or p_user_id<>auth.uid() then raise exception 'Own account only'; end if;
 return public.get_or_create_referral_code();
end; $$;
revoke all on function public.get_or_create_referral_code(uuid) from public,anon;
grant execute on function public.get_or_create_referral_code(uuid) to authenticated;
create or replace function public.complete_referral(p_referral_code text,p_referred_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if auth.uid() is null or p_referred_id<>auth.uid() then raise exception 'Own account only'; end if;
 insert into referrals(referral_code,referred_user_id) values(p_referral_code,p_referred_id)
 on conflict(referred_user_id) do nothing returning id into v_id;
 return jsonb_build_object('success',v_id is not null,'referral_id',v_id,'message','Referral linked; rewards require verified purchases');
end; $$;
revoke all on function public.complete_referral(text,uuid) from public,anon;
grant execute on function public.complete_referral(text,uuid) to authenticated;
end; $compat$;
commit;
