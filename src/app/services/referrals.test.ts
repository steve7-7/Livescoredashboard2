import {beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({from:vi.fn(),select:vi.fn(),eq:vi.fn(),order:vi.fn(),range:vi.fn(),rpc:vi.fn()}));
vi.mock('@/lib/supabase',()=>({supabase:{from:mocks.from,rpc:mocks.rpc}}));
import {getMyCommissions,commissionTotals,getReferralDashboard} from './referrals';
beforeEach(()=>{
 vi.clearAllMocks();const chain={select:mocks.select,eq:mocks.eq,order:mocks.order,range:mocks.range};
 mocks.from.mockReturnValue(chain);mocks.select.mockReturnValue(chain);mocks.eq.mockReturnValue(chain);mocks.order.mockReturnValue(chain);
});
describe('cash commission reads',()=>{
 it('filters by owner and paginates beyond the default database row cap',async()=>{
  const row={id:'1',currency:'KES',purchase_amount_minor:10000,commission_amount_minor:1500,status:'pending',created_at:''};
  mocks.range.mockResolvedValueOnce({data:Array(1000).fill(row),error:null}).mockResolvedValueOnce({data:[row],error:null});
  const rows=await getMyCommissions('owner');
  expect(rows).toHaveLength(1001);
  expect(mocks.eq).toHaveBeenCalledWith('referrer_id','owner');
  expect(mocks.range.mock.calls).toEqual([[0,999],[1000,1999]]);
  expect(commissionTotals(rows!).KES.pending).toBe(1501500);
 });
 it('does not present a partial balance when a later page fails',async()=>{
  mocks.range.mockResolvedValueOnce({data:Array(1000).fill({}),error:null}).mockResolvedValueOnce({data:null,error:{message:'offline'}});
  expect(await getMyCommissions('owner')).toBeNull();
 });
 it('reports unavailable on thrown requests and zero only on a confirmed empty response',async()=>{
  mocks.range.mockRejectedValueOnce(new Error('offline'));
  expect(await getMyCommissions('owner')).toBeNull();
  mocks.range.mockResolvedValueOnce({data:[],error:null});
  expect(await getMyCommissions('owner')).toEqual([]);
 });
});

describe('private referral dashboard transport',()=>{
 it('uses the owner-scoped RPC with bounded pages, not public profile/name queries',async()=>{
  mocks.rpc.mockResolvedValueOnce({data:Array(100).fill({referral_id:'anonymous'}),error:null}).mockResolvedValueOnce({data:[{referral_id:'last'}],error:null});
  expect(await getReferralDashboard()).toHaveLength(101);
  expect(mocks.rpc.mock.calls).toEqual([
   ['get_referral_dashboard',{p_offset:0,p_limit:100}],
   ['get_referral_dashboard',{p_offset:100,p_limit:100}],
  ]);
  expect(mocks.from).not.toHaveBeenCalled();
 });
 it('returns unavailable instead of a partial referral list on RPC errors',async()=>{
  mocks.rpc.mockResolvedValueOnce({data:null,error:{message:'migration missing'}});
  expect(await getReferralDashboard()).toBeNull();
 });
});
