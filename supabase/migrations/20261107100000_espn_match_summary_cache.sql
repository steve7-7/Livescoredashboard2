-- Optional sports-data cache only. No auth, entitlement, payment or referral changes.
begin;
create table public.espn_match_cache (
 scope text not null check(scope in ('basketball','nfl')),
 league text not null,
 event_id text not null check(event_id ~ '^[0-9]{1,15}$'),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=2097152),
 fetched_at timestamptz not null,
 fresh_until timestamptz not null,
 stale_until timestamptz not null,
 primary key(scope,league,event_id),
 check((scope='basketball' and league in ('nba','wnba','nbl','euroleague','mens-college-basketball','womens-college-basketball')) or (scope='nfl' and league in ('nfl','college-football'))),
 check(coalesce(coalesce(payload#>>'{header,id}',payload#>>'{header,competitions,0,id}')=event_id,false)),
 check(fresh_until>fetched_at and fresh_until<=fetched_at+interval '24 hours'),
 check(stale_until>=fresh_until and stale_until<=fetched_at+interval '30 days')
);
create index espn_match_cache_expiry on public.espn_match_cache(stale_until);
alter table public.espn_match_cache enable row level security;
revoke all on public.espn_match_cache from public,anon,authenticated;
grant select,insert,update,delete on public.espn_match_cache to service_role;
-- Do not let a slower request overwrite a newer verified snapshot.
create function public.save_espn_match_snapshot(p_scope text,p_league text,p_event_id text,p_payload jsonb,p_fetched_at timestamptz,p_fresh_until timestamptz,p_stale_until timestamptz)
returns void language plpgsql security invoker set search_path=public as $$
begin
 if p_fetched_at>clock_timestamp()+interval '5 seconds' then raise exception 'Future snapshot rejected'; end if;
 insert into public.espn_match_cache(scope,league,event_id,payload,fetched_at,fresh_until,stale_until)
 values(p_scope,p_league,p_event_id,p_payload,p_fetched_at,p_fresh_until,p_stale_until)
 on conflict(scope,league,event_id) do update set payload=excluded.payload,fetched_at=excluded.fetched_at,fresh_until=excluded.fresh_until,stale_until=excluded.stale_until
 where espn_match_cache.fetched_at<=excluded.fetched_at;
end; $$;
revoke all on function public.save_espn_match_snapshot(text,text,text,jsonb,timestamptz,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.save_espn_match_snapshot(text,text,text,jsonb,timestamptz,timestamptz,timestamptz) to service_role;
commit;
