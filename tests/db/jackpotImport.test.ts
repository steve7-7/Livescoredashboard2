// @vitest-environment node
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,expect,it} from 'vitest';
let db:PGlite;
beforeAll(async()=>{db=new PGlite();await db.exec('create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');await db.exec(readFileSync('supabase/migrations/20261107170000_jackpot_snapshot_import.sql','utf8'));},30000);
afterAll(async()=>{await db?.close();});
it('starts disabled and denies all browser access to quota, raw captures, mappings and mutations',async()=>{
 expect((await db.query('select reserve_jackpot_import() as id')).rows[0]).toEqual({id:null});
 for(const role of ['anon','authenticated']){
  await db.exec(`set role ${role}`);
  for(const table of ['jackpot_import_control','jackpot_import_attempts','jackpot_category_mappings'])await expect(db.query(`select * from ${table}`)).rejects.toThrow('permission denied');
  await expect(db.query('select reserve_jackpot_import()')).rejects.toThrow('permission denied');
  await expect(db.query("select finish_jackpot_import('11111111-1111-4111-8111-111111111111','timeout')")).rejects.toThrow('permission denied');
  await expect(db.query("select publish_jackpot_snapshot('11111111-1111-4111-8111-111111111111','{}')")).rejects.toThrow('permission denied');
  await expect(db.query('select source_attempt_id from jackpot_published_snapshots')).rejects.toThrow('permission denied');
  await expect(db.query("delete from jackpot_published_snapshots")).rejects.toThrow('permission denied');
  await db.exec('reset role');
 }
});
it('reserves once, disables itself, and never frees a consumed attempt on failure or manual re-enable within 24 hours',async()=>{
 await db.exec("set role service_role;update jackpot_import_control set enabled=true;");
 const results=await Promise.all([db.query<{id:string|null}>('select reserve_jackpot_import() as id'),db.query<{id:string|null}>('select reserve_jackpot_import() as id')]);
 const ids=results.map(result=>result.rows[0].id).filter(Boolean);expect(ids).toHaveLength(1);
 await db.query("select finish_jackpot_import($1,'timeout')",[ids[0]]);
 await db.exec('update jackpot_import_control set enabled=true');
 expect((await db.query('select reserve_jackpot_import() as id')).rows[0]).toEqual({id:null});
 await expect(db.query("select finish_jackpot_import($1,'captured','{}')",[ids[0]])).rejects.toThrow('already finalized');
 expect((await db.query('select count(*)::int as count from jackpot_import_attempts')).rows[0]).toEqual({count:1});
 await db.exec('reset role');
});
it('publishes only from captured sources and reviewed category mappings, keeping raw data private',async()=>{
 await db.exec("set role service_role;update jackpot_import_control set last_attempt_at=clock_timestamp()-interval '25 hours',enabled=true");
 const id=(await db.query<{id:string}>('select reserve_jackpot_import() as id')).rows[0].id;
 await db.query("select finish_jackpot_import($1,'captured',$2::jsonb)",[id,JSON.stringify({sample:'quarantined test data'})]);
 const captured=(await db.query<{captured_at:Date}>('select captured_at from jackpot_import_attempts where id=$1',[id])).rows[0].captured_at.toISOString();
 const snapshot={version:1,source:'soccer-jackpots-api1',operator:'sportpesa',providerJackpotId:'test-edition',providerCategoryId:'test-category',capturedAt:captured,title:'Test publication',closesAt:'2026-11-08T12:00:00Z',legs:[{number:1,fixtureId:'test-fixture',homeTeam:'Home',awayTeam:'Away',kickoffAt:'2026-11-08T13:00:00Z',market:'1X2',options:[{label:'1',openingOdds:2},{label:'X',openingOdds:null}]}]};
 await expect(db.query('select publish_jackpot_snapshot($1,$2::jsonb)',[id,JSON.stringify(snapshot)])).rejects.toThrow('Reviewed category');
 await db.query("insert into jackpot_category_mappings(provider_category_id,operator) values ('test-category','sportpesa')");
 await expect(db.query('select publish_jackpot_snapshot($1,$2::jsonb)',[id,JSON.stringify({...snapshot,legs:[{number:1}]})])).rejects.toThrow('check constraint');
 await expect(db.query('select publish_jackpot_snapshot($1,$2::jsonb)',[id,JSON.stringify({...snapshot,rawPrivatePayload:{notPublic:true}})])).rejects.toThrow('check constraint');
 await db.query('select publish_jackpot_snapshot($1,$2::jsonb)',[id,JSON.stringify(snapshot)]);
 await expect(db.query('select publish_jackpot_snapshot($1,$2::jsonb)',[id,JSON.stringify({...snapshot,operator:'betika'})])).rejects.toThrow('Reviewed category');
 await db.exec('reset role;set role anon');
 expect((await db.query('select operator,provider_jackpot_id,snapshot from jackpot_published_snapshots')).rows).toHaveLength(1);
 await expect(db.query('select payload from jackpot_import_attempts')).rejects.toThrow('permission denied');
 await db.exec('reset role');
});
