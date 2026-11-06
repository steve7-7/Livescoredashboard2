import React from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import type {PayoutStatus} from '../services/referralPayouts';
const mocks=vi.hoisted(()=>({load:vi.fn(),save:vi.fn(),request:vi.fn()}));
vi.mock('../services/referralPayouts',()=>({loadPayoutStatus:mocks.load,savePayoutDetails:mocks.save,requestPayout:mocks.request}));
import {ReferralPayouts} from './ReferralPayouts';
const status=(balance:number,details=false):PayoutStatus=>({currency:'KES',earned_pending_minor:balance,available_minor:balance,details_minimum_minor:30000,payout_minimum_minor:300000,details:details?{method:'mpesa',masked_destination:'M-Pesa ****5678',updated_at:''}:null,requests:[]});
beforeEach(()=>{vi.clearAllMocks();mocks.save.mockResolvedValue(undefined);mocks.request.mockResolvedValue('request-id');});
afterEach(cleanup);
describe('referral payout controls',()=>{
 it.each([29999,30000])('unlocks payout details at exactly KSh 300: %s',async(balance)=>{
  mocks.load.mockResolvedValue(status(balance));render(<ReferralPayouts ownerId="owner"/>);
  const button=await screen.findByRole('button',{name:'Add payout details'});
  expect(button).toHaveProperty('disabled',balance<30000);
  expect(screen.getByRole('button',{name:/Request payout/})).toHaveProperty('disabled',true);
 });
 it('supports M-Pesa and bank details, clearing raw fields after a secure save',async()=>{
  mocks.load.mockResolvedValue(status(30000));render(<ReferralPayouts ownerId="owner"/>);
  fireEvent.click(await screen.findByRole('button',{name:'Add payout details'}));
  fireEvent.change(screen.getByLabelText('Account holder name'),{target:{value:'Account Holder'}});
  fireEvent.change(screen.getByLabelText('M-Pesa phone number'),{target:{value:'0712345678'}});
  fireEvent.click(screen.getByRole('button',{name:'Save payout details'}));
  await waitFor(()=>expect(mocks.save).toHaveBeenCalledWith('owner',{method:'mpesa',name:'Account Holder',phone:'0712345678'}));
  await screen.findByText('Payout details saved securely.');
  expect(screen.queryByLabelText('M-Pesa phone number')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Add payout details'}));
  fireEvent.change(screen.getByLabelText('Payout method'),{target:{value:'bank'}});
  expect(screen.getByLabelText('Bank name')).toBeTruthy();expect(screen.getByLabelText('Bank account number')).toBeTruthy();
  expect(screen.queryByLabelText('M-Pesa phone number')).toBeNull();
 });
 it.each([299999,300000])('requires saved details and KSh 3,000 before requesting: %s',async(balance)=>{
  mocks.load.mockResolvedValue(status(balance,true));render(<ReferralPayouts ownerId="owner"/>);
  const button=await screen.findByRole('button',{name:/Request payout/});
  expect(button).toHaveProperty('disabled',balance<300000);
  if(balance===300000){fireEvent.click(button);await waitFor(()=>expect(mocks.request).toHaveBeenCalledWith('owner'));expect(await screen.findByText(/No money has been transferred yet/)).toBeTruthy();}
 });
 it('does not collect payout details if the secure service is unavailable',async()=>{
  mocks.load.mockResolvedValue(null);render(<ReferralPayouts ownerId="owner"/>);
  await screen.findByText(/Payout services are not available yet/);
  expect(screen.queryByLabelText('Account holder name')).toBeNull();
  expect(screen.queryByRole('button',{name:'Add payout details'})).toBeNull();
 });
});
