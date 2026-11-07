// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {createSummaryStore,getVerifiedSummary,loadVerifiedSummary,snapshotLifetime,summaryBody,type MatchSnapshot,type SummaryStore} from '../../src/server/espnMatchCache';
const key={scope:'basketball',league:'nba',eventId:'401999'};
const time=Date.parse('2026-11-07T12:00:00Z');
const payload=()=>({header:{id:key.eventId,league:{slug:'nba'},competitions:[{id:key.eventId,status:{type:{state:'in',name:'STATUS_IN_PROGRESS'}},competitors:[{homeAway:'home',team:{id:'1',displayName:'Boston Celtics'},score:'40'},{homeAway:'away',team:{id:'2',displayName:'New York Knicks'},score:'39'}]}]}});
function row(age=0):MatchSnapshot{const ttl=snapshotLifetime(payload()),fetched=time-age;return {...key,payload:payload(),fetchedAt:new Date(fetched).toISOString(),freshUntil:new Date(fetched+ttl.fresh).toISOString(),staleUntil:new Date(fetched+ttl.stale).toISOString()};}
function store(value:MatchSnapshot|null=null):SummaryStore{return {get:vi.fn(async()=>value),put:vi.fn(async()=>{}),remove:vi.fn(async()=>{})};}
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe('optional verified ESPN durable cache',()=>{
 it('uses a fresh validated snapshot without an ESPN request',async()=>{
  const db=store(row()),fetcher=vi.fn();const result=await getVerifiedSummary(key,{store:db,fetcher,now:()=>time});
  expect(result.state).toBe('fresh');expect(result.source).toBe('supabase');expect(fetcher).not.toHaveBeenCalled();expect(result.cache).toEqual({read:'hit'});
 });
 it('stores only a verified response and strips provider-supplied freshness claims',async()=>{
  const db=store(),data={...payload(),_scorehubCache:{state:'stale',source:'forged'}};
  const result=await getVerifiedSummary(key,{store:db,fetcher:vi.fn(async()=>new Response(JSON.stringify(data))),now:()=>time});
  expect(result.status).toBe(200);expect(db.put).toHaveBeenCalledOnce();expect(result.payload._scorehubCache).toBeUndefined();
  expect(summaryBody(result)._scorehubCache.state).toBe('fresh');expect(result.cache).toEqual({read:'miss',write:'stored'});
 });
 it.each([429,500,503])('serves clearly marked stale data on temporary HTTP %i failures',async(status)=>{
  const db=store(row(60000));const result=await getVerifiedSummary(key,{store:db,fetcher:vi.fn(async()=>new Response('',{status})),now:()=>time});
  expect(result.status).toBe(200);expect(result.state).toBe('stale');expect(result.fetchedAt).toBe(row(60000).fetchedAt);expect(db.put).not.toHaveBeenCalled();
 });
 it('falls back during an outage but never past the stale limit',async()=>{
  const fetcher=vi.fn(async()=>{throw Error('offline');});
  expect((await getVerifiedSummary(key,{store:store(row(60000)),fetcher,now:()=>time})).state).toBe('stale');
  expect((await getVerifiedSummary(key,{store:store(row(300001)),fetcher,now:()=>time})).status).toBe(503);
 });
 it.each([400,404])('invalidates HTTP %i fixtures instead of resurrecting stale records',async(status)=>{
  const db=store(row(60000));const result=await getVerifiedSummary(key,{store:db,fetcher:vi.fn(async()=>new Response('',{status})),now:()=>time});
  expect(result.status).toBe(404);expect(result.payload).toBeUndefined();expect(db.remove).toHaveBeenCalledWith(key);
 });
 it('rejects mismatched upstream identities and does not overwrite a prior snapshot',async()=>{
  const data=payload();data.header.id='402000';const db=store(row(60000));
  const result=await getVerifiedSummary(key,{store:db,fetcher:vi.fn(async()=>new Response(JSON.stringify(data))),now:()=>time});
  expect(result.status).toBe(404);expect(db.put).not.toHaveBeenCalled();expect(db.remove).toHaveBeenCalled();
 });
 it.each(['wrong-key','wrong-id','future','extended-ttl'])('revalidates and rejects %s cached data',async(kind)=>{
  const data=row();if(kind==='wrong-key')data.league='wnba';if(kind==='wrong-id')data.payload.header.id='402000';
  if(kind==='future')data.fetchedAt=new Date(time+3600000).toISOString();if(kind==='extended-ttl')data.freshUntil=new Date(time+3600000).toISOString();
  const fetcher=vi.fn(async()=>{throw Error('offline');});
  expect((await getVerifiedSummary(key,{store:store(data),fetcher,now:()=>time})).status).toBe(503);expect(fetcher).toHaveBeenCalled();
 });
 it('distinguishes expired and rejected rows from successful reuse without exposing payloads in diagnostics',async()=>{
  const fetcher=vi.fn(async()=>new Response(JSON.stringify(payload())));
  const expired=await getVerifiedSummary(key,{store:store(row(60000)),fetcher,now:()=>time});
  expect(expired.cache).toEqual({read:'expired',write:'stored'});
  const invalid=row();invalid.eventId='402000';
  const rejected=await getVerifiedSummary(key,{store:store(invalid),fetcher,now:()=>time});
  expect(rejected.cache).toEqual({read:'invalid',write:'stored'});
  expect(summaryBody(rejected)).not.toHaveProperty('cache');
 });
 it('classifies timeouts separately without exposing underlying error text',async()=>{
  const db=store();vi.mocked(db.get).mockRejectedValue(Object.assign(Error('private timeout detail'),{name:'TimeoutError'}));
  const result=await getVerifiedSummary(key,{store:db,fetcher:vi.fn(async()=>new Response(JSON.stringify(payload()))),now:()=>time});
  expect(result.cache).toEqual({read:'unavailable',readFailure:'timeout',write:'stored'});
  expect(JSON.stringify(result)).not.toContain('private timeout detail');
 });
 it('tolerates cache failures without breaking fresh ESPN reads',async()=>{
  const db=store();vi.mocked(db.get).mockRejectedValue(Error('missing table'));vi.mocked(db.put).mockRejectedValue(Error('offline'));
  const result=await getVerifiedSummary(key,{store:db,fetcher:vi.fn(async()=>new Response(JSON.stringify(payload()))),now:()=>time});
  expect(result.status).toBe(200);expect(result.cache).toEqual({read:'unavailable',write:'unavailable',readFailure:'response',writeFailure:'response'});
  expect(summaryBody(result)._scorehubCache).not.toHaveProperty('cache');
  expect(JSON.stringify(result)).not.toContain('missing table');
 });
 it('does not fall back on authentication errors or oversized unverified responses',async()=>{
  for(const response of [new Response('',{status:403}),new Response('x',{headers:{'Content-Length':'2000000'}})]){
   expect((await getVerifiedSummary(key,{store:store(),fetcher:vi.fn(async()=>response),now:()=>time})).status).toBe(503);
  }
 });
 it('rejects invalid match routes before touching cache or provider',async()=>{
  const db=store(),fetcher=vi.fn();expect((await getVerifiedSummary({...key,eventId:'../bad'},{store:db,fetcher})).status).toBe(404);
  expect(db.get).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
 });
 it('uses live/upcoming/final lifetimes without inventing a live polling schedule',()=>{
  const data=payload();expect(snapshotLifetime(data).fresh).toBe(30000);
  data.header.competitions[0].status.type.state='pre';expect(snapshotLifetime(data).fresh).toBe(300000);
  data.header.competitions[0].status.type.state='post';expect(snapshotLifetime(data).fresh).toBe(86400000);
  data.header.competitions[0].status.type.name='STATUS_POSTPONED';expect(snapshotLifetime(data).fresh).toBe(30000);
 });
});
describe('service-only Supabase REST adapter',()=>{
 const env={ESPN_MATCH_CACHE_ENABLED:'true',SUPABASE_URL:'https://cache-test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-only-test-token'};
 it('stays disabled by default, without keys, or with unsafe configured origins',()=>{
  expect(createSummaryStore({})).toBeUndefined();expect(createSummaryStore({...env,ESPN_MATCH_CACHE_ENABLED:'false'})).toBeUndefined();
  expect(createSummaryStore({...env,SUPABASE_SERVICE_ROLE_KEY:''})).toBeUndefined();
  expect(createSummaryStore({...env,SUPABASE_URL:'https://evil.test'})).toBeUndefined();
 });
 it('allows a bounded slow snapshot body without using the shorter write deadline',async()=>{
  const fetcher=vi.fn(async(_url:URL,init?:RequestInit)=>new Response(new ReadableStream({start(controller){
   const abort=()=>{clearTimeout(timer);controller.error(Error('Cache body deadline exceeded'));};
   const timer=setTimeout(()=>{init?.signal?.removeEventListener('abort',abort);controller.enqueue(new TextEncoder().encode('[]'));controller.close();},1100);
   init?.signal?.addEventListener('abort',abort,{once:true});
  }})));
  expect(await createSummaryStore(env,fetcher)!.get(key)).toBeNull();
 });
 it('does not acknowledge a cache write whose response body failed',async()=>{
  const adapter=createSummaryStore(env,vi.fn(async()=>new Response(new ReadableStream({start(controller){controller.error(Error('acknowledgement interrupted'));}}))))!;
  await expect(adapter.put(row())).rejects.toThrow('acknowledgement interrupted');
 });
 it('accepts completed void responses but bounds mutation bodies and releases failed responses',async()=>{
  for(const response of [new Response(null,{status:204}),new Response(''),new Response('null')]){
   await expect(createSummaryStore(env,vi.fn(async()=>response))!.put(row())).resolves.toBeUndefined();
   expect(response.body===null||response.bodyUsed).toBe(true);
  }
  const cancel=vi.fn();const response=new Response(new ReadableStream({cancel}),{status:503});
  await expect(createSummaryStore(env,vi.fn(async()=>response))!.get(key)).rejects.toThrow('Cache HTTP failure');expect(cancel).toHaveBeenCalledOnce();
  const tooLarge=new Response('x'.repeat(16385));
  await expect(createSummaryStore(env,vi.fn(async()=>tooLarge))!.put(row())).rejects.toThrow('Summary too large');
 });
 it('keeps reads at two seconds and mutations at one second',async()=>{
  const deadlines=vi.spyOn(AbortSignal,'timeout');
  try{
   const adapter=createSummaryStore(env,vi.fn(async()=>new Response('[]')))!;
   await adapter.get(key);await adapter.put(row());await adapter.remove(key);
   expect(deadlines.mock.calls.map(([milliseconds])=>milliseconds)).toEqual([2000,1000,1000]);
  }finally{deadlines.mockRestore();}
 });
 it('uses server headers, the race-safe RPC and fixed table queries',async()=>{
  const fetcher=vi.fn(async(_url:URL,_init?:RequestInit)=>new Response('[]'));
  const adapter=createSummaryStore(env,fetcher)!;expect(await adapter.get(key)).toBeNull();await adapter.put(row());await adapter.remove(key);
  expect(String(fetcher.mock.calls[0][0])).toContain('/rest/v1/espn_match_cache?scope=eq.basketball');
  expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({Authorization:'Bearer server-only-test-token'});
  expect(String(fetcher.mock.calls[1][0])).toContain('/rpc/save_espn_match_snapshot');
  expect(fetcher.mock.calls[1][1]?.redirect).toBe('error');expect(fetcher.mock.calls[2][1]?.method).toBe('DELETE');
 });
});

describe('instance request coalescing',()=>{
 it('shares a pending provider read for identical validated keys',async()=>{
  vi.stubEnv('ESPN_MATCH_CACHE_ENABLED','false');let finish!:(value:Response)=>void;
  const fetcher=vi.fn(()=>new Promise<Response>(resolve=>{finish=resolve;}));vi.stubGlobal('fetch',fetcher);
  const one=loadVerifiedSummary(key),two=loadVerifiedSummary(key);
  await vi.waitFor(()=>expect(fetcher).toHaveBeenCalledOnce());finish(new Response(JSON.stringify(payload())));
  const results=await Promise.all([one,two]);expect(results[0]).toBe(results[1]);expect(results[0].status).toBe(200);
 });
});
