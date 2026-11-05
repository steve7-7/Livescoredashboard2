const rows=value=>Array.isArray(value)?value:[];
const finite=value=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))?Number(value):null;
export function comparisonNumber(value){
 const text=String(value??'').trim();
 return /^\d+(?:\.\d+)?%?$/.test(text)?Number(text.replace('%','')):null;
}
/** Preserve ESPN's units and identity. No derived ratings or invented odds. */
export function normalizeH2H(payload,competitors){
 const home=competitors.find(team=>team.homeAway==='home');
 const away=competitors.find(team=>team.homeAway==='away');
 const box=rows(payload?.boxscore?.teams);
 const sideStats=team=>rows(box.find(entry=>String(entry.team?.id)===String(team?.team?.id)&&team?.team?.id!=null)?.statistics);
 const homeStats=sideStats(home),awayStats=sideStats(away);
 const comparisons=homeStats.flatMap(left=>{
  const right=awayStats.find(stat=>stat.name===left.name);
  if(!left.name||!right||left.displayValue==null||right.displayValue==null)return [];
  return [{key:left.name,label:left.label??left.displayName??left.name,left:String(left.displayValue),right:String(right.displayValue)}];
 });
 const prediction=payload?.predictor;
 const h=finite(prediction?.homeTeam?.gameProjection),a=finite(prediction?.awayTeam?.gameProjection);
 const probabilities=home?.team?.id!=null&&away?.team?.id!=null&&String(prediction?.homeTeam?.id)===String(home.team.id)&&String(prediction?.awayTeam?.id)===String(away.team.id)&&h!==null&&a!==null&&h>=0&&h<=100&&a>=0&&a<=100&&Math.abs(h+a-100)<=.5?{home:h,away:a}:null;
 const players=[home,away].flatMap(team=>{
  if(team?.team?.id==null)return [];
  const group=rows(payload?.leaders).find(entry=>String(entry.team?.id)===String(team.team.id));
  const category=rows(group?.leaders).find(entry=>rows(entry.leaders).some(leader=>leader.athlete?.displayName));
  const leader=rows(category?.leaders).find(entry=>entry.athlete?.displayName);
  if(!leader)return [];
  return [{id:leader.athlete.id,name:leader.athlete.displayName,headshot:leader.athlete.headshot?.href??null,side:team.homeAway,team:team.team.abbreviation??'',metric:category.displayName??category.name??'ESPN leader',value:leader.displayValue??null}];
 });
 return {comparisons,probabilities,players};
}
