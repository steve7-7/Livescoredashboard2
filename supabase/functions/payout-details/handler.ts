import {encryptDetails,maskedDestination,validateDetails} from './protection.ts';
export interface PayoutDependencies {
 configured:boolean;
 encryptionKey:string;
 authenticate:(token:string)=>Promise<string|null>;
 save:(owner:string,method:string,masked:string,encrypted:string)=>Promise<'threshold'|'failed'|null>;
}
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type','Content-Type':'application/json','Cache-Control':'no-store'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
export async function handlePayoutDetails(req:Request,deps:PayoutDependencies){
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 if(!deps.configured)return json({error:'Secure payout-details collection is not configured yet.'},503);
 const header=req.headers.get('Authorization')??'';
 const token=/^Bearer\s+/i.test(header)?header.replace(/^Bearer\s+/i,''):'';
 if(!token)return json({error:'Sign in required'},401);
 try{
  const owner=await deps.authenticate(token);
  if(!owner)return json({error:'Invalid or expired session'},401);
  const reader=req.body?.getReader();if(!reader)return json({error:'Details required'},400);
  let size=0,text='';const decoder=new TextDecoder();
  while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>4096){await reader.cancel();return json({error:'Details too large'},413);}text+=decoder.decode(chunk.value,{stream:true});}
  text+=decoder.decode();
  let details;try{details=validateDetails(JSON.parse(text));}catch(e){return json({error:e instanceof SyntaxError?'Invalid details':e instanceof Error?e.message:'Invalid details'},400);}
  const encrypted=await encryptDetails(details,deps.encryptionKey,owner);
  const error=await deps.save(owner,details.method,maskedDestination(details),encrypted);
  if(error)return json({error:error==='threshold'?'Payout details unlock at KSh 300.':'Could not save payout details. Please try again.'},400);
  return json({saved:true,method:details.method,masked_destination:maskedDestination(details)});
 }catch{return json({error:'Secure payout-details collection is temporarily unavailable.'},503);}
}
