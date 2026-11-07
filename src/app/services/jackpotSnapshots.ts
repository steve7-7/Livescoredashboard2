import {jackpotSnapshotsEnabled} from './jackpotFeature';
// Public normalized snapshots only. This reader cannot contact the paid provider.
import {projectId,publicAnonKey} from '/utils/supabase/info';
import {validateJackpotSnapshot} from '../../../shared/jackpotSnapshot.mjs';
export type JackpotOperator='sportpesa'|'betika';
export interface SavedJackpot {
 version:number;source:string;operator:JackpotOperator;providerCategoryId:string;providerJackpotId:string;
 title:string;capturedAt:string;closesAt:string;
 legs:Array<{number:number;fixtureId:string;homeTeam:string;awayTeam:string;kickoffAt:string;market:string;options:Array<{label:string;openingOdds:number|null}>}>;
}
export async function loadPublishedJackpots(operator:JackpotOperator,signal?:AbortSignal):Promise<SavedJackpot[]>{
 if(!jackpotSnapshotsEnabled())return [];
 if(!['sportpesa','betika'].includes(operator))throw Error('Unsupported jackpot operator');
 const url=new URL(`https://${projectId}.supabase.co/rest/v1/jackpot_published_snapshots`);
 url.search=new URLSearchParams({select:'operator,provider_jackpot_id,snapshot',operator:`eq.${operator}`,order:'published_at.desc',limit:'5'}).toString();
 const controller=new AbortController();const abort=()=>controller.abort();
 if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(abort,8000);
 try{
 const response=await fetch(url,{method:'GET',headers:{apikey:publicAnonKey,Authorization:`Bearer ${publicAnonKey}`},redirect:'error',signal:controller.signal});
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error('Saved jackpots unavailable');}
 if(!response.body||Number(response.headers.get('content-length'))>2*1024*1024){await response.body?.cancel().catch(()=>{});throw Error('Saved jackpot size invalid');}
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.length;if(size>2*1024*1024)throw Error('Saved jackpot size invalid');chunks.push(chunk.value);}}
 catch(error){await reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 const rows=JSON.parse(new TextDecoder().decode(bytes));if(!Array.isArray(rows)||rows.length>5)throw Error('Saved jackpot response invalid');
 const seen=new Set<string>();
 return rows.map(row=>{
  const snapshot=validateJackpotSnapshot(row.snapshot) as SavedJackpot;
  if(snapshot.operator!==operator||row.operator!==operator||row.provider_jackpot_id!==snapshot.providerJackpotId||seen.has(snapshot.providerJackpotId))throw Error('Saved jackpot identity invalid');
  seen.add(snapshot.providerJackpotId);return snapshot;
 });
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
