-- Local implementation only. No transfers, approvals or paid-ledger updates.
begin;
create table public.referral_payout_details (
 user_id uuid primary key references auth.users(id),
 method text not null check (method in ('mpesa','bank')),
 masked_destination text not null check (length(masked_destination) between 4 and 100),
 encrypted_details text not null check (length(encrypted_details) between 40 and 10000),
 updated_at timestamptz not null default now()
);
create table public.referral_payout_requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 amount_minor bigint not null check (amount_minor >= 300000),
 currency text not null default 'KES' check (currency='KES'),
 method text not null check (method in ('mpesa','bank')),
 masked_destination text not null,
 encrypted_details text not null,
 status text not null default 'pending_review' check (status in ('pending_review','needs_review','paid','rejected')),
 created_at timestamptz not null default now()
);
create table public.referral_payout_items (
 commission_id uuid primary key references public.referral_commissions(id),
 request_id uuid not null references public.referral_payout_requests(id)
);
-- Raw encrypted data is NOT browser-readable, even by its owner.
alter table public.referral_payout_details enable row level security;
alter table public.referral_payout_requests enable row level security;
alter table public.referral_payout_items enable row level security;
revoke all on public.referral_payout_details,public.referral_payout_requests,public.referral_payout_items from public,anon,authenticated;
grant all on public.referral_payout_details,public.referral_payout_requests,public.referral_payout_items to service_role;

create or replace function public.get_referral_payout_status()
returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object(
  'currency','KES','details_minimum_minor',30000,'payout_minimum_minor',300000,
  'earned_pending_minor',coalesce((select sum(c.commission_amount_minor) from referral_commissions c where c.referrer_id=auth.uid() and c.currency='KES' and c.status='pending'),0),
  'available_minor',coalesce((select sum(c.commission_amount_minor) from referral_commissions c where c.referrer_id=auth.uid() and c.currency='KES' and c.status='pending' and not exists(select 1 from referral_payout_items i where i.commission_id=c.id)),0),
  'details',(select jsonb_build_object('method',d.method,'masked_destination',d.masked_destination,'updated_at',d.updated_at) from referral_payout_details d where d.user_id=auth.uid()),
  'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'amount_minor',r.amount_minor,'currency',r.currency,'method',r.method,'masked_destination',r.masked_destination,'status',r.status,'created_at',r.created_at) order by r.created_at desc) from referral_payout_requests r where r.user_id=auth.uid()),'[]'::jsonb)
 ) where auth.uid() is not null;
$$;
revoke all on function public.get_referral_payout_status() from public,anon;
grant execute on function public.get_referral_payout_status() to authenticated;

-- Only the authenticated/encrypting edge service may save raw encrypted data.
create or replace function public.save_referral_payout_details(p_user_id uuid,p_method text,p_masked_destination text,p_encrypted_details text)
returns void language plpgsql security definer set search_path=public as $$
declare v_balance bigint;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
 select coalesce(sum(commission_amount_minor),0) into v_balance from referral_commissions
 where referrer_id=p_user_id and currency='KES' and status='pending';
 if v_balance<30000 then raise exception 'Payout details unlock at KSh 300'; end if;
 if p_method not in ('mpesa','bank') then raise exception 'Invalid payout method'; end if;
 if p_masked_destination !~ '^(M-Pesa|Bank) [*]{4}[0-9]{4}$' or p_encrypted_details not like 'v1:%' then raise exception 'Invalid protected payout details'; end if;
 insert into referral_payout_details(user_id,method,masked_destination,encrypted_details)
 values(p_user_id,p_method,p_masked_destination,p_encrypted_details)
 on conflict(user_id) do update set method=excluded.method,masked_destination=excluded.masked_destination,encrypted_details=excluded.encrypted_details,updated_at=now();
end; $$;
revoke all on function public.save_referral_payout_details(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.save_referral_payout_details(uuid,text,text,text) to service_role;

create or replace function public.request_referral_payout()
returns uuid language plpgsql security definer set search_path=public as $$
declare v_owner uuid:=auth.uid(); v_amount bigint; v_id uuid; v_details referral_payout_details%rowtype;
begin
 if v_owner is null then raise exception 'Sign in required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text,0));
 select * into v_details from referral_payout_details where user_id=v_owner;
 if not found then raise exception 'Add payout details first'; end if;
 -- Lock eligible earnings until reservation completes; refunds then flag review.
 perform 1 from referral_commissions c where c.referrer_id=v_owner and c.currency='KES' and c.status='pending' for update;
 select coalesce(sum(c.commission_amount_minor),0) into v_amount from referral_commissions c
 where c.referrer_id=v_owner and c.currency='KES' and c.status='pending'
 and not exists(select 1 from referral_payout_items i where i.commission_id=c.id);
 if v_amount<300000 then raise exception 'Minimum payout is KSh 3,000'; end if;
 insert into referral_payout_requests(user_id,amount_minor,method,masked_destination,encrypted_details)
 values(v_owner,v_amount,v_details.method,v_details.masked_destination,v_details.encrypted_details) returning id into v_id;
 insert into referral_payout_items(commission_id,request_id)
 select c.id,v_id from referral_commissions c where c.referrer_id=v_owner and c.currency='KES' and c.status='pending'
 and not exists(select 1 from referral_payout_items i where i.commission_id=c.id);
 return v_id;
end; $$;
revoke all on function public.request_referral_payout() from public,anon;
grant execute on function public.request_referral_payout() to authenticated;

create or replace function public.flag_refunded_referral_payout()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.status='reversed' and old.status<>'reversed' then
  update referral_payout_requests r set status='needs_review'
  where r.id in (select i.request_id from referral_payout_items i where i.commission_id=new.id);
 end if;
 return new;
end; $$;
revoke all on function public.flag_refunded_referral_payout() from public,anon,authenticated;
create trigger on_reversed_commission_flag_payout after update of status on public.referral_commissions
 for each row execute function public.flag_refunded_referral_payout();
commit;
