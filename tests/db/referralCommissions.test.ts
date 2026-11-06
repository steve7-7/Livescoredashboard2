// @vitest-environment node
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,beforeEach,describe,expect,it} from 'vitest';

let db:PGlite;
const owner='00000000-0000-0000-0000-000000000001';
const buyer='00000000-0000-0000-0000-000000000002';
const outsider='00000000-0000-0000-0000-000000000003';
const sql=(path:string)=>readFileSync(path,'utf8');
const rows=async(query:string)=>(await db.query(query)).rows as Record<string,any>[];
const grant=(ref:string,amount=10000,currency='KES')=>db.query(`select public.grant_premium_for_reference($1,$2,$3,$4)`,[buyer,ref,amount,currency]);
const claim=()=>db.query(`insert into referrals(referral_code,referred_user_id) values ('INVITE',$1)`,[buyer]);
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create table auth.users(id uuid primary key, created_at timestamptz default now(), email text, raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth, public to authenticated, anon;
 grant execute on function auth.uid() to authenticated, anon;`);
 const setup=sql('supabase_setup.sql');
 for(const table of ['user_preferences','user_plans','payment_logs']){
  const statement=setup.match(new RegExp(`create table if not exists public\\.${table} \\([\\s\\S]*?\\n\\);`))![0];
  await db.exec(statement);
 }
 await db.exec(sql('supabase/migrations/20260805120000_referral_program.sql'));
 await db.exec(sql('supabase/migrations/20260918120000_harden_premium_rls.sql'));
 await db.exec(sql('supabase/migrations/20261105190000_referral_cash_commissions.sql'));
 await db.exec(sql('supabase/migrations/20261105193000_private_referral_dashboard.sql'));
},30000);
afterAll(async()=>{await db?.close();});
beforeEach(async()=>{
 await db.exec(`reset role; truncate auth.users cascade;
 insert into auth.users(id) values ('${owner}'),('${buyer}'),('${outsider}');
 insert into user_preferences(user_id,referral_code) values ('${owner}','INVITE');`);
});
describe('purchase-based cash commission database contracts',()=>{
 it('links the referral without granting either person premium, overriding forged reward fields',async()=>{
  await db.exec(`insert into referrals(referral_code,referred_user_id,referrer_id,reward_hours,status) values ('INVITE','${buyer}','${outsider}',999,'rewarded')`);
  expect(await rows('select * from user_plans')).toHaveLength(0);
  const [referral]=await rows('select * from referrals');
  expect(referral.referrer_id).toBe(owner);expect(referral.reward_hours).toBe(0);expect(referral.status).toBe('pending');
 });
 it('credits every purchase once, not each verification replay, and keeps currencies separate',async()=>{
  await claim();await grant('first');await grant('first');await grant('repeat');await grant('usd',99,'USD');
  const commissions=await rows('select currency,commission_amount_minor from referral_commissions order by created_at,id');
  expect(commissions).toHaveLength(3);
  expect(commissions.filter(row=>row.currency==='KES').map(row=>Number(row.commission_amount_minor))).toEqual([1500,1500]);
  expect(Number(commissions.find(row=>row.currency==='USD')!.commission_amount_minor)).toBe(14);
  expect(await rows('select * from payment_logs')).toHaveLength(3);
 });
 it('does not pay for unlinked buyers, failed payments, free awards or zero charges',async()=>{
  await grant('unlinked');
  expect(await rows('select * from referral_commissions')).toHaveLength(0);
  await db.exec('truncate payment_logs cascade');await claim();
  for(const [ref,plan,status,amount] of [['failed','premium','failed',10000],['free','free','success',10000],['zero','premium','success',0]]){
   await db.query('insert into payment_logs(user_id,reference,plan,status,amount) values ($1,$2,$3,$4,$5)',[buyer,ref,plan,status,amount]);
  }
  expect(await rows('select * from referral_commissions')).toHaveLength(0);
 });
 it('rejects self-referrals, invalid codes and attribution after a purchase',async()=>{
  await expect(db.query(`insert into referrals(referral_code,referred_user_id) values ('INVITE',$1)`,[owner])).rejects.toThrow('Cannot refer yourself');
  await expect(db.query(`insert into referrals(referral_code,referred_user_id) values ('NOPE',$1)`,[buyer])).rejects.toThrow('Invalid referral code');
  await grant('before-claim');await expect(claim()).rejects.toThrow('before the first premium purchase');
 });
 it('atomically rolls back the commission if the payment transaction rolls back',async()=>{
  await claim();await db.exec('begin');await grant('rollback');await db.exec('rollback');
  expect(await rows('select * from referral_commissions')).toHaveLength(0);
  expect(await rows('select * from payment_logs')).toHaveLength(0);
  expect(await rows('select * from user_plans')).toHaveLength(0);
 });
 it('reverses commission on a recorded refund, without re-crediting a status replay',async()=>{
  await claim();await grant('refund');
  await db.exec(`update payment_logs set status='refunded' where reference='refund'; update payment_logs set status='success' where reference='refund'`);
  const ledger=await rows('select status from referral_commissions');
  expect(ledger).toEqual([{status:'reversed'}]);
 });
 it('lets authenticated users claim only for themselves without forging reward columns',async()=>{
  await db.exec(`set role authenticated; set request.jwt.claim.sub='${buyer}'`);
  await expect(db.query(`insert into referrals(referral_code,referred_user_id,reward_hours) values ('INVITE',$1,999)`,[buyer])).rejects.toThrow('permission denied');
  await expect(db.query(`insert into referrals(referral_code,referred_user_id) values ('INVITE',$1)`,[outsider])).rejects.toThrow('row-level security');
  await claim();
  const [referral]=await rows('select status,reward_hours from referrals');
  expect(referral).toEqual({status:'pending',reward_hours:0});
  await db.exec('reset role');
 });
 it('restricts earnings reads to the referrer and prevents browser writes/RPC grants',async()=>{
  await claim();await grant('secure');
  await db.exec(`set role authenticated; set request.jwt.claim.sub='${buyer}'`);
  expect(await rows('select * from referral_commissions')).toHaveLength(0);
  await db.exec(`set request.jwt.claim.sub='${owner}'`);
  expect(await rows('select * from referral_commissions')).toHaveLength(1);
  await expect(db.exec(`update referral_commissions set status='paid'`)).rejects.toThrow('permission denied');
  await expect(grant('forged')).rejects.toThrow('permission denied');
  await db.exec('reset role');
 });
 it('returns only anonymous referral records, actual registration times, plans and currency totals to the owner',async()=>{
  await db.exec(`update auth.users set created_at='2026-10-01T08:15:00Z',email='private@example.test',raw_user_meta_data='{"name":"Private Name"}' where id='${buyer}'`);
  await claim();await grant('dashboard-kes');await grant('dashboard-usd',99,'USD');
  await db.exec(`set role authenticated; set request.jwt.claim.sub='${owner}'`);
  const result=await rows('select * from get_referral_dashboard()');
  expect(result).toHaveLength(1);
  expect(result[0].current_plan).toBe('premium');
  expect(new Date(result[0].registered_at).toISOString()).toBe('2026-10-01T08:15:00.000Z');
  expect(result[0].commission_rate_basis_points).toBe(1500);
  expect(result[0].commissions).toEqual([
   {currency:'KES',pending_minor:1500,paid_minor:0,reversed_minor:0,purchases:1},
   {currency:'USD',pending_minor:14,paid_minor:0,reversed_minor:0,purchases:1},
  ]);
  const serialized=JSON.stringify(result);
  for(const secret of [buyer,'private@example.test','Private Name','dashboard-kes'])expect(serialized).not.toContain(secret);
  await db.exec(`set request.jwt.claim.sub='${buyer}'`);
  expect(await rows('select * from get_referral_dashboard()')).toHaveLength(0);
  await db.exec(`set request.jwt.claim.sub='${outsider}'`);
  expect(await rows('select * from get_referral_dashboard()')).toHaveLength(0);
  await db.exec('reset role; set role anon');
  await expect(rows('select * from get_referral_dashboard()')).rejects.toThrow('permission denied');
  await db.exec('reset role');
 });
 it('shows an expired or never-purchased referred account as Free without inventing commission',async()=>{
  await claim();
  await db.exec(`set role authenticated; set request.jwt.claim.sub='${owner}'`);
  expect((await rows('select * from get_referral_dashboard()'))[0]).toMatchObject({current_plan:'free',commissions:[]});
  await db.exec('reset role');await grant('expired');
  await db.exec(`update user_plans set plan_expires_at=now()-interval '1 hour'; set role authenticated; set request.jwt.claim.sub='${owner}'`);
  expect((await rows('select * from get_referral_dashboard()'))[0].current_plan).toBe('free');
  expect(await rows('select * from get_referral_dashboard(1,100)')).toHaveLength(0);
  await db.exec('reset role');
 });

});
