/** Validate provider identity, not names guessed from a requested slug. */
export function verifiedEspnMatch(payload:any,eventId:string,league:string){
 const header=payload?.header,comp=header?.competitions?.[0];
 const ids=[header?.id,comp?.id].filter(id=>id!=null);
 const teams=Array.isArray(comp?.competitors)?comp.competitors:[];
 const home=teams.find((team:any)=>team?.homeAway==='home');
 const away=teams.find((team:any)=>team?.homeAway==='away');
 const name=(team:any)=>typeof team?.team?.displayName==='string'&&team.team.displayName.trim().length>0;
 return ids.length>0&&ids.every(id=>String(id)===eventId)
  && (!header?.league?.slug||header.league.slug===league)
  &&teams.length===2&&name(home)&&name(away)
  &&home.team.id!=null&&away.team.id!=null&&String(home.team.id).trim().length>0&&String(away.team.id).trim().length>0
  &&String(home.team.id)!==String(away.team.id)&&home.team.displayName.trim().toLowerCase()!==away.team.displayName.trim().toLowerCase();
}
