// SERVER ONLY: no cache credentials or database access may enter browser code.
import {MATCH_LEAGUES,matchIdentity} from '../nba-nfl/seo/matchSeo.js';
import {verifiedEspnMatch} from '../nba-nfl/seo/verifyMatch.js';
export interface MatchKey {scope:string;league:string;eventId:string;}
export interface MatchSnapshot extends MatchKey {payload:any;fetchedAt:string;freshUntil:string;staleUntil:string;}
export interface SummaryStore {get(key:MatchKey):Promise<MatchSnapshot|null>;put(row:MatchSnapshot):Promise<void>;remove(key:MatchKey):Promise<void>;}
type CacheFailure='timeout'|'transport'|'response'|`http-${number}`;
class CacheHttpError extends Error {constructor(public status:number){super('Cache HTTP failure');}}
function cacheFailure(error:unknown):CacheFailure{
 if(error instanceof CacheHttpError)return `http-${error.status}`;
 if(error instanceof Error&&['TimeoutError','AbortError'].includes(error.name))return 'timeout';
 return error instanceof TypeError?'transport':'response';
}
export interface CacheDiagnostics {readFailure?:CacheFailure;writeFailure?:CacheFailure;read:'disabled'|'miss'|'unavailable'|'invalid'|'expired'|'hit';write?:'stored'|'unavailable';}
export interface SummaryResult {cache?:CacheDiagnostics;status:200|404|503;payload?:any;state:'fresh'|'stale'|'unavailable';source?:'espn'|'supabase';fetchedAt?:string;freshUntil?:string;}
const MAX_BYTES=1024*1024;
async function boundedBody(response:Response,limit:number):Promise<Buffer>{
 if(Number(response.headers.get('content-length'))>limit||!response.body){await response.body?.cancel().catch(()=>{});throw Error('Summary size invalid');}
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.length;if(size>limit)throw Error('Summary too large');chunks.push(chunk.value);}}
 catch(error){await reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
 return Buffer.concat(chunks);
}
export async function boundedJson(response:Response,limit=MAX_BYTES):Promise<any>{return JSON.parse((await boundedBody(response,limit)).toString('utf8'));}
async function finishCacheMutation(response:Response){
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw new CacheHttpError(response.status);}
 // Void RPCs/DELETE may return 204, an empty body or JSON null. Complete the
 // bounded response before acknowledging persistence and release the connection.
 if(response.body)await boundedBody(response,16384);
}
export function snapshotLifetime(payload:any){
 const status=payload?.header?.competitions?.[0]?.status?.type;
 if(/POSTPON|SUSPEND|DELAY/.test(status?.name??''))return {fresh:30000,stale:300000};
 if(status?.state==='post')return {fresh:86400000,stale:30*86400000};
 if(status?.state==='pre')return {fresh:300000,stale:6*3600000};
 return {fresh:30000,stale:300000};
}
function validRow(row:MatchSnapshot|null,key:MatchKey,now:number):row is MatchSnapshot{
 if(!row||row.scope!==key.scope||row.league!==key.league||row.eventId!==key.eventId||!verifiedEspnMatch(row.payload,key.eventId,key.league))return false;
 const fetched=Date.parse(row.fetchedAt),fresh=Date.parse(row.freshUntil),stale=Date.parse(row.staleUntil),ttl=snapshotLifetime(row.payload);
 return Number.isFinite(fetched)&&fetched<=now+5000&&fresh>fetched&&fresh<=fetched+ttl.fresh&&stale>=fresh&&stale<=fetched+ttl.stale&&now<stale&&Buffer.byteLength(JSON.stringify(row.payload))<=MAX_BYTES;
}
export function createSummaryStore(env:Record<string,string|undefined>=process.env,fetcher:typeof fetch=fetch):SummaryStore|undefined{
 if(env.ESPN_MATCH_CACHE_ENABLED!=='true'||!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY)return;
 let base:URL;
 try{base=new URL(env.SUPABASE_URL);if(base.protocol!=='https:'||!base.hostname.endsWith('.supabase.co')||base.username||base.password||base.port||base.pathname!=='/')return;}catch{return;}
 const headers={apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json'};
 const query=(key:MatchKey)=>new URLSearchParams({scope:`eq.${key.scope}`,league:`eq.${key.league}`,event_id:`eq.${key.eventId}`}).toString();
 // Large cached summary bodies need bounded read headroom; mutations stay short.
 const request=(path:string,init:RequestInit={})=>fetcher(new URL(`/rest/v1/${path}`,base),{...init,headers,redirect:'error',signal:AbortSignal.timeout(init.method?1000:2000)});
 return {
  async get(key){const res=await request(`espn_match_cache?${query(key)}&limit=1`);if(!res.ok){await res.body?.cancel().catch(()=>{});throw new CacheHttpError(res.status);}const rows=await boundedJson(res,MAX_BYTES*2+16384),r=Array.isArray(rows)?rows[0]:null;return r?{scope:r.scope,league:r.league,eventId:r.event_id,payload:r.payload,fetchedAt:r.fetched_at,freshUntil:r.fresh_until,staleUntil:r.stale_until}:null;},
  async put(row){const res=await request('rpc/save_espn_match_snapshot',{method:'POST',body:JSON.stringify({p_scope:row.scope,p_league:row.league,p_event_id:row.eventId,p_payload:row.payload,p_fetched_at:row.fetchedAt,p_fresh_until:row.freshUntil,p_stale_until:row.staleUntil})});await finishCacheMutation(res);},
  async remove(key){const res=await request(`espn_match_cache?${query(key)}`,{method:'DELETE'});await finishCacheMutation(res);},
 };
}
export async function getVerifiedSummary(key:MatchKey,options:{store?:SummaryStore;fetcher?:typeof fetch;now?:()=>number;preferredHost?:'site'|'web'}={}):Promise<SummaryResult>{
 if(!matchIdentity(key.scope,key.league,key.eventId))return {status:404,state:'unavailable'};
 const fetcher=options.fetcher??fetch,now=options.now??Date.now;
 const store=options.store??createSummaryStore();
 const cache:CacheDiagnostics={read:store?'miss':'disabled'};
 let cached:MatchSnapshot|null=null;
 try{cached=await store?.get(key)??null;if(cached)cache.read='invalid';}catch(error){cache.read='unavailable';cache.readFailure=cacheFailure(error);/* Optional cache failures cannot break ESPN. */}
 if(!validRow(cached,key,now()))cached=null;
 else cache.read=now()<Date.parse(cached.freshUntil)?'hit':'expired';
 if(cached&&now()<Date.parse(cached.freshUntil))return {cache,status:200,payload:cached.payload,state:'fresh',source:'supabase',fetchedAt:cached.fetchedAt,freshUntil:cached.freshUntil};
 try{
  const host=options.preferredHost==='web'?'site.web.api.espn.com':'site.api.espn.com';
  const response=await fetcher(`https://${host}/apis/site/v2/sports/${MATCH_LEAGUES[key.league].path}/summary?event=${key.eventId}`,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(response.status===400||response.status===404){try{await store?.remove(key);}catch{}return {status:404,state:'unavailable'};}
  if(!response.ok){if(response.status===429||response.status>=500)throw Error('ESPN temporarily unavailable');return {status:503,state:'unavailable'};}
  const payload=await boundedJson(response);
  if(!verifiedEspnMatch(payload,key.eventId,key.league)){try{await store?.remove(key);}catch{}return {status:404,state:'unavailable'};}
  // Never persist transport freshness metadata that a provider might echo.
  delete payload._scorehubCache;
  const fetched=now(),ttl=snapshotLifetime(payload);
  const row={...key,payload,fetchedAt:new Date(fetched).toISOString(),freshUntil:new Date(fetched+ttl.fresh).toISOString(),staleUntil:new Date(fetched+ttl.stale).toISOString()};
  try{if(store){await store.put(row);cache.write='stored';}}catch(error){cache.write='unavailable';cache.writeFailure=cacheFailure(error);/* Missing migration/configuration is fail-open for fresh data. */}
  return {cache,status:200,payload,state:'fresh',source:'espn',fetchedAt:row.fetchedAt,freshUntil:row.freshUntil};
 }catch{
  if(cached&&validRow(cached,key,now()))return {cache,status:200,payload:cached.payload,state:'stale',source:'supabase',fetchedAt:cached.fetchedAt,freshUntil:cached.freshUntil};
  return {status:503,state:'unavailable'};
 }
}
// Coalesce within a server instance; durable reads are shared across instances.
const pending=new Map<string,Promise<SummaryResult>>();
export function loadVerifiedSummary(key:MatchKey,preferredHost:'site'|'web'='site'):Promise<SummaryResult>{
 const id=`${key.scope}:${key.league}:${key.eventId}:${preferredHost}`;
 let task=pending.get(id);if(!task){task=getVerifiedSummary(key,{preferredHost}).finally(()=>pending.delete(id));pending.set(id,task);}return task;
}
export function summaryBody(result:SummaryResult){return {...result.payload,_scorehubCache:{state:result.state,fetchedAt:result.fetchedAt,freshUntil:result.freshUntil,source:result.source}};}
export function summaryCacheControl(result:SummaryResult,cap=30){return result.state==='stale'?'no-store':`public, s-maxage=${Math.max(0,Math.min(cap,Math.floor((Date.parse(result.freshUntil??'')-Date.now())/1000)||0))}`;}
