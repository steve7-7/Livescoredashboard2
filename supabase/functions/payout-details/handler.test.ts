// @vitest-environment node
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {handlePayoutDetails,type PayoutDependencies} from './handler';
let deps:PayoutDependencies;
const input={method:'mpesa',phone:'0712345678',name:'Private Holder',user_id:'forged-owner',pin:'1234'};
const request=(body:unknown=input,token='Bearer valid')=>new Request('https://example.test/payout-details',{method:'POST',headers:{Authorization:token},body:JSON.stringify(body)});
beforeEach(()=>{deps={configured:true,encryptionKey:btoa(String.fromCharCode(...new Uint8Array(32).fill(7))),authenticate:vi.fn(async()=> 'real-owner'),save:vi.fn(async()=>null)};});
describe('secure payout details endpoint',()=>{
 it('authenticates server-side, ignores a forged owner, and saves only encrypted details plus a masked destination',async()=>{
  const response=await handlePayoutDetails(request(),deps);
  expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(deps.save).toHaveBeenCalledWith('real-owner','mpesa','M-Pesa ****5678',expect.stringMatching(/^v1:/));
  const output=JSON.stringify(await response.json());
  expect(output).not.toContain('0712345678');expect(output).not.toContain('Private Holder');expect(output).not.toContain('forged-owner');
  expect(JSON.stringify(vi.mocked(deps.save).mock.calls)).not.toContain('Private Holder');
 });
 it('denies missing/expired sessions without collecting or saving details',async()=>{
  expect((await handlePayoutDetails(request(input,''),deps)).status).toBe(401);
  vi.mocked(deps.authenticate).mockResolvedValue(null);
  expect((await handlePayoutDetails(request(),deps)).status).toBe(401);expect(deps.save).not.toHaveBeenCalled();
 });
 it('fails closed when encryption/services are unconfigured and respects server-side balance rejection',async()=>{
  deps.configured=false;expect((await handlePayoutDetails(request(),deps)).status).toBe(503);expect(deps.authenticate).not.toHaveBeenCalled();
  deps.configured=true;vi.mocked(deps.save).mockResolvedValue('threshold');
  expect((await (await handlePayoutDetails(request(),deps)).json()).error).toContain('KSh 300');
 });
 it('rejects oversized or invalid bodies without saving them',async()=>{
  expect((await handlePayoutDetails(request({...input,name:'a'.repeat(5000)}),deps)).status).toBe(413);
  expect((await handlePayoutDetails(request(null),deps)).status).toBe(400);
  expect((await handlePayoutDetails(request({...input,phone:'123'}),deps)).status).toBe(400);
  expect(deps.save).not.toHaveBeenCalled();
 });
 it('does not allow non-POST writes',async()=>{
  expect((await handlePayoutDetails(new Request('https://example.test',{method:'GET'}),deps)).status).toBe(405);
  expect((await handlePayoutDetails(new Request('https://example.test',{method:'OPTIONS'}),deps)).status).toBe(200);
  expect(deps.save).not.toHaveBeenCalled();
 });
});
