import {jackpotSnapshotsEnabled} from '../../services/jackpotFeature';
import {useEffect,useState} from 'react';
import {loadPublishedJackpots,type JackpotOperator,type SavedJackpot} from '../../services/jackpotSnapshots';
const names={sportpesa:'SportPesa',betika:'Betika'};
const time=(value:string)=>new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'}).format(new Date(value))+' EAT';
export default function StoredJackpotBoard(){
 const enabled=jackpotSnapshotsEnabled();
 const [operator,setOperator]=useState<JackpotOperator>('sportpesa');
 const [rows,setRows]=useState<SavedJackpot[]>([]),[loading,setLoading]=useState(false),[failed,setFailed]=useState(false);
 useEffect(()=>{
  if(!enabled)return;
  const controller=new AbortController();let alive=true;setLoading(true);setFailed(false);setRows([]);
  void loadPublishedJackpots(operator,controller.signal).then(data=>{if(alive)setRows(data);}).catch(()=>{if(alive)setFailed(true);}).finally(()=>{if(alive)setLoading(false);});
  return ()=>{alive=false;controller.abort();};
 },[enabled,operator]);
 if(!enabled)return null;
 const visibleRows=rows.filter(row=>row.operator===operator);
 return <section aria-labelledby="stored-jackpots-heading" className="space-y-4 rounded-xl border border-border bg-card p-4">
  <h2 id="stored-jackpots-heading" className="font-display text-2xl font-semibold text-foreground">Bookmaker jackpot snapshots</h2>
  <p className="text-sm text-text-secondary">SportPesa and Betika lists supplied through Soccer Jackpots API, subject to verification. This is not an official bookmaker service. Saved opening odds are not live prices; no selection is guaranteed.</p>
  <div className="flex gap-2" role="group" aria-label="Choose jackpot operator">{(['sportpesa','betika'] as const).map(value=><button key={value} type="button" aria-pressed={value===operator} onClick={()=>{if(value!==operator){setRows([]);setFailed(false);setLoading(true);setOperator(value);}}} className={value===operator?'rounded-lg border border-accent bg-accent/15 px-3 py-2 text-accent':'rounded-lg border border-border bg-surface px-3 py-2 text-foreground'}>{names[value]}</button>)}</div>
  {loading?<p role="status">Loading saved {names[operator]} jackpots…</p>:failed?<p role="status">Saved {names[operator]} jackpots are unavailable. No provider request has been triggered.</p>:!visibleRows.length?<p>No verified {names[operator]} jackpot snapshot has been published yet.</p>:visibleRows.map(row=><article key={row.providerJackpotId} className="space-y-3 border-t border-border pt-3">
   <h3 className="font-display text-xl text-foreground">{row.title}</h3>
   <p className="text-xs text-text-secondary">Imported <time dateTime={row.capturedAt}>{time(row.capturedAt)}</time> · {Date.parse(row.closesAt)<=Date.now()?'Closed — archive only':'Published closing time'}: <time dateTime={row.closesAt}>{time(row.closesAt)}</time>. Confirm changes with the bookmaker before staking.</p>
   {Date.now()-Date.parse(row.capturedAt)>86400000&&<p role="status" className="text-sm text-text-secondary">This saved snapshot is over 24 hours old and may be outdated.</p>}
   <ol className="divide-y divide-border">{row.legs.map(leg=><li key={leg.fixtureId} value={leg.number} className="space-y-2 py-3">
    <p className="text-sm font-semibold text-foreground">{leg.number}. {leg.homeTeam} v {leg.awayTeam}</p>
    <p className="text-xs text-text-secondary">{time(leg.kickoffAt)} · {leg.market}</p>
    <div className="flex flex-wrap gap-2">{leg.options.map(option=><span key={option.label} className="rounded-md border border-border bg-surface px-2 py-1 text-xs text-foreground">{option.label}: {option.openingOdds===null?'Opening price unavailable':option.openingOdds.toFixed(2)}</span>)}</div>
   </li>)}</ol>
  </article>)}
  <p className="text-xs text-text-secondary">Fixtures, closing times and prices can change after import. Refreshes and operator switches read stored data only. Bet responsibly and never stake more than you can afford to lose.</p>
 </section>;
}
