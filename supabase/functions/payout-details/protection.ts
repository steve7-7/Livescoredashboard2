export type PayoutInput = {method:'mpesa';phone:string;name:string}|{method:'bank';bankName:string;bankCode:string;accountNumber:string;name:string};
/** No PIN, password, card, OTP or online-banking credentials are collected. */
export function validateDetails(body:Record<string,unknown>):PayoutInput {
 if(!body||typeof body!=='object'||Array.isArray(body))throw new Error('Invalid payout details.');
 const text=(key:string,max=100)=>typeof body[key]==='string'?(body[key] as string).trim().slice(0,max):'';
 const name=text('name');
 if(name.length<2)throw new Error('Enter the account holder name.');
 if(body.method==='mpesa'){
  const raw=text('phone').replace(/[\s()-]/g,'');
  const phone=raw.replace(/^\+254/,'254').replace(/^0([17])/,'254$1');
  if(!/^254[17]\d{8}$/.test(phone))throw new Error('Enter a valid Kenyan M-Pesa phone number.');
  return {method:'mpesa',phone,name};
 }
 if(body.method==='bank'){
  const bankName=text('bankName'),bankCode=text('bankCode',20),accountNumber=text('accountNumber',34).replace(/\s/g,'');
  if(!bankName||!bankCode||!/^[A-Za-z0-9-]{1,20}$/.test(bankCode)||!/^\d{6,34}$/.test(accountNumber))throw new Error('Enter the bank name, bank/branch code and a valid account number.');
  return {method:'bank',bankName,bankCode,accountNumber,name};
 }
 throw new Error('Choose M-Pesa or bank transfer.');
}
export const maskedDestination=(details:PayoutInput)=>`${details.method==='mpesa'?'M-Pesa':'Bank'} ****${(details.method==='mpesa'?details.phone:details.accountNumber).slice(-4)}`;
/** AES-GCM with fresh random IV and owner-bound associated data; secret stays server-only. */
export async function encryptDetails(details:PayoutInput,keyBase64:string,owner:string){
 const raw=Uint8Array.from(atob(keyBase64),char=>char.charCodeAt(0));
 if(raw.length!==32)throw new Error('Invalid encryption key');
 const key=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(owner)},key,new TextEncoder().encode(JSON.stringify(details)));
 return `v1:${btoa(String.fromCharCode(...iv))}:${btoa(String.fromCharCode(...new Uint8Array(ciphertext)))}`;
}
