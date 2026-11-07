-- Additive, disabled-by-default jackpot import pipeline. Apply only after review.
begin;
create table public.jackpot_import_control (
 provider text primary key check(provider='soccer-jackpots-api1'),
 enabled boolean not null default false,
 last_attempt_at timestamptz
);
insert into public.jackpot_import_control(provider) values('soccer-jackpots-api1');
create table public.jackpot_import_attempts (
 id uuid primary key default gen_random_uuid(),
 provider text not null check(provider='soccer-jackpots-api1'),
 reserved_at timestamptz not null default clock_timestamp(),
 outcome text not null default 'reserved' check(outcome in ('reserved','captured','http-error','timeout','transport-error','invalid-response')),
 captured_at timestamptz,
 payload jsonb check(payload is null or (jsonb_typeof(payload) in ('array','object') and octet_length(payload::text)<=8388608)),
 check((outcome='captured' and payload is not null and captured_at is not null) or (outcome<>'captured' and payload is null and captured_at is null))
);
create table public.jackpot_category_mappings (
 provider_category_id text primary key check(length(provider_category_id) between 1 and 160),
 operator text not null check(operator in ('sportpesa','betika')),
 reviewed_at timestamptz not null default clock_timestamp()
);
-- Validate the internal publication contract, never a guessed upstream schema.
create function public.jackpot_snapshot_valid(p jsonb) returns boolean language plpgsql immutable set search_path=public as $$
declare leg jsonb; opt jsonb; previous integer:=0; ids text[]:='{}'; labels text[]; stamp text;
begin
 if p->'version' is distinct from '1'::jsonb or p->>'source' is distinct from 'soccer-jackpots-api1'
  or coalesce(p->>'operator','') not in ('sportpesa','betika') then return false; end if;
 if exists(select 1 from jsonb_object_keys(p) as k(name) where name not in ('version','source','operator','providerCategoryId','providerJackpotId','title','capturedAt','closesAt','legs')) then return false; end if;
 foreach stamp in array array['providerCategoryId','providerJackpotId','title'] loop
  if jsonb_typeof(p->stamp) is distinct from 'string' or length(trim(p->>stamp))=0 or length(p->>stamp)>160 then return false; end if;
 end loop;
 foreach stamp in array array['capturedAt','closesAt'] loop
  if coalesce(p->>stamp,'') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$' then return false; end if;
  perform (p->>stamp)::timestamptz;
 end loop;
 if jsonb_typeof(p->'legs') is distinct from 'array' then return false; end if;
 if jsonb_array_length(p->'legs') not between 1 and 100 then return false; end if;
 for leg in select value from jsonb_array_elements(p->'legs') loop
  if exists(select 1 from jsonb_object_keys(leg) as k(name) where name not in ('number','fixtureId','homeTeam','awayTeam','kickoffAt','market','options')) then return false; end if;
  if jsonb_typeof(leg->'number') is distinct from 'number' or (leg->>'number')::numeric%1<>0
   or (leg->>'number')::numeric<=previous or (leg->>'number')::numeric>1000000 then return false; end if;
  previous:=(leg->>'number')::integer;
  foreach stamp in array array['fixtureId','homeTeam','awayTeam','market'] loop
   if jsonb_typeof(leg->stamp) is distinct from 'string' or length(trim(leg->>stamp))=0 or length(leg->>stamp)>160 then return false; end if;
  end loop;
  if lower(trim(leg->>'homeTeam'))=lower(trim(leg->>'awayTeam')) or leg->>'fixtureId'=any(ids) then return false; end if;
  ids:=array_append(ids,leg->>'fixtureId');
  if coalesce(leg->>'kickoffAt','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$' then return false; end if;
  perform (leg->>'kickoffAt')::timestamptz;
  if jsonb_typeof(leg->'options') is distinct from 'array' then return false; end if;
  if jsonb_array_length(leg->'options') not between 2 and 10 then return false; end if;
  labels:='{}';
  for opt in select value from jsonb_array_elements(leg->'options') loop
   if exists(select 1 from jsonb_object_keys(opt) as k(name) where name not in ('label','openingOdds')) then return false; end if;
   if jsonb_typeof(opt->'label') is distinct from 'string' or length(trim(opt->>'label'))=0 or length(opt->>'label')>40 or opt->>'label'=any(labels) then return false; end if;
   labels:=array_append(labels,opt->>'label');
   if opt->'openingOdds' is distinct from 'null'::jsonb then
    if jsonb_typeof(opt->'openingOdds') is distinct from 'number' or (opt->>'openingOdds')::double precision<=1 then return false; end if;
   end if;
  end loop;
 end loop;
 return true;
exception when others then return false;
end; $$;
revoke all on function public.jackpot_snapshot_valid(jsonb) from public,anon,authenticated;
grant execute on function public.jackpot_snapshot_valid(jsonb) to service_role;
create table public.jackpot_published_snapshots (
 operator text not null check(operator in ('sportpesa','betika')),
 provider_jackpot_id text not null check(length(provider_jackpot_id) between 1 and 160),
 source_attempt_id uuid not null references public.jackpot_import_attempts(id),
 published_at timestamptz not null default clock_timestamp(),
 snapshot jsonb not null check(public.jackpot_snapshot_valid(snapshot) and coalesce(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=262144
  and snapshot->>'source'='soccer-jackpots-api1' and snapshot->>'version'='1'
  and snapshot->>'operator'=operator and snapshot->>'providerJackpotId'=provider_jackpot_id
  and jsonb_typeof(snapshot->'legs')='array' and jsonb_array_length(snapshot->'legs') between 1 and 100,false)),
 primary key(operator,provider_jackpot_id)
);
alter table public.jackpot_import_control enable row level security;
alter table public.jackpot_import_attempts enable row level security;
alter table public.jackpot_category_mappings enable row level security;
alter table public.jackpot_published_snapshots enable row level security;
revoke all on public.jackpot_import_control,public.jackpot_import_attempts,public.jackpot_category_mappings,public.jackpot_published_snapshots from public,anon,authenticated;
grant select,insert,update,delete on public.jackpot_import_control,public.jackpot_import_attempts,public.jackpot_category_mappings,public.jackpot_published_snapshots to service_role;
-- Only intentionally published normalized records are public. Never raw captures.
grant select(operator,provider_jackpot_id,published_at,snapshot) on public.jackpot_published_snapshots to anon,authenticated;
create policy jackpot_published_read on public.jackpot_published_snapshots for select to anon,authenticated using(true);

create function public.reserve_jackpot_import() returns uuid language plpgsql security invoker set search_path=public as $$
declare control public.jackpot_import_control%rowtype; attempt uuid;
begin
 select * into control from public.jackpot_import_control where provider='soccer-jackpots-api1' for update;
 if not found or not control.enabled then return null; end if;
 -- Conservative rolling cooldown; this is NOT an assumption about provider reset TZ.
 if control.last_attempt_at is not null and clock_timestamp()<control.last_attempt_at+interval '24 hours' then return null; end if;
 update public.jackpot_import_control set enabled=false,last_attempt_at=clock_timestamp() where provider=control.provider;
 insert into public.jackpot_import_attempts(provider) values(control.provider) returning id into attempt;
 return attempt;
end; $$;
create function public.finish_jackpot_import(p_attempt_id uuid,p_outcome text,p_payload jsonb default null) returns void language plpgsql security invoker set search_path=public as $$
begin
 if p_outcome not in ('captured','http-error','timeout','transport-error','invalid-response') then raise exception 'Invalid import outcome'; end if;
 update public.jackpot_import_attempts set outcome=p_outcome,payload=case when p_outcome='captured' then p_payload else null end,
 captured_at=case when p_outcome='captured' then date_trunc('milliseconds',clock_timestamp()) else null end
 where id=p_attempt_id and outcome='reserved';
 if not found then raise exception 'Import attempt already finalized or missing'; end if;
end; $$;
create function public.publish_jackpot_snapshot(p_attempt_id uuid,p_snapshot jsonb) returns void language plpgsql security invoker set search_path=public as $$
declare capture public.jackpot_import_attempts%rowtype; mapped text;
begin
 select * into capture from public.jackpot_import_attempts where id=p_attempt_id and outcome='captured';
 if not found then raise exception 'Captured source required'; end if;
 select operator into mapped from public.jackpot_category_mappings where provider_category_id=p_snapshot->>'providerCategoryId';
 if mapped is null or mapped is distinct from p_snapshot->>'operator' then raise exception 'Reviewed category mapping required'; end if;
 if (p_snapshot->>'capturedAt')::timestamptz is distinct from capture.captured_at then raise exception 'Capture timestamp mismatch'; end if;
 insert into public.jackpot_published_snapshots(operator,provider_jackpot_id,source_attempt_id,snapshot)
 values(mapped,p_snapshot->>'providerJackpotId',p_attempt_id,p_snapshot)
 on conflict(operator,provider_jackpot_id) do update set source_attempt_id=excluded.source_attempt_id,snapshot=excluded.snapshot,published_at=clock_timestamp()
 where (public.jackpot_published_snapshots.snapshot->>'capturedAt')::timestamptz<=capture.captured_at;
 if not found then raise exception 'Older capture cannot replace publication'; end if;
end; $$;
revoke all on function public.reserve_jackpot_import(),public.finish_jackpot_import(uuid,text,jsonb),public.publish_jackpot_snapshot(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_jackpot_import(),public.finish_jackpot_import(uuid,text,jsonb),public.publish_jackpot_snapshot(uuid,jsonb) to service_role;
commit;
