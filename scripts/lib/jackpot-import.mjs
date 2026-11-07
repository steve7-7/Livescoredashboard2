// Server/manual tooling ONLY. No browser import path and no automatic scheduler.
import {buildJackpotRequest,JACKPOT_HOST as HOST} from './jackpot-endpoints.mjs';
const MAX=4*1024*1024;
export async function boundedJson(response,limit=MAX,allowEmpty=false){
 if(!response.body||Number(response.headers.get('content-length'))>limit){await response.body?.cancel().catch(()=>{});throw Error('invalid-response');}
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>limit)throw Error('invalid-response');chunks.push(part.value);}}
 catch(error){await reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
 try{const text=Buffer.concat(chunks).toString('utf8');if(allowEmpty&&!text.length)return null;return JSON.parse(text);}catch{throw Error('invalid-response');}
}
export function createJackpotStore(env,fetcher=fetch){
 let base;try{base=new URL(env.SUPABASE_URL);}catch{throw Error('Store configuration unavailable');}
 if(base.protocol!=='https:'||!base.hostname.endsWith('.supabase.co')||base.username||base.password||base.port||base.pathname!=='/'||base.search||base.hash||!env.SUPABASE_SERVICE_ROLE_KEY)throw Error('Store configuration unavailable');
 const headers={'Content-Type':'application/json',apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`};
 const rpc=async(name,args)=>{
  const response=await fetcher(new URL(`/rest/v1/rpc/${name}`,base),{method:'POST',headers,body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error('Store operation unavailable');}
  if(response.status===204||!response.body)return null;
  return boundedJson(response,65536,name!=='reserve_jackpot_import');
 };
 return {reserve:()=>rpc('reserve_jackpot_import',{}),finish:(id,outcome,payload=null)=>rpc('finish_jackpot_import',{p_attempt_id:id,p_outcome:outcome,p_payload:payload}),publish:(id,snapshot)=>rpc('publish_jackpot_snapshot',{p_attempt_id:id,p_snapshot:snapshot})};
}
export async function captureJackpotsOnce({env,store,fetcher=fetch,request={endpoint:'jackpots'}}){
 // Both explicit approval and a durable, initially disabled DB control are needed.
 if(env.JACKPOT_IMPORT_ENABLED!=='true'||env.JACKPOT_LISTING_CONFIRMED!=='true'||env.JACKPOT_STORAGE_APPROVED!=='true')return {status:'disabled'};
 const key=env.RAPIDAPI_JACKPOTS_KEY;
 if(typeof key!=='string'||key.length<20)throw Error('Dedicated provider secret unavailable');
 const url=buildJackpotRequest(request,env);
 // Reserve commits before network I/O. Never release it, including crashes/timeouts.
 const id=await store.reserve();
 if(!id)return {status:'not-reserved'};
 if(typeof id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw Error('Invalid reservation acknowledgement');
 let outcome='transport-error',payload=null;
 try{
  const response=await fetcher(url,{method:'GET',headers:{'x-rapidapi-key':key,'x-rapidapi-host':HOST,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok){outcome='http-error';await response.body?.cancel().catch(()=>{});}
  else{
   const body=await boundedJson(response);
   if(!body||typeof body!=='object'||(body.error&&body.error!==false)||(Array.isArray(body.errors)?body.errors.length>0:!!body.errors)||body.success===false)throw Error('invalid-response');
   // Raw is quarantined, not public or automatically mapped to bookmaker lists.
   const raw=JSON.parse(JSON.stringify(body).replaceAll(key,'[redacted]'));
   // Other endpoints remain distinguishable in the private ledger. Never publish these envelopes.
   payload=request.endpoint==='jackpots'?raw:{captureContract:'soccer-jackpots-endpoint-v1',endpoint:request.endpoint,query:Object.fromEntries(url.searchParams),data:raw};outcome='captured';
  }
 }catch(error){outcome=['AbortError','TimeoutError'].includes(error?.name)?'timeout':error?.message==='invalid-response'?'invalid-response':'transport-error';}
 // Persistence errors are NOT a reason to repeat the provider request.
 await store.finish(id,outcome,payload);
 return {status:outcome,attemptId:id};
}
