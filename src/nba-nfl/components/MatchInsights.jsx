import React from 'react';
import {SportImage} from './SportImages';
import {comparisonNumber} from '../services/summaryH2H';

function Gauge({value,side,code}){
 return <div className={`sh-h2h-gauge is-${side}`}>
  <svg viewBox="0 0 200 115" aria-hidden="true"><path className="sh-h2h-gauge-track" d="M 15 100 A 85 85 0 0 1 185 100"/><path d="M 15 100 A 85 85 0 0 1 185 100" pathLength="100" strokeDasharray={`${value} 100`}/></svg>
  <strong>{value.toFixed(1)}%</strong><span>{code} · {side}</span>
 </div>;
}
export function MatchInsights({summary,teams}){
 const data=summary?.h2h;
 return <div className="sh-h2h-insights">
  <section className="sh-h2h-glass sh-h2h-probability" aria-labelledby="sh-h2h-probability-title">
   <h2 id="sh-h2h-probability-title">Win probability</h2>
   {data?.probabilities?<><p className="sh-h2h-note">ESPN pre-game projection · not live win odds</p><div className="sh-h2h-gauges"><Gauge side="home" code={teams.home?.code??'Home'} value={data.probabilities.home}/><Gauge side="away" code={teams.away?.code??'Away'} value={data.probabilities.away}/></div></>:<p className="sh-h2h-note">ESPN has not supplied a complete two-team probability projection for this match.</p>}
  </section>
  <div className="sh-h2h-columns">
   <section className="sh-h2h-glass sh-h2h-comparisons" aria-labelledby="sh-h2h-stats-title">
    <h2 id="sh-h2h-stats-title">Team comparison</h2>
    <div className="sh-h2h-team-labels"><b>{teams.home?.code??'Home'}</b><span>Match statistics</span><b>{teams.away?.code??'Away'}</b></div>
    {data?.comparisons?.length?data.comparisons.map(stat=>{
     const left=comparisonNumber(stat.left),right=comparisonNumber(stat.right);
     const valid=left!==null&&right!==null&&left+right>0;
     const share=valid?left/(left+right)*100:0;
     return <div className="sh-h2h-stat" key={stat.key}><div><b>{stat.left}</b><span>{stat.label}</span><b>{stat.right}</b></div>{valid?<div className="sh-h2h-bar" aria-hidden="true"><i style={{width:`${share}%`}}/><i style={{width:`${100-share}%`}}/></div>:null}</div>;
    }):<p className="sh-h2h-note">ESPN has not published team comparison statistics for this match yet.</p>}
   </section>
   <section className="sh-h2h-glass sh-h2h-players" aria-labelledby="sh-h2h-players-title"><h2 id="sh-h2h-players-title">Key players · H2H</h2>
    {data?.players?.length?data.players.map((player,index)=><article className={`sh-h2h-player is-${player.side}`} key={`${player.id??player.name}-${index}`}>
     <SportImage src={player.headshot} fallback={player.name.split(/\s+/).map(part=>part[0]).slice(0,2).join('')} label={`${player.name} portrait`} className="sh-h2h-portrait"/>
     <h3>{player.name}</h3><p>{player.team} · {player.side}</p><dl><div><dt>{player.metric}</dt><dd>{player.value??'Unavailable'}</dd></div></dl>
    </article>):<p className="sh-h2h-note">No match player leaders supplied by ESPN yet.</p>}
   </section>
  </div>
 </div>;
}
