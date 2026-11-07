import {espnCrestUrl,matchStartDate,matchProgress,type MatchFacts} from './matchFacts.js';
import {matchUrlPath} from './matchUrl.js';
/** Match-only SEO shared by the browser and the HTML endpoint. */
export const MATCH_LEAGUES: Record<string,{scope:string;path:string;label:string}> = {
 nba:{scope:'basketball',path:'basketball/nba',label:'NBA'},
 wnba:{scope:'basketball',path:'basketball/wnba',label:'WNBA'},
 nbl:{scope:'basketball',path:'basketball/nbl',label:'NBL'},
 euroleague:{scope:'basketball',path:'basketball/euroleague',label:'EuroLeague'},
 'mens-college-basketball':{scope:'basketball',path:'basketball/mens-college-basketball',label:"NCAA Men's Basketball"},
 'womens-college-basketball':{scope:'basketball',path:'basketball/womens-college-basketball',label:"NCAA Women's Basketball"},
 nfl:{scope:'nfl',path:'football/nfl',label:'NFL'},
 'college-football':{scope:'nfl',path:'football/college-football',label:'College Football'},
};
export const MATCH_COMPETITIONS:Record<string,string>={nba:'nba',wnba:'wnba',nbl:'nbl',euroleague:'euroleague',ncaam:'mens-college-basketball',ncaaw:'womens-college-basketball',nfl:'nfl',cfb:'college-football'};
export function matchIdentity(scope:string,league:string,eventId:string){
 return (scope==='basketball'||scope==='nfl')&&Object.hasOwn(MATCH_LEAGUES,league)&&MATCH_LEAGUES[league].scope===scope&&/^\d{1,15}$/.test(eventId);
}
export function httpsOrigin(value:string){const url=new URL(value);url.protocol='https:';return url.origin;}
export function buildMatchSeo({origin,scope,league,eventId,home,away,verified=false,facts={},stale=false,cachedAt}:{origin:string;scope:string;league:string;eventId:string;home?:string;away?:string;verified?:boolean;facts?:MatchFacts;stale?:boolean;cachedAt?:string}){
 const base=httpsOrigin(origin);
 const valid=matchIdentity(scope,league,eventId);
 const competition=valid?MATCH_LEAGUES[league].label:scope==='nfl'?'NFL':'Basketball';
 const center=scope==='nfl'?'NFL Center':'Basketball Center';
 const centerPath=scope==='nfl'?'/nfl-center':'/basketball-center';
 const canonical=`${base}${matchUrlPath(scope==='nfl'?'nfl':'basketball',league,eventId,verified?home:undefined,verified?away:undefined)}`;
 const names=!!home&&!!away;
 const title=names?`${home} vs ${away} | ${competition} Match Details | ScoreHub`:`${competition} Match Details | ScoreHub`;
 const indexable=valid&&!!home?.trim()&&!!away?.trim()&&home!==away&&verified&&!stale;
 const progress=indexable?matchProgress(facts):undefined;
 const startDate=indexable?matchStartDate(facts.startDate):undefined;
 const finalScore=progress==='Final'&&/^\d{1,3}$/.test(facts.homeScore??'')&&/^\d{1,3}$/.test(facts.awayScore??'')?` ${facts.homeScore}–${facts.awayScore}`:'';
 const dateLabel=startDate?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC'}).format(new Date(startDate))+' UTC':undefined;
 const description=stale&&verified&&names?`${home} vs ${away}: ${competition}. Cached ESPN snapshot${cachedAt?` from ${cachedAt}`:''}. Current match status is unavailable; this is not live coverage.`:indexable?`${home} vs ${away}: ${competition}. ${[progress?`${progress}${finalScore}.`:null,dateLabel?`Kickoff ${dateLabel}.`:null,facts.venue?.name?`${facts.venue.name}.`:null].filter(Boolean).join(' ')} Scores, team comparisons and play-by-play when available.`:`${competition} match details. Verified ESPN match information is currently unavailable.`;
 const breadcrumbs=[{name:'Home',url:`${base}/`},{name:center,url:`${base}${centerPath}`},{name:names?`${home} vs ${away}`:'Match details',url:canonical}];
 const image=indexable?`${base}/${scope}/match-image/${encodeURIComponent(league)}/${encodeURIComponent(eventId)}`:`${base}/${scope==='nfl'?'og-image-nfl.png':'og-image-basketball.png'}`;
 const imageAlt=indexable?`${home} vs ${away} · ${competition} · ScoreHub`:`${competition} · ScoreHub`;
 const schema={'@context':'https://schema.org','@graph':[
  {'@type':'WebPage','@id':`${canonical}#webpage`,url:canonical,name:title,description,publisher:{'@type':'Organization',name:'ScoreHub',url:base},...(indexable&&startDate?{mainEntity:{'@id':`${canonical}#event`}}:{}),breadcrumb:{'@id':`${canonical}#breadcrumb`}},
  {'@type':'BreadcrumbList','@id':`${canonical}#breadcrumb`,itemListElement:breadcrumbs.map((item,index)=>({'@type':'ListItem',position:index+1,name:item.name,item:item.url}))},
 ] as Record<string,unknown>[]};
 if(indexable&&startDate){
  const homeLogo=espnCrestUrl(facts.homeLogo),awayLogo=espnCrestUrl(facts.awayLogo);
  const eventStatus=progress==='Cancelled'?'EventCancelled':progress==='Postponed'?'EventPostponed':['Live','Final','Scheduled','Delayed'].includes(progress??'')?'EventScheduled':undefined;
  schema['@graph'].push({'@type':'SportsEvent','@id':`${canonical}#event`,url:canonical,name:`${home} vs ${away}`,description,startDate,
   sport:scope==='nfl'?'American Football':'Basketball',image,
   ...(eventStatus?{eventStatus:`https://schema.org/${eventStatus}`} : {}),...(progress?{eventProgress:progress}:{}),
   homeTeam:{'@type':'SportsTeam',name:home,...(homeLogo?{logo:homeLogo}:{})},
   awayTeam:{'@type':'SportsTeam',name:away,...(awayLogo?{logo:awayLogo}:{})},
   ...(facts.venue?.name?{location:{'@type':'Place',name:facts.venue.name,...(facts.venue.city||facts.venue.region||facts.venue.country?{address:{'@type':'PostalAddress',...(facts.venue.city?{addressLocality:facts.venue.city}:{}),...(facts.venue.region?{addressRegion:facts.venue.region}:{}),...(facts.venue.country?{addressCountry:facts.venue.country}:{})}}:{})}}:{})});
 }
 return {title,description,canonical,image,imageAlt,robots:indexable?'index, follow':'noindex, follow',indexable,breadcrumbs,schema};
}
export type MatchSeo=ReturnType<typeof buildMatchSeo>;
export const escapeMatchHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
export const matchJson=(value:unknown)=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
export function matchHead(seo:MatchSeo){
 const e=escapeMatchHtml;
 return `<title>${e(seo.title)}</title>\n<meta name="description" content="${e(seo.description)}">\n<meta name="robots" content="${seo.robots}">\n<link rel="canonical" href="${e(seo.canonical)}">\n${Object.entries({'og:title':seo.title,'og:description':seo.description,'og:url':seo.canonical,'og:image':seo.image,'og:image:alt':seo.imageAlt,'og:image:width':'1200','og:image:height':'630','og:type':'website','og:site_name':'ScoreHub'}).map(([name,value])=>`<meta property="${name}" content="${e(value)}">`).join('\n')}\n${Object.entries({'twitter:card':'summary_large_image','twitter:title':seo.title,'twitter:description':seo.description,'twitter:url':seo.canonical,'twitter:image':seo.image,'twitter:image:alt':seo.imageAlt}).map(([name,value])=>`<meta name="${name}" content="${e(value)}">`).join('\n')}\n<script id="scorehub-seo-jsonld" type="application/ld+json">${matchJson(seo.schema)}</script>`;
}
