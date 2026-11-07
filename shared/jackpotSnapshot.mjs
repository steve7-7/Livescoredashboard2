// ScoreHub's publication contract, NOT a guessed schema for the RapidAPI response.
const text=(v,max=160)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const iso=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,19)===v.slice(0,19);
export function validateJackpotSnapshot(value,now=Date.now()){
 if(!value||value.version!==1||value.source!=='soccer-jackpots-api1'||!['sportpesa','betika'].includes(value.operator)
  ||!text(value.providerCategoryId)||!text(value.providerJackpotId)||!text(value.title)||!iso(value.capturedAt)||Date.parse(value.capturedAt)>now+5000||!iso(value.closesAt)
  ||!Array.isArray(value.legs)||value.legs.length<1||value.legs.length>100)throw Error('Invalid jackpot publication');
 const seen=new Set();let previous=0;
 for(const leg of value.legs){
  if(!Number.isSafeInteger(leg.number)||leg.number>1000000||leg.number<=previous||!text(leg.fixtureId)||seen.has(leg.fixtureId)||!text(leg.homeTeam)||!text(leg.awayTeam)||leg.homeTeam.trim().toLowerCase()===leg.awayTeam.trim().toLowerCase()
   ||!iso(leg.kickoffAt)||!text(leg.market)||!Array.isArray(leg.options)||leg.options.length<2||leg.options.length>10)throw Error('Invalid jackpot leg');
  const labels=new Set();
  for(const option of leg.options){if(!text(option.label,40)||labels.has(option.label)||(option.openingOdds!==null&&!(typeof option.openingOdds==='number'&&Number.isFinite(option.openingOdds)&&option.openingOdds>1)))throw Error('Invalid opening price');labels.add(option.label);}
  seen.add(leg.fixtureId);previous=leg.number;
 }
 // Construct a public allowlist: never forward unexpected raw/provider fields.
 return {version:1,source:value.source,operator:value.operator,providerCategoryId:value.providerCategoryId,providerJackpotId:value.providerJackpotId,title:value.title,capturedAt:value.capturedAt,closesAt:value.closesAt,
  legs:value.legs.map(leg=>({number:leg.number,fixtureId:leg.fixtureId,homeTeam:leg.homeTeam,awayTeam:leg.awayTeam,kickoffAt:leg.kickoffAt,market:leg.market,options:leg.options.map(option=>({label:option.label,openingOdds:option.openingOdds}))}))};
}
