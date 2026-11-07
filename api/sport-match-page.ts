import {parse} from 'parse5';
import {loadVerifiedSummary,summaryCacheControl} from '../src/server/espnMatchCache.js';
import {matchFactsFromEspn,espnCrestUrl} from '../src/nba-nfl/seo/matchFacts.js';
import {matchUrlPath,matchTeamSlug} from '../src/nba-nfl/seo/matchUrl.js';
import {verifiedEspnMatch} from '../src/nba-nfl/seo/verifyMatch.js';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {SITE_URL} from '../src/utils/siteUrl.js';
import {MATCH_LEAGUES,MATCH_COMPETITIONS,buildMatchSeo,escapeMatchHtml,matchHead,matchIdentity,httpsOrigin,type MatchSeo} from '../src/nba-nfl/seo/matchSeo.js';
interface RequestLike {method?:string;query?:Record<string,string|string[]|undefined>;headers?:Record<string,string|string[]|undefined>;}
interface ResponseLike {status(code:number):ResponseLike;setHeader(name:string,value:string):ResponseLike;send(body:string|Uint8Array):unknown;end():unknown;}
const list=(value:unknown):any[]=>Array.isArray(value)?value:[];
const param=(req:RequestLike,key:string)=>typeof req.query?.[key]==='string'?req.query[key] as string:'';
function origin(){return httpsOrigin(process.env.VITE_SITE_URL||SITE_URL);}
export function matchDocument(shell:string,seo:MatchSeo,body:string){
 // Remove the shared shell's home metadata only in this response, never on disk.
 const clean=shell.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi,'')
 .replace(/<meta\b[^>]*>/gi,tag=>/\b(?:name|property)\s*=\s*["'](?:description|robots|keywords|og:[^"']+|twitter:[^"']+)["']/i.test(tag)?'':tag)
 .replace(/<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/gi,'')
 .replace(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi,'');
 const document=clean.replace('</head>',`${matchHead(seo)}\n</head>`);
 // Production shells already contain the prerendered home page. Replace the
 // root contents using parser offsets, not a regex that matches only empties.
 const findRoot=(node:any):any=>node.tagName==='div'&&node.attrs?.some((attr:any)=>attr.name==='id'&&attr.value==='root')?node:(node.childNodes??[]).map(findRoot).find(Boolean);
 const root=findRoot(parse(document,{sourceCodeLocationInfo:true}));
 const location=root?.sourceCodeLocation;
 if(!location?.startTag||!location?.endTag)throw Error('Match app shell root missing');
 return document.slice(0,location.startTag.endOffset)+body+document.slice(location.endTag.startOffset);
}
function snapshot(seo:MatchSeo,payload:any,fetchedAt?:string,stale=false){
 const cachedAt=stale?fetchedAt:undefined;
 const e=escapeMatchHtml;
 const competition=payload?.header?.competitions?.[0];
 const teams=list(competition?.competitors);
 const home=teams.find(team=>team.homeAway==='home'),away=teams.find(team=>team.homeAway==='away');
 const crumb=seo.breadcrumbs.map((item,index)=>index===seo.breadcrumbs.length-1?`<span aria-current="page">${e(item.name)}</span>`:`<a href="${e(item.url)}">${e(item.name)}</a>`).join(' / ');
 const facts=matchFactsFromEspn(payload);
 const crest=(url:string|undefined,name:unknown)=>url?`<img src="${e(url)}" alt="${e(name)} crest" width="96" height="96">`:'';
 const stats=list(payload?.boxscore?.teams);
 const hStats=list(stats.find(team=>String(team.team?.id)===String(home?.team?.id))?.statistics);
 const aStats=list(stats.find(team=>String(team.team?.id)===String(away?.team?.id))?.statistics);
 const comparisons=hStats.flatMap(left=>{const right=aStats.find(stat=>stat.name===left.name);return left.name&&right&&left.displayValue!=null&&right.displayValue!=null?[`<tr><td>${e(left.displayValue)}</td><th scope="row">${e(left.label??left.displayName??left.name)}</th><td>${e(right.displayValue)}</td></tr>`]:[];});
 return `<main class="sh-root"><nav aria-label="Breadcrumb">${crumb}</nav><h1>${e(seo.breadcrumbs.at(-1)?.name)} · Match details</h1>${seo.indexable||cachedAt?`<p>${e(seo.description)}</p>${fetchedAt&&!stale?`<p>ESPN data · Last verified <time datetime="${e(fetchedAt)}">${e(fetchedAt)}</time></p>`:''}${cachedAt?`<p role="status">Cached ESPN snapshot from <time datetime="${e(cachedAt)}">${e(cachedAt)}</time>. Current match status is unavailable; these are not live updates.</p>`:''}<p>${cachedAt?'Cached match state':e(competition?.status?.type?.shortDetail??competition?.status?.type?.detail??'')}</p><h2>${crest(espnCrestUrl(facts.homeLogo),home?.team?.displayName)}${e(home?.team?.displayName)} ${e(home?.score??'—')} – ${e(away?.score??'—')} ${e(away?.team?.displayName)}${crest(espnCrestUrl(facts.awayLogo),away?.team?.displayName)}</h2>${competition?.venue?.fullName?`<p>${e(competition.venue.fullName)}</p>`:''}${comparisons.length?`<section><h2>Team comparison</h2><table><tbody>${comparisons.join('')}</tbody></table></section>`:''}`:'<p>Verified ESPN match information is currently unavailable.</p>'}<a href="${e(seo.breadcrumbs[1].url)}">Back to ${e(seo.breadcrumbs[1].name)}</a></main>`;
}
async function matchSitemap(res:ResponseLike,head:boolean){
 const base=origin();
 const results=await Promise.allSettled(Object.entries(MATCH_LEAGUES).map(async([league,config])=>{
  const response=await fetch(`https://site.api.espn.com/apis/site/v2/sports/${config.path}/scoreboard`,{signal:AbortSignal.timeout(8_000),headers:{Accept:'application/json'}});
  if(!response.ok)throw Error('Scoreboard unavailable');
  const data:any=await response.json();
  return list(data.events).filter(event=>matchIdentity(config.scope,league,String(event.id))&&verifiedEspnMatch({header:{id:event.id,competitions:event.competitions}},String(event.id),league)).map(event=>{const teams=event.competitions[0].competitors;return `${base}${matchUrlPath(config.scope,league,String(event.id),teams.find((team:any)=>team.homeAway==='home').team.displayName,teams.find((team:any)=>team.homeAway==='away').team.displayName)}`;});
 }));
 if(!results.some(result=>result.status==='fulfilled'))return res.setHeader('Retry-After','300').status(503).send('Match sitemap temporarily unavailable');
 const urls=[...new Set(results.flatMap(result=>result.status==='fulfilled'?result.value:[]))];
 const xml=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(url=>`<url><loc>${escapeMatchHtml(url)}</loc></url>`).join('')}</urlset>`;
 res.setHeader('Content-Type','application/xml; charset=utf-8').setHeader('Cache-Control','public, s-maxage=900, stale-while-revalidate=300').status(200);
 return head?res.end():res.send(xml);
}
export default async function sportMatchPage(req:RequestLike,res:ResponseLike){
 const head=req.method==='HEAD';
 if(req.method!=='GET'&&!head)return res.setHeader('Allow','GET, HEAD').status(405).end();
 if(param(req,'mode')==='sitemap')return matchSitemap(res,head);
 const scope=param(req,'scope'),eventId=param(req,'eventId');
 const suppliedLeague=param(req,'league');
 const competitionId=param(req,'competition');
 if(!suppliedLeague&&competitionId&&!Object.hasOwn(MATCH_COMPETITIONS,competitionId))return res.setHeader('X-Robots-Tag','noindex, follow').status(404).send('Match not found');
 const league=suppliedLeague||MATCH_COMPETITIONS[param(req,'competition')]||(scope==='nfl'?'nfl':'nba');
 res.setHeader('Content-Type','text/html; charset=utf-8');
 if(!matchIdentity(scope,league,eventId))return res.setHeader('X-Robots-Tag','noindex, follow').status(404).send('Match not found');
 const imageRequest=param(req,'mode')==='image';
 if(imageRequest&&req.headers?.['x-forwarded-proto']==='http'&&suppliedLeague)return res.setHeader('Location',`${origin()}/${scope}/match-image/${league}/${eventId}`).status(308).end();
 if(imageRequest&&!suppliedLeague)return res.setHeader('X-Robots-Tag','noindex, follow').status(404).send('Match not found');
 const initial=buildMatchSeo({origin:origin(),scope,league,eventId});
 if(!suppliedLeague||req.headers?.['x-forwarded-proto']==='http'){
  const context=param(req,'from')==='center'?'?from=center':'';
  return res.setHeader('Location',`${initial.canonical}${context}`).setHeader('Cache-Control','public, max-age=3600').status(308).end();
 }
 let shell='';
 try{if(!imageRequest)shell=readFileSync(resolve(process.cwd(),'dist/index.html'),'utf8');}
 catch{return res.setHeader('X-Robots-Tag','noindex, follow').setHeader('Retry-After','60').status(503).send('Match page temporarily unavailable');}
 const result=await loadVerifiedSummary({scope,league,eventId});
 const {payload=null,status}=result;
 const stale=result.state==='stale';
 res.setHeader('X-ScoreHub-Data-State',result.state);
 if(result.fetchedAt)res.setHeader('X-ScoreHub-Fetched-At',result.fetchedAt);
 if(result.source)res.setHeader('X-ScoreHub-Data-Source',result.source);
 const comp=payload?.header?.competitions?.[0],teams=list(comp?.competitors);
 const seo=buildMatchSeo({origin:origin(),scope,league,eventId,home:status===200?teams.find(team=>team.homeAway==='home')?.team?.displayName:undefined,away:status===200?teams.find(team=>team.homeAway==='away')?.team?.displayName:undefined,verified:status===200,stale,cachedAt:result.fetchedAt,facts:status===200?matchFactsFromEspn(payload):undefined});
 if(imageRequest){
  res.setHeader('X-Robots-Tag','noindex').setHeader('Cache-Control','no-store');
  if(status!==200||stale){if(status===503||stale)res.setHeader('Retry-After','60');return res.status(stale?503:status).send('Verified match preview unavailable');}
  try{
   if(head)return res.setHeader('Content-Type','image/png').status(200).end();
   const {renderMatchPreview}=await import('../src/server/matchPreview.js');
   const image=await renderMatchPreview({home:teams.find(team=>team.homeAway==='home').team.displayName,away:teams.find(team=>team.homeAway==='away').team.displayName,competition:MATCH_LEAGUES[league].label,facts:matchFactsFromEspn(payload)});
   return res.setHeader('Content-Type','image/png').setHeader('Cache-Control',summaryCacheControl(result,300)).status(200).send(image);
  }catch{return res.setHeader('Retry-After','60').status(503).send('Match preview temporarily unavailable');}
 }
 // Slugs are descriptive only: correct stale/forged names using ESPN, never
 // use a caller-supplied slug as verification evidence or a fetch parameter.
 if(status===200&&!stale&&param(req,'matchSlug')&&param(req,'matchSlug')!==matchTeamSlug(teams.find(team=>team.homeAway==='home')?.team?.displayName,teams.find(team=>team.homeAway==='away')?.team?.displayName)){
  const context=param(req,'from')==='center'?'?from=center':'';
  return res.setHeader('Location',`${seo.canonical}${context}`).setHeader('Cache-Control','public, max-age=3600').status(308).end();
 }
 res.setHeader('X-Robots-Tag',seo.robots).setHeader('Cache-Control',status===200?summaryCacheControl(result,60):'no-store').status(status);
 if(status===503)res.setHeader('Retry-After','60');
 if(head)return res.end();
 try{return res.send(matchDocument(shell,seo,snapshot(seo,payload,result.fetchedAt,stale)));}
 catch{return res.setHeader('X-Robots-Tag','noindex, follow').setHeader('Cache-Control','no-store').setHeader('Retry-After','60').status(503).send('Match page temporarily unavailable');}
}
