// @vitest-environment node
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
let db:PGlite;
const owner='00000000-0000-0000-0000-000000000001',buyer='00000000-0000-0000-0000-000000000002',other='00000000-0000-0000-0000-000000000003';
const read=(name:string)=>readFileSync(name,'utf8');
const rows=async(query:string)=>(await db.query(query)).rows as Record<string,any>[];
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key,created_at timestamptz default now());
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,public to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`);
 for(const table of ['user_preferences','user_plans','payment_logs'])await db.exec(read('supabase_setup.sql').match(new RegExp(`create table if not exists public\\.${table} \\([\\s\\S]*?\\n\\);`))![0]);
 await db.exec(`create table referrals(id uuid primary key default gen_random_uuid(),referrer_id uuid not null references auth.users(id),referred_id uuid not null unique references auth.users(id),referral_code text not null,status text not null default 'pending',reward_days integer not null default 3,created_at timestamptz not null default now(),completed_at timestamptz);
 create table referral_codes(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id),code text not null,created_at timestamptz default now(),is_active boolean default true);
 create table referral_earnings(id uuid default gen_random_uuid(),user_id uuid,referral_id uuid,days_earned integer);
 alter table referrals enable row level security;
 create policy "Users insert referrals" on referrals for insert with check(true);
 create policy "Users read own referrals" on referrals for select using(auth.uid()=referrer_id or auth.uid()=referred_id);
 insert into auth.users(id) values('${owner}'),('${buyer}'),('${other}');
 insert into referral_codes(user_id,code,created_at) values('${owner}','SCORE-ABC123','2026-10-01'),('${owner}','SCORE-SECOND','2026-10-02');`);
 for(const name of ['20260918120000_harden_premium_rls','20261105185000_legacy_referral_compatibility','20261105190000_referral_cash_commissions','20261105193000_private_referral_dashboard','20261106010000_referral_payout_requests','20261106020000_verified_pending_payment_activation'])await db.exec(read(`supabase/migrations/${name}.sql`));
},30000);
afterAll(async()=>{await db?.close();});
describe('production legacy schema upgrade',()=>{
 it('preserves legacy codes and exposes an owner-only no-argument code RPC',async()=>{
  expect(await rows('select * from referral_codes')).toHaveLength(2);
  await db.exec(`set role authenticated;set request.jwt.claim.sub='${owner}'`);
  expect((await rows('select get_or_create_referral_code() as code'))[0].code).toBe('SCOREABC123');
  await expect(rows(`select get_or_create_referral_code('${buyer}')`)).rejects.toThrow('Own account only');
  await db.exec('reset role');
 });
 it('accepts a sanitised legacy alias through the new claim API with no premium/day award',async()=>{
  await db.exec(`set role authenticated;set request.jwt.claim.sub='${buyer}'`);
  await db.exec(`insert into referrals(referral_code,referred_user_id) values('SCORESECOND','${buyer}')`);
  await db.exec('reset role');
  const [claim]=await rows(`select * from referrals where referred_user_id='${buyer}'`);
  expect(claim.referred_id).toBe(buyer);expect(claim.referrer_id).toBe(owner);
  expect(claim.reward_days).toBe(0);expect(claim.reward_hours).toBe(0);
  expect(await rows('select * from user_plans')).toHaveLength(0);expect(await rows('select * from referral_earnings')).toHaveLength(0);
 });
 it('eliminates permissive legacy insert access and arbitrary-user reward RPCs',async()=>{
  await db.exec(`set role authenticated;set request.jwt.claim.sub='${owner}'`);
  await expect(rows(`select complete_referral('SCOREABC123','${other}')`)).rejects.toThrow('Own account only');
  await expect(db.exec(`insert into referrals(referral_code,referred_user_id) values('SCOREABC123','${other}')`)).rejects.toThrow('row-level security');
  await db.exec('reset role;set role anon');
  await expect(rows('select get_or_create_referral_code()')).rejects.toThrow('permission denied');
  await db.exec('reset role');
 });
 it('supports the merged commission, dashboard and payout RPCs after upgrade',async()=>{
  await db.query('select grant_premium_for_reference($1,$2,$3,$4)',[buyer,'legacy-upgrade-payment',10000,'KES']);
  expect(Number((await rows('select commission_amount_minor from referral_commissions'))[0].commission_amount_minor)).toBe(1500);
  await db.exec(`set role authenticated;set request.jwt.claim.sub='${owner}'`);
  expect((await rows('select * from get_referral_dashboard()'))[0].current_plan).toBe('premium');
  const [status]=await rows('select get_referral_payout_status() as data');
  expect(status.data.details_minimum_minor).toBe(30000);expect(status.data.payout_minimum_minor).toBe(300000);
  await db.exec('reset role');
 });
});
