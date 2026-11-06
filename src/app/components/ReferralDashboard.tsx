import {ReferralPayouts} from './ReferralPayouts';
import {useEffect,useMemo,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {buildReferralLink,formatCommission,getOrCreateReferralCode,getReferralDashboard,referralDisplayId,type ReferralDashboardRow} from '../services/referrals';
import './ReferralDashboard.css';

const dateTime=(value:string)=>{
 const date=new Date(value);
 return Number.isNaN(date.getTime())?'Registration time unavailable':date.toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
};

export function ReferralDashboard(){
 const {user}=useAuth();
 const [state,setState]=useState<{owner:string; rows:ReferralDashboardRow[]|null;code:string|null;loading:boolean}|null>(null);
 const [attempt,setAttempt]=useState(0);
 const [search,setSearch]=useState('');
 const [plan,setPlan]=useState('all');
 const [currency,setCurrency]=useState('all');
 const [copied,setCopied]=useState(false);
 const [copyError,setCopyError]=useState(false);
 useEffect(()=>{
  let active=true;
  setState(null);setCopied(false);setCopyError(false);setSearch('');setPlan('all');setCurrency('all');
  if(!user?.id)return;
  const owner=user.id;
  setState({owner,rows:null,code:null,loading:true});
  Promise.all([getReferralDashboard(),getOrCreateReferralCode(owner)]).then(([rows,code])=>{
   if(active)setState({owner,rows,code,loading:false});
  }).catch(()=>{if(active)setState({owner,rows:null,code:null,loading:false});});
  return()=>{active=false;};
 },[user?.id,attempt]);
 const current=state?.owner===user?.id?state:null;
 const rows=current?.rows??[];
 const totals=useMemo(()=>{
  const result:Record<string,{pending:number;paid:number;reversed:number}>={};
  for(const row of rows)for(const amount of row.commissions){
   const entry=result[amount.currency]??={pending:0,paid:0,reversed:0};
   entry.pending+=Number(amount.pending_minor);entry.paid+=Number(amount.paid_minor);entry.reversed+=Number(amount.reversed_minor);
  }
  return result;
 },[current?.rows]);
 const filtered=rows.filter(row=>(plan==='all'||row.current_plan===plan)&&(currency==='all'||row.commissions.some(amount=>amount.currency===currency))&&referralDisplayId(row.referral_id).includes(search.trim().toUpperCase()));
 const link=current?.code?buildReferralLink(current.code):null;
 const copy=async()=>{
  if(!link)return;
  try{await navigator.clipboard.writeText(link);setCopied(true);setCopyError(false);}catch{setCopyError(true);}
 };
 return <section className="referral-dashboard" aria-labelledby="referral-dashboard-title">
  <header className="referral-dashboard-heading">
   <div><p className="text-xs font-semibold uppercase tracking-wider text-accent">Invite · track · earn</p><h2 id="referral-dashboard-title" className="mt-2 text-2xl font-semibold text-foreground">Your referral dashboard</h2>
    <p className="mt-2 text-sm text-muted-foreground">Earn 15% cash commission on every verified Premium pass bought by a friend who signs up through your link. Signup alone earns no reward.</p></div>
   {user&&<button type="button" disabled={Boolean(current?.loading)} onClick={()=>setAttempt(value=>value+1)}>Refresh referrals</button>}
  </header>
  {!user?<p>Sign in to view your private referral dashboard.</p>:<>
   <div className="referral-invite"><div className="min-w-0"><span className="text-xs text-muted-foreground">Your invite link</span><p className="break-all text-sm">{link??'Invite link unavailable'}</p></div><button type="button" disabled={!link} onClick={()=>void copy()}>{copied?'Link copied':'Copy invite link'}</button></div>
   {copyError&&<p role="alert">Could not copy automatically. Select and copy your invite link above.</p>}
   {!current||current.loading?<p role="status">Loading your referral dashboard…</p>:current.rows===null?<p role="status">Referral details are unavailable. Refresh to try again; earnings and plan statuses cannot be confirmed yet.</p>:<>
    <div className="referral-metrics">
     <div><span>Friends registered</span><strong>{rows.length}</strong></div>
     <div><span>Currently Premium</span><strong>{rows.filter(row=>row.current_plan==='premium').length}</strong></div>
     <div><span>Currently Free</span><strong>{rows.filter(row=>row.current_plan==='free').length}</strong></div>
     <div><span>Commission per pass</span><strong>15%</strong></div>
    </div>
    <div aria-label="Commission balances" className="referral-balances">
     {Object.entries(totals).map(([code,amount])=><div key={code}><h3 className="font-semibold">{code==='KES'?'KSh · KES':code}</h3><p>Pending: {formatCommission(amount.pending,code)}</p><p>Paid: {formatCommission(amount.paid,code)}</p><p className="text-muted-foreground">Reversed: {formatCommission(amount.reversed,code)}</p></div>)}
     {!Object.keys(totals).length&&<p>No cash commissions recorded yet.</p>}
    </div>
    <div className="referral-controls">
     <label>Search referral ID<input value={search} onChange={event=>setSearch(event.target.value)} placeholder="REF-…" type="search"/></label>
     <label>Account plan<select value={plan} onChange={event=>setPlan(event.target.value)}><option value="all">All plans</option><option value="free">Free</option><option value="premium">Premium</option></select></label>
     <label>Commission currency<select value={currency} onChange={event=>setCurrency(event.target.value)}><option value="all">All currencies</option>{Object.keys(totals).sort().map(code=><option key={code} value={code}>{code==='KES'?'KSh (KES)':code}</option>)}</select></label>
    </div>
    <p className="text-xs text-muted-foreground">Showing {filtered.length} of {rows.length} referrals. Registration times use your device’s timezone. IDs identify referrals, not registered names.</p>
    <div className="referral-table-scroll" role="region" aria-label="Referral details table" tabIndex={0}>
     <table className="referral-table">
      <caption className="sr-only">Your referrals and cash commissions, separated by currency. Registered names are never shown.</caption>
      <thead><tr>{['Referral ID','Registered date & time','Plan','Commission rate','Currency','Verified purchases','Pending','Paid','Reversed'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>
       {filtered.flatMap(row=>{
        const earnings=row.commissions.filter(amount=>currency==='all'||amount.currency===currency);
        const entries=earnings.length?earnings:[null];
        return entries.map((amount,index)=><tr key={`${row.referral_id}-${amount?.currency??'none'}`}>
         {index===0&&<>
          <th scope="row" rowSpan={entries.length} className="referral-id">{referralDisplayId(row.referral_id)}</th>
          <td rowSpan={entries.length}><time dateTime={row.registered_at}>{dateTime(row.registered_at)}</time></td>
          <td rowSpan={entries.length}><span className="referral-plan">{row.current_plan==='premium'?'Premium':'Free'}</span></td>
          <td rowSpan={entries.length}>{row.commission_rate_basis_points/100}% per pass</td>
         </>}
         <td>{amount?(amount.currency==='KES'?'KSh (KES)':amount.currency):'—'}</td>
         <td>{amount?amount.purchases:0}</td>
         <td>{amount?formatCommission(Number(amount.pending_minor),amount.currency):'—'}</td>
         <td>{amount?formatCommission(Number(amount.paid_minor),amount.currency):'—'}</td>
         <td>{amount?formatCommission(Number(amount.reversed_minor),amount.currency):'—'}</td>
        </tr>);
       })}
       {!filtered.length&&<tr><td colSpan={9} className="referral-table-empty">{rows.length?'No referrals match these filters.':'No friends have registered through your link yet.'}</td></tr>}
      </tbody>
     </table>
    </div>
   </>}
   <ReferralPayouts key={user.id} ownerId={user.id}/>
   <p className="text-xs text-muted-foreground">Pending commission is not a confirmed cash payment. Add details at KSh 300; the minimum payout request is KSh 3,000 via M-Pesa or bank transfer. Requests require review, not automatic transfers. Currencies stay separate; commissions are rounded down to the nearest minor unit. Recorded refunds reverse commissions.</p>
  </>}
 </section>;
}
