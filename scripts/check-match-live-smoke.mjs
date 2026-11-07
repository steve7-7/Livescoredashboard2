// Read-only rollout check. Fixed public origin and previously verified provider IDs;
// no credentials, cache invalidation, database writes or general-purpose proxy.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const ORIGIN='https://scorehub.hyper.co.ke';
const FIXTURES=[{scope:'basketball',league:'nba',path:'basketball/nba',id:'401909287',home:'Atlanta Hawks',away:'Washington Wizards',slug:'atlanta-hawks-vs-washington-wizards'},{scope:'basketball',league:'nba',path:'basketball/nba',id:'401909293'},{scope:'basketball',league:'nba',path:'basketball/nba',id:'401909938',home:'Indiana Pacers',away:'Denver Nuggets',slug:'indiana-pacers-vs-denver-nuggets'},{scope:'nfl',league:'nfl',path:'football/nfl',id:'401873037'}];
const MAX_BYTES=4*1024*1024;
export function assertPng(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<33||bytes.length>MAX_BYTES||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.toString('ascii',12,16)!=='IHDR'||bytes.readUInt32BE(16)!==1200||bytes.readUInt32BE(20)!==630)throw Error('Expected a bounded 1200×630 PNG');
}
export function assertSummary(body,id){
 const meta=body?._scorehubCache;
 if(String(body?.header?.id)!==id||meta?.state!=='fresh'||!['espn','supabase'].includes(meta?.source)||!Number.isFinite(Date.parse(meta?.fetchedAt))||!(Date.parse(meta?.freshUntil)>Date.now()))throw Error('Expected identity-verified fresh summary metadata');
 return meta;
}
export function assertMatchHtml(html,fixture){
 const canonical=`${ORIGIN}/${fixture.scope}/match/${fixture.league}/${fixture.id}/${fixture.slug}`;
 if(!html.includes(`<link rel="canonical" href="${canonical}"`)||!html.includes('"@type":"SportsEvent"')||!html.includes(fixture.home)||!html.includes(fixture.away)||!/<h[12]\b/.test(html))throw Error('Expected verified team names, canonical and SportsEvent in server HTML');
}
async function read(url){
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000)});
 if(response.status!==200||!response.body)throw Error(`HTTP ${response.status} for ${url.pathname}`);
 let size=0;const chunks=[];
 for await(const chunk of response.body){size+=chunk.length;if(size>MAX_BYTES)throw Error('Public smoke response exceeds limit');chunks.push(Buffer.from(chunk));}
 return {response,bytes:Buffer.concat(chunks)};
}
export function assertReuse(first,next){
 // A concurrent verified refresh may advance the row between requests. It
 // must not move backward, but exact timestamp equality is not an SLA.
 if(next.source!=='supabase'||Date.parse(next.fetchedAt)<Date.parse(first.fetchedAt))throw Error(`Database reuse failed: ${first.source}/${first.fetchedAt} -> ${next.source}/${next.fetchedAt}; read=${next.cacheRead??'unknown'}, write=${next.cacheWrite??'unknown'}, readFailure=${next.readFailure??'none'}, writeFailure=${next.writeFailure??'none'}`);
}
export async function run(){
 const errors=[];
 for(const fixture of FIXTURES){
  try{
   let first;
   for(const host of ['site','web']){
    const url=new URL('/api/espn',ORIGIN);
    url.search=new URLSearchParams({path:`site/v2/sports/${fixture.path}/summary`,event:fixture.id,host,limit:host==='site'?'997':'998'});
    const {response,bytes}=await read(url);
    const meta={...assertSummary(JSON.parse(bytes.toString('utf8')),fixture.id),cacheRead:response.headers.get('x-scorehub-cache-read'),cacheWrite:response.headers.get('x-scorehub-cache-write'),readFailure:response.headers.get('x-scorehub-cache-read-failure'),writeFailure:response.headers.get('x-scorehub-cache-write-failure')};
    if(response.headers.get('x-scorehub-data-state')!=='fresh')throw Error('Missing HTTP freshness contract');
    if(first&&Date.parse(first.freshUntil)>Date.now()+1000)assertReuse(first,meta);
    first=meta;
    console.log(`::notice::${fixture.league}/${fixture.id} summary: ${meta.source}, verified ${meta.fetchedAt}, read=${meta.cacheRead??'unknown'}, write=${meta.cacheWrite??'none'}`);
   }
  }catch(error){errors.push(`${fixture.league}/${fixture.id} summary: ${error.message}`);}
  if(fixture.slug)try{
   const {response,bytes}=await read(new URL(`/${fixture.scope}/match/${fixture.league}/${fixture.id}/${fixture.slug}`,ORIGIN));
   if(!response.headers.get('content-type')?.startsWith('text/html')||response.headers.get('x-scorehub-data-state')!=='fresh'||response.headers.get('x-scorehub-data-source')!=='supabase')throw Error('Expected fresh database-backed HTML');
   assertMatchHtml(bytes.toString('utf8'),fixture);
   console.log(`::notice::${fixture.league}/${fixture.id} HTML: verified canonical, team names and SportsEvent, source=supabase`);
  }catch(error){errors.push(`${fixture.league}/${fixture.id} HTML: ${error.message}`);}
  try{
   const {response,bytes}=await read(new URL(`/${fixture.scope}/match-image/${fixture.league}/${fixture.id}`,ORIGIN));
   if(!response.headers.get('content-type')?.startsWith('image/png'))throw Error('Preview Content-Type is not image/png');
   if(response.headers.get('x-scorehub-data-state')!=='fresh')throw Error('Preview is not based on fresh verified data');
   assertPng(bytes);
   console.log(`${fixture.league}/${fixture.id} public PNG: 1200×630, ${bytes.length} bytes`);
  }catch(error){errors.push(`${fixture.league}/${fixture.id} image: ${error.message}`);}
 }
 if(errors.length)throw Error(errors.join('; '));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))run().catch(error=>{console.error(`::error::${error.message.replace(/[\r\n]/g,' ')}`);process.exitCode=1;});
