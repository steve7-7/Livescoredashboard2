// @vitest-environment node
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
let db:PGlite;
const payload=JSON.stringify({header:{id:'401999'}});
beforeAll(async()=>{db=new PGlite();await db.exec('create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');await db.exec(readFileSync('supabase/migrations/20261107100000_espn_match_summary_cache.sql','utf8'));},30000);
afterAll(async()=>{await db?.close();});
describe('isolated ESPN cache database permissions and writes',()=>{
 it('denies browser reads, writes and cache-verification RPC calls',async()=>{
  for(const role of ['anon','authenticated']){
   await db.exec(`set role ${role}`);
   await expect(db.query('select * from public.espn_match_cache')).rejects.toThrow('permission denied');
   await expect(db.query(`select save_espn_match_snapshot('basketball','nba','401999',$1::jsonb,now(),now()+interval '5 minutes',now()+interval '6 hours')`,[payload])).rejects.toThrow('permission denied');
   await db.exec('reset role');
  }
 });
 it('allows service-only snapshots and prevents older results overwriting newer ones',async()=>{
  await db.exec('set role service_role');
  await db.query(`select save_espn_match_snapshot('basketball','nba','401999',$1::jsonb,now()-interval '1 minute',now()+interval '4 minutes',now()+interval '5 hours')`,[payload]);
  const first=(await db.query('select fetched_at from espn_match_cache')).rows[0];
  await db.query(`select save_espn_match_snapshot('basketball','nba','401999',$1::jsonb,now()-interval '2 minutes',now()+interval '3 minutes',now()+interval '5 hours')`,[payload]);
  expect((await db.query('select fetched_at from espn_match_cache')).rows[0]).toEqual(first);await db.exec('reset role');
 });
 it('rejects payload/key mismatch, future verification timestamps and unbounded expiry',async()=>{
  await expect(db.query(`select save_espn_match_snapshot('basketball','nba','402000',$1::jsonb,now(),now()+interval '5 minutes',now()+interval '6 hours')`,[payload])).rejects.toThrow('check constraint');
  await expect(db.query(`select save_espn_match_snapshot('basketball','nba','401999',$1::jsonb,now()+interval '1 hour',now()+interval '2 hours',now()+interval '3 hours')`,[payload])).rejects.toThrow('Future snapshot');
  await expect(db.query(`select save_espn_match_snapshot('basketball','nba','401999',$1::jsonb,now(),now()+interval '5 minutes',now()+interval '100 days')`,[payload])).rejects.toThrow('check constraint');
 });
});
