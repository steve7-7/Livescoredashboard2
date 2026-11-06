import {useCallback,useEffect,useState} from 'react';
import {SNAPSHOT_FETCHERS,loadLeaders,isEspnDisabled} from '../services/espn';
import {rememberPlayers,rememberTeams} from '../utils/entities';
import * as data from '../data/sportsData';

export const REFRESH_INTERVAL = 45 * 1000;
const empty = {games:[],standings:[],leaders:[],stats:[],meta:{},source:'loading',status:'loading',badge:'SYNCING ESPN',label:'Syncing with ESPN…'};
const demos = {
 basketball:{games:data.basketballGames,standings:data.basketballStandings,leaders:data.basketballLeaders,stats:data.basketballStats},
 football:{games:data.nflGames,standings:data.nflStandings,leaders:data.nflLeaders,stats:data.nflStats},
};
function statsFor(games) {
 return [
  {label:'Games today',value:String(games.length).padStart(2,'0'),foot:'Selected ESPN slate'},
  {label:'Live games',value:String(games.filter(g=>g.status==='LIVE').length).padStart(2,'0'),foot:'In progress right now'},
  {label:'Competitions',value:String(new Set(games.map(g=>g.competitionId)).size).padStart(2,'0'),foot:'Leagues with games'},
  {label:'Countries / regions',value:String(new Set(games.map(g=>g.country).filter(Boolean)).size).padStart(2,'0'),foot:'Venue coverage'},
 ];
}
/** Supplied demo-fallback contract, with query isolation and a live-only option. */
export function useEspnFeed({sport='basketball',enabled=true,date,season,week,seasonType,competition,refreshMs=REFRESH_INTERVAL,fallbackDemo=true}={}) {
 const [attempt,setAttempt]=useState(0);
 const [result,setResult]=useState(null);
 const key=JSON.stringify([sport,date,season,week,seasonType,competition]);
 const canFetch=enabled&&!isEspnDisabled();
 const demo=demos[sport]??demos.basketball;
 const current=result?.key===key?result:null;
 const refresh=useCallback(()=>setAttempt(n=>n+1),[]);
 useEffect(()=>{
  if(!canFetch)return;
  let active=true,running=false;
  const load=async(force=false)=>{
   if(running)return;running=true;
   setResult(previous=>previous?.key===key?{...previous,refreshing:true}:null);
   const league=competition==='ncaam'?'mens-college-basketball':competition==='ncaaw'?'womens-college-basketball':competition==='cfb'?'college-football':sport==='football'?'nfl':competition==='wnba'?'wnba':'nba';
   try {
    const [snapshot,leaderResult]=await Promise.allSettled([SNAPSHOT_FETCHERS[sport]({date,season,week,seasonType,competition,force}),loadLeaders(league,{force})]);
    if(!active)return;
    if(snapshot.status==='rejected')throw snapshot.reason;
    const leaders=leaderResult.status==='fulfilled'?leaderResult.value.map(p=>({...p,league,valueLabel:sport==='football'?'Total':'Avg'})):[];
    const games=snapshot.value.games;
    rememberPlayers(sport,leaders);rememberTeams(sport,games,snapshot.value.standings??[]);
    const updatedAt=new Date();
    setResult({key,games,standings:snapshot.value.standings??[],leaders,meta:snapshot.value.meta??{},source:'espn',status:snapshot.value.meta?.warning?(games.length?'stale':'offline'):'live',warning:snapshot.value.meta?.warning,badge:snapshot.value.meta?.warning?'PARTIAL · ESPN':'LIVE · ESPN',label:`ESPN live · ${updatedAt.toLocaleTimeString()}`,updatedAt,refreshing:false,error:null,stats:statsFor(games)});
   }catch(error){
    if(active)setResult(previous=>previous?.key===key && previous.source==='espn'?{...previous,refreshing:false,status:'stale',badge:'STALE · ESPN',error:error.message,label:`ESPN last synced · ${previous.updatedAt?.toLocaleTimeString()}`}:{...empty,key,source:fallbackDemo?'demo':'offline',status:'offline',badge:fallbackDemo?'OFFLINE · DEMO':'UNAVAILABLE',label:fallbackDemo?'ESPN unavailable · demo data':'ESPN unavailable — try refresh',error:error.message,refreshing:false});
   }finally{running=false;}
  };
  load(attempt>0);
  const timer=refreshMs>0?setInterval(()=>{if(document.visibilityState!=='hidden')load(false);},refreshMs):null;
  return()=>{active=false;if(timer)clearInterval(timer);};
 },[key,canFetch,attempt,refreshMs,fallbackDemo]);
 const base=canFetch?(current??empty):{...empty,source:'demo',status:'demo',badge:'DEMO DATA',label:'Demo data · ESPN disabled'};
 const collections=fallbackDemo && base.source!=='espn'?demo:base;
 return {...base,...Object.fromEntries(['games','standings','leaders','stats'].map(k=>[k,collections[k]])),isLive:base.source==='espn',refreshing:base.refreshing??(base.status==='loading'),refresh};
}
export default useEspnFeed;
