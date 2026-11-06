import {createClient} from 'npm:@supabase/supabase-js@2';
import {handlePayoutDetails} from './handler.ts';
Deno.serve(async(req:Request)=>{
 const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),key=Deno.env.get('PAYOUT_DETAILS_ENCRYPTION_KEY');
 return handlePayoutDetails(req,{
  configured:Boolean(url&&anon&&service&&key),encryptionKey:key??'',
  authenticate:async(token)=>{
   const client=createClient(url!,anon!,{auth:{persistSession:false}});
   const {data,error}=await client.auth.getUser(token);
   return error?null:data?.user?.id??null;
  },
  save:async(owner,method,masked,encrypted)=>{
   const paymentServiceClient=createClient(url!,service!,{auth:{persistSession:false}});
   const {error}=await paymentServiceClient.rpc('save_referral_payout_details',{p_user_id:owner,p_method:method,p_masked_destination:masked,p_encrypted_details:encrypted});
   return error?(error.message.includes('KSh 300')?'threshold':'failed'):null;
  },
 });
});
