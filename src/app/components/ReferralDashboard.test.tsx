vi.mock('./ReferralPayouts',()=>({ReferralPayouts:()=>null}));
import React from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import type {ReferralDashboardRow} from '../services/referrals';
const mocks=vi.hoisted(()=>({user:{id:'owner'} as {id:string}|null,load:vi.fn(),code:vi.fn(),copy:vi.fn()}));
vi.mock('../context/AuthContext',()=>({useAuth:()=>({user:mocks.user})}));
vi.mock('../services/referrals',async()=>({...await vi.importActual('../services/referrals'),getReferralDashboard:mocks.load,getOrCreateReferralCode:mocks.code}));
import {ReferralDashboard} from './ReferralDashboard';
const data:ReferralDashboardRow[]=[
 {referral_id:'12345678-1234-1234-1234-123456789012',registered_at:'2026-10-01T08:15:00Z',current_plan:'premium',commission_rate_basis_points:1500,commissions:[{currency:'KES',pending_minor:1500,paid_minor:0,reversed_minor:0,purchases:1}]},
 {referral_id:'abcdef12-1234-1234-1234-123456789012',registered_at:'2026-10-02T11:30:00Z',current_plan:'free',commission_rate_basis_points:1500,commissions:[{currency:'USD',pending_minor:0,paid_minor:14,reversed_minor:0,purchases:1}]},
];
beforeEach(()=>{vi.clearAllMocks();mocks.user={id:'owner'};mocks.load.mockResolvedValue(data);mocks.code.mockResolvedValue('INVITE');Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:mocks.copy.mockResolvedValue(undefined)}});});
afterEach(cleanup);
describe('private Premium referral dashboard',()=>{
 it('shows anonymous IDs, real registration date/time, account plan, rates and currency amounts',async()=>{
  render(<ReferralDashboard/>);
  expect(await screen.findByText('REF-12345678123412341234123456789012')).toBeTruthy();
  expect(screen.getAllByText('15% per pass')).toHaveLength(2);
  const record=screen.getByText('REF-12345678123412341234123456789012').closest('tr')!;
  expect(within(record).getByText('Premium')).toBeTruthy();
  expect(record.querySelector('time')?.dateTime).toBe(data[0].registered_at);
  expect(record.querySelector('time')?.textContent).toMatch(/2026/);
  expect(screen.getAllByText(/KSh/).length).toBeGreaterThan(0);
  expect(screen.getAllByText('USD').length).toBeGreaterThan(0);
  expect(screen.getByText(/minimum payout request is KSh 3,000/)).toBeTruthy();
 });
 it('uses a semantic table with all requested columns inside a phone-scroll region',async()=>{
  render(<ReferralDashboard/>);await screen.findByText('REF-12345678123412341234123456789012');
  const table=screen.getByRole('table');
  for(const label of ['Referral ID','Registered date & time','Plan','Commission rate','Currency','Verified purchases','Pending','Paid','Reversed']) {
   expect(within(table).getByRole('columnheader',{name:label})).toBeTruthy();
  }
  expect(screen.getByRole('region',{name:'Referral details table'}).getAttribute('tabindex')).toBe('0');
  expect(within(table).getAllByRole('row')).toHaveLength(3);
 });
 it('keeps multiple currencies in distinct rows under the same anonymous referral',async()=>{
  mocks.load.mockResolvedValue([{...data[0],commissions:[...data[0].commissions,...data[1].commissions]}]);
  render(<ReferralDashboard/>);const id=await screen.findByText('REF-12345678123412341234123456789012');
  expect(id.getAttribute('rowspan')).toBe('2');
  expect(screen.getByRole('table').querySelectorAll('tbody tr')).toHaveLength(2);
  expect(screen.getByRole('table').querySelectorAll('tbody time')).toHaveLength(1);
 });
 it('filters by ID, plan and currency without changing overall balances',async()=>{
  render(<ReferralDashboard/>);await screen.findByText('REF-12345678123412341234123456789012');
  fireEvent.change(screen.getByLabelText('Account plan'),{target:{value:'free'}});
  expect(screen.queryByText('REF-12345678123412341234123456789012')).toBeNull();
  expect(screen.getByText('REF-ABCDEF12123412341234123456789012')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Commission currency'),{target:{value:'KES'}});
  expect(screen.getByText('No referrals match these filters.')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Account plan'),{target:{value:'all'}});
  fireEvent.change(screen.getByLabelText('Commission currency'),{target:{value:'all'}});
  fireEvent.change(screen.getByLabelText('Search referral ID'),{target:{value:'abcdef'}});
  expect(screen.getByText('REF-ABCDEF12123412341234123456789012')).toBeTruthy();
 });
 it('copies the same signup link and supports refreshing the dashboard',async()=>{
  render(<ReferralDashboard/>);await screen.findByText('REF-12345678123412341234123456789012');
  fireEvent.click(screen.getByRole('button',{name:'Copy invite link'}));
  await waitFor(()=>expect(mocks.copy).toHaveBeenCalledWith(`${window.location.origin}/?ref=INVITE`));
  fireEvent.click(screen.getByRole('button',{name:'Refresh referrals'}));
  await waitFor(()=>expect(mocks.load).toHaveBeenCalledTimes(2));
 });
 it('shows unavailable rather than inventing signup dates, plans or zero balances',async()=>{
  mocks.load.mockResolvedValue(null);render(<ReferralDashboard/>);
  expect((await screen.findByText(/Referral details are unavailable/)).getAttribute('role')).toBe('status');
  expect(screen.queryByText('Friends registered')).toBeNull();
 });
 it('shows a confirmed empty state and never loads private data when signed out',async()=>{
  mocks.load.mockResolvedValue([]);const view=render(<ReferralDashboard/>);
  await screen.findByText('No friends have registered through your link yet.');
  view.unmount();mocks.user=null;vi.clearAllMocks();render(<ReferralDashboard/>);
  expect(screen.getByText(/Sign in to view your private/)).toBeTruthy();expect(mocks.load).not.toHaveBeenCalled();
 });
 it('clears another account’s referral details immediately on account switch',async()=>{
  const view=render(<ReferralDashboard/>);await screen.findByText('REF-12345678123412341234123456789012');
  mocks.user={id:'other-owner'};mocks.load.mockReturnValue(new Promise(()=>{}));view.rerender(<ReferralDashboard/>);
  expect(screen.queryByText('REF-12345678123412341234123456789012')).toBeNull();
  expect(screen.getByRole('status').textContent).toContain('Loading');
 });
});
