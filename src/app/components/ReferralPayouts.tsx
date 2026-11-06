import {useEffect,useState,type FormEvent} from 'react';
import {formatCommission} from '../services/referrals';
import {loadPayoutStatus,requestPayout,savePayoutDetails,type PayoutStatus} from '../services/referralPayouts';

export function ReferralPayouts({ownerId}:{ownerId:string}){
 const [status,setStatus]=useState<PayoutStatus|null>(null),[loading,setLoading]=useState(true),[attempt,setAttempt]=useState(0);
 const [editing,setEditing]=useState(false),[method,setMethod]=useState('mpesa'),[busy,setBusy]=useState(false);
 const [feedback,setFeedback]=useState<{error:boolean;message:string}|null>(null);
 useEffect(()=>{let active=true;setLoading(true);loadPayoutStatus().then(data=>{if(active){setStatus(data);setLoading(false);}});return()=>{active=false;};},[ownerId,attempt]);
 const detailsAllowed=status&&Number(status.earned_pending_minor)>=status.details_minimum_minor;
 const payoutAllowed=status&&status.details&&Number(status.available_minor)>=status.payout_minimum_minor;
 const save=async(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();const form=event.currentTarget,values=new FormData(form);
  const payload:Record<string,string>={method};for(const [key,value] of values.entries())payload[key]=String(value);
  setBusy(true);setFeedback(null);
  try{await savePayoutDetails(ownerId,payload);form.reset();setEditing(false);setFeedback({error:false,message:'Payout details saved securely.'});setAttempt(n=>n+1);}catch(e){setFeedback({error:true,message:e instanceof Error?e.message:'Could not save payout details.'});}finally{setBusy(false);}
 };
 const request=async()=>{
  setBusy(true);setFeedback(null);
  try{await requestPayout(ownerId);setFeedback({error:false,message:'Payout request submitted for review. No money has been transferred yet.'});setAttempt(n=>n+1);}catch(e){setFeedback({error:true,message:e instanceof Error?e.message:'Could not request payout.'});}finally{setBusy(false);}
 };
 return <section className="referral-payouts" aria-label="Referral cash payouts">
  <h3 className="text-lg font-semibold">Cash payouts · M-Pesa or bank transfer</h3>
  <p className="text-sm text-muted-foreground">Add payout details at KSh 300 in pending KES commission. Request a cash payout from KSh 3,000 in unreserved KES commission. Requests require review; transfers are not automatic. USD is kept separate and cannot be converted or withdrawn here.</p>
  {feedback&&<p role={feedback.error?'alert':'status'}>{feedback.message}</p>}
  {loading?<p role="status">Checking payout eligibility…</p>:!status?<p role="status">Payout services are not available yet. No details have been collected. <button type="button" onClick={()=>setAttempt(n=>n+1)}>Retry payout services</button></p>:<>
   <p className="text-sm">Unreserved KES commission: <strong>{formatCommission(Number(status.available_minor),'KES')}</strong></p>
   {status.details&&<p className="text-sm">Saved method: {status.details.method==='mpesa'?'M-Pesa':'Bank transfer'} · {status.details.masked_destination}</p>}
   {!detailsAllowed&&<p className="text-sm text-muted-foreground">Payout details unlock at KSh 300. Earn {formatCommission(Math.max(0,status.details_minimum_minor-Number(status.earned_pending_minor)),'KES')} more to add them.</p>}
   <div className="flex flex-wrap gap-3">
    <button type="button" disabled={!detailsAllowed||busy} aria-expanded={editing} onClick={()=>{setEditing(value=>!value);setFeedback(null);}}>{editing?'Cancel payout details':status.details?'Change payout details':'Add payout details'}</button>
    <button type="button" disabled={!payoutAllowed||busy} onClick={()=>void request()}>Request payout · KSh 3,000 minimum</button>
   </div>
   {editing&&detailsAllowed&&<form onSubmit={save} className="referral-controls" autoComplete="off">
    <label>Payout method<select name="method" value={method} disabled={busy} onChange={event=>setMethod(event.target.value)}><option value="mpesa">M-Pesa</option><option value="bank">Bank transfer</option></select></label>
    <label>Account holder name<input name="name" minLength={2} maxLength={100} required disabled={busy}/></label>
    {method==='mpesa'?<label>M-Pesa phone number<input name="phone" type="tel" placeholder="07… or +254…" maxLength={24} required disabled={busy}/></label>:<>
     <label>Bank name<input name="bankName" maxLength={100} required disabled={busy}/></label>
     <label>Bank / branch code<input name="bankCode" maxLength={20} pattern="[A-Za-z0-9-]+" required disabled={busy}/></label>
     <label>Bank account number<input name="accountNumber" inputMode="numeric" pattern="[0-9 ]{6,34}" maxLength={34} required disabled={busy}/></label>
    </>}
    <p className="text-xs text-muted-foreground">Details are encrypted on the server; only a masked destination is shown here. Never enter an M-Pesa PIN, bank password, card number or OTP. Saving details does not initiate a transfer.</p>
    <button type="submit" disabled={busy}>{busy?'Saving…':'Save payout details'}</button>
   </form>}
   {status.requests.length>0&&<div className="space-y-2"><h4 className="font-semibold">Your payout requests</h4>{status.requests.map(request=><div key={request.id} className="rounded-lg border border-border p-3 text-sm"><p>{formatCommission(Number(request.amount_minor),'KES')} · {request.method==='mpesa'?'M-Pesa':'Bank transfer'} · {request.masked_destination}</p><p>Status: {request.status.replace(/_/g,' ')} · {new Date(request.created_at).toLocaleString()}</p></div>)}</div>}
  </>}
 </section>;
}
