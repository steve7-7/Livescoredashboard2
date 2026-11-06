import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({session:vi.fn(),invoke:vi.fn(),rpc:vi.fn()}));
vi.mock('@/lib/supabase',()=>({SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'public-test-key',supabase:{auth:{getSession:mocks.session},functions:{invoke:mocks.invoke},rpc:mocks.rpc}}));
import {loadPayoutStatus,requestPayout,savePayoutDetails} from './referralPayouts';
beforeEach(()=>{vi.clearAllMocks();mocks.session.mockResolvedValue({data:{session:{user:{id:'owner'},access_token:'test-session'}}});mocks.invoke.mockResolvedValue({error:null});});
afterEach(()=>vi.unstubAllGlobals());
describe('payout client session boundaries',()=>{
 it('sends payout details to the encrypting function using the intended account session',async()=>{
  await savePayoutDetails('owner',{method:'mpesa',phone:'0712345678',name:'Holder'});
  expect(mocks.invoke).toHaveBeenCalledWith('payout-details',{body:{method:'mpesa',phone:'0712345678',name:'Holder'},headers:{Authorization:'Bearer test-session'}});
 });
 it('blocks writes if the signed-in account changes',async()=>{
  await expect(savePayoutDetails('other-owner',{method:'bank'})).rejects.toThrow('account changed');
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  await expect(requestPayout('other-owner')).rejects.toThrow('account changed');
  expect(mocks.invoke).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
 });
 it('does not send an amount, destination, owner or currency in payout requests',async()=>{
  const fetcher=vi.fn(async()=>new Response(JSON.stringify('request-id'),{status:200}));vi.stubGlobal('fetch',fetcher);
  expect(await requestPayout('owner')).toBe('request-id');
  expect(fetcher).toHaveBeenCalledWith('https://example.supabase.co/rest/v1/rpc/request_referral_payout',expect.objectContaining({method:'POST',body:'{}',headers:expect.objectContaining({Authorization:'Bearer test-session'})}));
 });
 it('shows unavailable rather than fabricated eligibility when the RPC fails',async()=>{
  mocks.rpc.mockResolvedValue({error:{message:'not deployed'},data:null});expect(await loadPayoutStatus()).toBeNull();
 });
});
