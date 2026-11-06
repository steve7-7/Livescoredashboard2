import {supabase,SUPABASE_URL,SUPABASE_ANON_KEY} from '@/lib/supabase';
export interface PayoutStatus {
 currency:'KES';details_minimum_minor:number;payout_minimum_minor:number;
 earned_pending_minor:number;available_minor:number;
 details:null|{method:'mpesa'|'bank';masked_destination:string;updated_at:string};
 requests:{id:string;amount_minor:number;currency:string;method:string;masked_destination:string;status:string;created_at:string}[];
}
export async function loadPayoutStatus():Promise<PayoutStatus|null>{
 try{const {data,error}=await supabase.rpc('get_referral_payout_status');return error?null:data as PayoutStatus|null;}catch{return null;}
}
export async function savePayoutDetails(ownerId:string,body:Record<string,string>){
 const {data:{session}}=await supabase.auth.getSession();
 if(!session||session.user.id!==ownerId)throw new Error('Your account changed. Sign in and try again.');
 const {error}=await supabase.functions.invoke('payout-details',{body,headers:{Authorization:`Bearer ${session.access_token}`}});
 if(error)throw new Error('Could not save payout details. Confirm your details and balance, or try again later.');
}
export async function requestPayout(ownerId:string){
 const {data:{session}}=await supabase.auth.getSession();
 if(!session||session.user.id!==ownerId)throw new Error('Your account changed. Sign in and try again.');
 const response=await fetch(`${SUPABASE_URL}/rest/v1/rpc/request_referral_payout`,{method:'POST',headers:{Authorization:`Bearer ${session.access_token}`,apikey:SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:'{}'});
 if(!response.ok)throw new Error('Could not request payout. Refresh your balance and check the KSh 3,000 minimum.');
 return await response.json() as string;
}
