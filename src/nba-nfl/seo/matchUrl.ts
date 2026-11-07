/** Names describe the URL; the ESPN event ID remains the lookup identity. */
export function matchTeamSlug(home?:string,away?:string){
 const slug=(name:string)=>name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,100).replace(/-$/,'');
 const h=typeof home==='string'?slug(home):'',a=typeof away==='string'?slug(away):'';
 return h&&a?`${h}-vs-${a}`:'';
}
export function matchUrlPath(scope:string,league:string,eventId:string,home?:string,away?:string){
 const slug=matchTeamSlug(home,away);
 return `/${scope}/match/${encodeURIComponent(league)}/${encodeURIComponent(eventId)}${slug?`/${encodeURIComponent(slug)}`:''}`;
}
