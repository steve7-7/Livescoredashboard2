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
export function buildMatchSeo({origin,scope,league,eventId,home,away,verified=false}:{origin:string;scope:string;league:string;eventId:string;home?:string;away?:string;verified?:boolean}){
 const base=httpsOrigin(origin);
 const valid=matchIdentity(scope,league,eventId);
 const competition=valid?MATCH_LEAGUES[league].label:scope==='nfl'?'NFL':'Basketball';
 const center=scope==='nfl'?'NFL Center':'Basketball Center';
 const centerPath=scope==='nfl'?'/nfl-center':'/basketball-center';
 const canonical=`${base}/${scope==='nfl'?'nfl':'basketball'}/match/${encodeURIComponent(league)}/${encodeURIComponent(eventId)}`;
 const names=!!home&&!!away;
 const title=names?`${home} vs ${away} | ${competition} Match Details | ScoreHub`:`${competition} Match Details | ScoreHub`;
 const description=names?`${home} vs ${away}: ${competition} match score, status, team comparisons, player leaders and play-by-play when published by ESPN.`:`${competition} match details. Verified ESPN match information is currently unavailable.`;
 const indexable=valid&&names&&verified;
 const breadcrumbs=[{name:'Home',url:`${base}/`},{name:center,url:`${base}${centerPath}`},{name:names?`${home} vs ${away}`:'Match details',url:canonical}];
 const image=`${base}/${scope==='nfl'?'og-image-nfl.png':'og-image-basketball.png'}`;
 const schema={'@context':'https://schema.org','@graph':[
  {'@type':'WebPage','@id':`${canonical}#webpage`,url:canonical,name:title,description,breadcrumb:{'@id':`${canonical}#breadcrumb`}},
  {'@type':'BreadcrumbList','@id':`${canonical}#breadcrumb`,itemListElement:breadcrumbs.map((item,index)=>({'@type':'ListItem',position:index+1,name:item.name,item:item.url}))},
 ]};
 return {title,description,canonical,image,robots:indexable?'index, follow':'noindex, follow',indexable,breadcrumbs,schema};
}
export type MatchSeo=ReturnType<typeof buildMatchSeo>;
export const escapeMatchHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
export const matchJson=(value:unknown)=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
export function matchHead(seo:MatchSeo){
 const e=escapeMatchHtml;
 return `<title>${e(seo.title)}</title>\n<meta name="description" content="${e(seo.description)}">\n<meta name="robots" content="${seo.robots}">\n<link rel="canonical" href="${e(seo.canonical)}">\n${Object.entries({'og:title':seo.title,'og:description':seo.description,'og:url':seo.canonical,'og:image':seo.image,'og:type':'website','og:site_name':'ScoreHub'}).map(([name,value])=>`<meta property="${name}" content="${e(value)}">`).join('\n')}\n${Object.entries({'twitter:card':'summary_large_image','twitter:title':seo.title,'twitter:description':seo.description,'twitter:url':seo.canonical,'twitter:image':seo.image}).map(([name,value])=>`<meta name="${name}" content="${e(value)}">`).join('\n')}\n<script id="scorehub-seo-jsonld" type="application/ld+json">${matchJson(seo.schema)}</script>`;
}
