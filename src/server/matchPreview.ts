// Server-only raster preview renderer. It accepts verified provider facts, not
// client-supplied asset URLs. Reuses the existing API function/Hobby slot.
import {createElement as h} from 'react';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {espnCrestUrl,type MatchFacts,matchProgress} from '../nba-nfl/seo/matchFacts.js';
const MAX_CREST_BYTES=512*1024;
export async function readCrest(value:unknown,fetcher:typeof fetch=fetch):Promise<string|undefined>{
 const url=espnCrestUrl(value);if(!url)return;
 try{
  const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(4000)});
  const mime=response.headers.get('content-type')?.split(';')[0];
  if(!response.ok||!['image/png','image/jpeg','image/webp'].includes(mime??'')||Number(response.headers.get('content-length'))>MAX_CREST_BYTES||!response.body)return;
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.length;if(size>MAX_CREST_BYTES){await reader.cancel();return;}chunks.push(chunk.value);}}finally{reader.releaseLock();}
  const bytes=Buffer.concat(chunks);
  if(!bytes.length)return;
  return `data:${mime};base64,${bytes.toString('base64')}`;
 }catch{/* Logo failures must not make a valid match unshareable. */}
}
export async function renderMatchPreview({home,away,competition,facts}: {home:string;away:string;competition:string;facts:MatchFacts}):Promise<Buffer>{
 const [{default:satori},{Resvg}]=await Promise.all([import('satori'),import('@resvg/resvg-js')]);
 const css=readFileSync(resolve(process.cwd(),'src/styles/theme.css'),'utf8');
 const color=(name:string)=>{const token=css.match(new RegExp(`--${name}:\\s*([^;]+);`));if(!token)throw Error('Preview theme token missing');return token[1].trim();};
 const font=readFileSync(resolve(process.cwd(),'node_modules/@fontsource/oswald/files/oswald-latin-600-normal.woff'));
 const [homeLogo,awayLogo]=await Promise.all([readCrest(facts.homeLogo),readCrest(facts.awayLogo)]);
 const progress=matchProgress(facts);
 const score=progress==='Final'&&facts.homeScore!=null&&facts.awayScore!=null?`${facts.homeScore} – ${facts.awayScore}`:'VS';
 const team=(name:string,logo?:string)=>h('div',{style:{display:'flex',flexDirection:'column',alignItems:'center',width:410,gap:24}},
  logo?h('img',{src:logo,width:168,height:168,style:{objectFit:'contain'}}):h('div',{style:{display:'flex',alignItems:'center',justifyContent:'center',width:168,height:168,borderRadius:84,backgroundColor:color('surface-raised'),fontSize:64}},name.trim().slice(0,2).toUpperCase()),
  h('div',{style:{fontSize:42,textAlign:'center',lineHeight:1.2}},name.slice(0,100)));
 const element=(logos:boolean)=>h('div',{style:{display:'flex',flexDirection:'column',boxSizing:'border-box',width:1200,height:630,padding:50,backgroundColor:color('background-deep'),color:color('foreground'),fontFamily:'Oswald',justifyContent:'space-between'}},
  h('div',{style:{display:'flex',justifyContent:'space-between',fontSize:30,color:color('accent')}},h('span',null,'SCOREHUB'),h('span',null,competition)),
  h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between'}},team(home,logos?homeLogo:undefined),h('div',{style:{fontSize:48,color:color('accent')}},score),team(away,logos?awayLogo:undefined)),
  h('div',{style:{display:'flex',justifyContent:'space-between',fontSize:26}},h('span',null,progress??'Match details'),h('span',null,facts.startDate?`${new Date(facts.startDate).toISOString().slice(0,16).replace('T',' ')} UTC`: 'Scores · Team comparisons · Play-by-play')));
 const render=async(logos:boolean)=>{const svg=await satori(element(logos),{width:1200,height:630,fonts:[{name:'Oswald',data:font,weight:600,style:'normal'}],loadAdditionalAsset:async()=>undefined});return Buffer.from(new Resvg(svg).render().asPng());};
 try{return await render(true);}catch{return render(false);}
}
