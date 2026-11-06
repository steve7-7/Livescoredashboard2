import React from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import type {ReferralCommission} from '../services/referrals';
import {commissionTotals,formatCommission} from '../services/referrals';
const mocks=vi.hoisted(()=>({commissions:null as ReferralCommission[]|null,copy:vi.fn()}));
vi.mock('../hooks/useReferrals',()=>({useReferrals:()=>({code:'INVITE',link:'https://scorehub.hyper.co.ke/?ref=INVITE',referrals:[{id:'old',status:'rewarded',reward_hours:24,created_at:'2026-01-01'}],stats:{total:1,rewarded:1,hoursEarned:24},loading:false,commissions:mocks.commissions,balances:commissionTotals(mocks.commissions??[])})}));
import {ReferralsSection} from './ReferralsSection';
beforeEach(()=>{mocks.commissions=null;vi.clearAllMocks();Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:mocks.copy.mockResolvedValue(undefined)}});});
afterEach(cleanup);
describe('purchase-based referral dashboard',()=>{
 it('describes recurring cash commissions, not free premium for signup',()=>{
  render(<ReferralsSection/>);
  expect(screen.getByText(/15% cash commission on every Premium pass/)).toBeTruthy();
  expect(screen.getByText(/Signup alone does not earn/)).toBeTruthy();
  expect(screen.getByText('Legacy premium reward')).toBeTruthy();
  expect(screen.queryByText(/24h|24 hours|Premium time|premium earned/)).toBeNull();
  expect(screen.getByRole('status').textContent).toContain('unavailable');
 });
 it('keeps currencies separate and excludes reversed records from earnings',()=>{
  mocks.commissions=[{id:'1',currency:'KES',purchase_amount_minor:10000,commission_amount_minor:1500,status:'pending',created_at:''},{id:'2',currency:'USD',purchase_amount_minor:99,commission_amount_minor:14,status:'paid',created_at:''},{id:'3',currency:'KES',purchase_amount_minor:10000,commission_amount_minor:1500,status:'reversed',created_at:''}];
  render(<ReferralsSection/>);
  expect(screen.getByText(`Pending: ${formatCommission(1500,'KES').replace(/\s/g,' ')}`)).toBeTruthy();
  expect(screen.getByText(`Paid: ${formatCommission(14,'USD').replace(/\s/g,' ')}`)).toBeTruthy();
  expect(screen.getByText(/Cash withdrawal is not available yet/)).toBeTruthy();
 });
 it('distinguishes a confirmed empty ledger from an unavailable ledger',()=>{
  mocks.commissions=[];render(<ReferralsSection/>);
  expect(screen.getByText('No cash commissions recorded yet.')).toBeTruthy();
  expect(screen.queryByRole('status')).toBeNull();
 });
 it('preserves code/link copying and replaces old promises in share links',async()=>{
  render(<ReferralsSection/>);
  fireEvent.click(screen.getByRole('button',{name:'Copy invite link'}));
  await waitFor(()=>expect(mocks.copy).toHaveBeenCalledWith('https://scorehub.hyper.co.ke/?ref=INVITE'));
  const share=screen.getByRole('link',{name:'WhatsApp'}).getAttribute('href')!;
  expect(decodeURIComponent(share)).toContain('15% cash commission on every Premium pass');
  expect(decodeURIComponent(share)).not.toContain('24h');
 });
});
