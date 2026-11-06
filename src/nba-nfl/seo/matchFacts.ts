/** Optional facts come from ESPN, never from URL text or client query fields. */
export interface MatchFacts {
 startDate?:string; state?:string; statusName?:string;
 homeScore?:string; awayScore?:string; homeLogo?:string; awayLogo?:string;
 venue?:{name:string;city?:string;region?:string;country?:string};
}
export function espnCrestUrl(value:unknown):string|undefined{
 if(typeof value!=='string')return;
 try{const url=new URL(value);
  if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port
   &&/^(a[1-4]?|secure)\.espncdn\.com$/.test(url.hostname)
   &&/^\/i\/teamlogos\/[a-z0-9/_-]+\.(png|jpe?g|webp)$/i.test(url.pathname))return url.href;
 }catch{/* Missing or unsafe provider art is optional. */}
}
export function matchStartDate(value:unknown):string|undefined{
 if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)===value.slice(0,10))return new Date(value).toISOString();
}
export function matchFactsFromEspn(payload:any):MatchFacts{
 const comp=payload?.header?.competitions?.[0];
 const teams=Array.isArray(comp?.competitors)?comp.competitors:[];
 const home=teams.find((t:any)=>t?.homeAway==='home'),away=teams.find((t:any)=>t?.homeAway==='away');
 const logo=(t:any)=>espnCrestUrl(t?.team?.logo??t?.team?.logos?.[0]?.href);
 const text=(value:unknown)=>typeof value==='string'&&value.trim()?value.trim():undefined;
 const score=(value:unknown)=>value!=null&&/^\d{1,3}$/.test(String(value))?String(value):undefined;
 const venue=comp?.venue,address=venue?.address;
 return {startDate:matchStartDate(comp?.date),state:text(comp?.status?.type?.state),statusName:text(comp?.status?.type?.name),
  homeScore:score(home?.score),awayScore:score(away?.score),homeLogo:logo(home),awayLogo:logo(away),
  ...(text(venue?.fullName)?{venue:{name:venue.fullName.trim(),city:text(address?.city),region:text(address?.state),country:text(address?.country)}}:{})};
}
export function matchProgress(facts:MatchFacts){
 const name=facts.statusName?.toUpperCase()??'';
 if(name.includes('CANCEL'))return 'Cancelled';
 if(name.includes('POSTPON'))return 'Postponed';
 if(name.includes('DELAY'))return 'Delayed';
 if(name.includes('SUSPEND'))return 'Suspended';
 return facts.state==='in'?'Live':facts.state==='post'?'Final':facts.state==='pre'?'Scheduled':undefined;
}
