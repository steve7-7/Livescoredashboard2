// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {encryptDetails,maskedDestination,validateDetails} from './protection';
describe('payout destination protection',()=>{
 it('normalises M-Pesa and selects only intended fields, never PIN/OTP',()=>{
  const details=validateDetails({method:'mpesa',phone:'0712 345 678',name:'Account Holder',pin:'1234',otp:'999999'});
  expect(details).toEqual({method:'mpesa',phone:'254712345678',name:'Account Holder'});
  expect(maskedDestination(details)).toBe('M-Pesa ****5678');
 });
 it('validates bank transfer fields and rejects malformed destinations',()=>{
  const details=validateDetails({method:'bank',bankName:'Example Bank',bankCode:'001',accountNumber:'1234567890',name:'Account Holder'});
  expect(maskedDestination(details)).toBe('Bank ****7890');
  expect(()=>validateDetails({method:'mpesa',phone:'123',name:'Name'})).toThrow('valid Kenyan');
  expect(()=>validateDetails({method:'bank',bankName:'Bank',bankCode:'123',accountNumber:'nope',name:'Name'})).toThrow('valid account');
 });
 it('encrypts with a unique IV and owner-bound authentication, never plaintext or a client-side secret',async()=>{
  const raw=new Uint8Array(32).fill(7),key=btoa(String.fromCharCode(...raw));
  const details=validateDetails({method:'mpesa',phone:'+254712345678',name:'Account Holder'});
  const first=await encryptDetails(details,key,'owner'),second=await encryptDetails(details,key,'owner');
  expect(first).not.toBe(second);expect(first).not.toContain('254712345678');expect(first).not.toContain('Account Holder');
  const [,ivText,cipherText]=first.split(':');
  const cryptoKey=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  const decode=(text:string)=>Uint8Array.from(atob(text),char=>char.charCodeAt(0));
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(ivText),additionalData:new TextEncoder().encode('owner')},cryptoKey,decode(cipherText));
  expect(JSON.parse(new TextDecoder().decode(plain))).toEqual(details);
  await expect(crypto.subtle.decrypt({name:'AES-GCM',iv:decode(ivText),additionalData:new TextEncoder().encode('other-owner')},cryptoKey,decode(cipherText))).rejects.toThrow();
  await expect(encryptDetails(details,'bad-key','owner')).rejects.toThrow();
 });
});
