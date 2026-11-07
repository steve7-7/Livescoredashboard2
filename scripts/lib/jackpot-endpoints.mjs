// Manual server-only request plans. Constructing a plan never performs I/O.
export const JACKPOT_HOST='soccer-jackpots-api1.p.rapidapi.com';
export function providerId(value){
 if(typeof value==='number'&&!Number.isSafeInteger(value))throw Error('Invalid provider ID');
 if(!['number','string'].includes(typeof value)||! /^[1-9]\d{0,19}$/.test(String(value)))throw Error('Invalid provider ID');
 return String(value);
}
export function buildJackpotRequest(request={endpoint:'jackpots'},env={}){
 if(!request||typeof request!=='object'||Array.isArray(request))throw Error('Invalid endpoint request');
 const endpoint=request.endpoint;
 const fields={jackpots:['endpoint','startDate'],categories:['endpoint'],bets:['endpoint','fixtureId'],'odds-feeds':['endpoint','fixtureId'],fixtures:['endpoint','team']};
 if(!Object.hasOwn(fields,endpoint)||Object.keys(request).some(key=>!fields[endpoint].includes(key)))throw Error('Unsupported endpoint request');
 const url=new URL(`https://${JACKPOT_HOST}/${endpoint}`);
 if(endpoint==='jackpots'){
  url.search=new URLSearchParams({status:'jackpot_pending',_sort:'created_at:desc',_limit:'-1'}).toString();
  const date=request.startDate??env.JACKPOT_START_DATE;
  if(date!==undefined&&date!==''){
   if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(`${date}T00:00:00Z`))||new Date(`${date}T00:00:00Z`).toISOString().slice(0,10)!==date)throw Error('Invalid configured listing date');
   url.searchParams.set('start_date',date);
  }
 }else if(endpoint==='categories')url.search=new URLSearchParams({_sort:'created_at:desc',_limit:'-1'}).toString();
 else if(endpoint==='bets')url.search=new URLSearchParams({bet_id:providerId(request.fixtureId),_sort:'created_at:desc'}).toString();
 else if(endpoint==='odds-feeds')url.searchParams.set('odd_id',providerId(request.fixtureId));
 else{
  if(typeof request.team!=='string'||!request.team.trim()||request.team.length>160||/[\x00-\x1f\x7f]/.test(request.team))throw Error('Invalid historical team filter');
  url.search=new URLSearchParams({fixture_description_contains:request.team.trim(),fixture_type:'Previous_Fixture',_sort:'fixture_date:desc'}).toString();
 }
 return url;
}
