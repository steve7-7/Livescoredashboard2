import React from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {MemoryRouter} from 'react-router';

const mocks = vi.hoisted(()=>({
  user:{id:'account-1',name:'Alex Fan',email:'alex@example.test',country:'Kenya',bio:'Basketball fan',plan:'free',plan_expires_at:null as string|null},
  updateProfile:vi.fn(),toggleFavorite:vi.fn(),clearFavorites:vi.fn(),setEnabled:vi.fn(),
  favorites:['Boston Celtics'],supported:true,permission:'granted',enabled:true,
}));
vi.mock('../context/AuthContext',()=>({useAuth:()=>({user:mocks.user,updateProfile:mocks.updateProfile})}));
vi.mock('../hooks/useFavoriteTeams',()=>({useFavoriteTeams:()=>({favorites:mocks.favorites,isFavorite:(team:string)=>mocks.favorites.includes(team),toggleFavorite:mocks.toggleFavorite,clearFavorites:mocks.clearFavorites})}));
vi.mock('../hooks/usePushNotifications',()=>({usePushNotifications:()=>({supported:mocks.supported,permission:mocks.permission,enabled:mocks.enabled,setEnabled:mocks.setEnabled})}));
vi.mock('../data/sportsData',()=>({getKnownTeams:()=>['Boston Celtics','Arsenal']}));
vi.mock('../components/ReferralsSection',()=>({ReferralsSection:()=> <p>Existing referrals panel</p>}));
vi.mock('@/lib/supabase',()=>({supabase:{auth:{updateUser:vi.fn()}}}));
import {Settings} from './Settings';
const renderPage=()=>render(<MemoryRouter><Settings/></MemoryRouter>);
beforeEach(()=>{
  vi.clearAllMocks();mocks.updateProfile.mockResolvedValue(undefined);
  mocks.user.plan='free';mocks.user.plan_expires_at=null;
  mocks.supported=true;mocks.permission='granted';mocks.enabled=true;
});
afterEach(cleanup);

describe('mobile account dashboard',()=>{
 it('provides section anchors, real account summaries, and existing payment/referral destinations',()=>{
  renderPage();
  const navigation=screen.getByRole('navigation',{name:'Account sections'});
  for(const link of within(navigation).getAllByRole('link')) {
   expect(document.getElementById(link.getAttribute('href')!.slice(1))).toBeTruthy();
  }
  expect(screen.getByText('Teams you follow').closest('a')?.textContent).toContain('1');
  expect(screen.getByText('Browser alerts').closest('a')?.textContent).toContain('On');
  expect(screen.getByText('Current plan').closest('a')?.textContent).toContain('Free plan');
  expect(screen.getByRole('link',{name:'View Pass & Payments'}).getAttribute('href')).toBe('/subscription');
  expect(screen.getByText('Existing referrals panel').closest('#account-referrals')).toBeTruthy();
 });
 it('does not expose webhook testing on the account page',()=>{
  renderPage();
  expect(screen.queryByText('Developer Tools')).toBeNull();
  expect(document.querySelector('a[href="/webhook"]')).toBeNull();
 });
 it('saves the same profile payload and confirms success',async()=>{
  renderPage();fireEvent.click(screen.getByRole('button',{name:'Edit Profile'}));
  fireEvent.change(screen.getByLabelText('Full Name'),{target:{value:'Alex Updated'}});
  fireEvent.change(screen.getByLabelText('Country'),{target:{value:'Uganda'}});
  fireEvent.change(screen.getByLabelText('Bio'),{target:{value:'Matchday fan'}});
  fireEvent.click(screen.getByRole('button',{name:'Save'}));
  await waitFor(()=>expect(mocks.updateProfile).toHaveBeenCalledWith({name:'Alex Updated',country:'Uganda',bio:'Matchday fan'}));
  expect(await screen.findByRole('status')).toHaveProperty('textContent','Profile updated successfully.');
  expect(screen.queryByRole('button',{name:'Save'})).toBeNull();
 });
 it('retains edits on failure and offers retry without leaking server details',async()=>{
  mocks.updateProfile.mockRejectedValueOnce(new Error('private server details'));
  renderPage();fireEvent.click(screen.getByRole('button',{name:'Edit Profile'}));
  fireEvent.change(screen.getByLabelText('Full Name'),{target:{value:'Retry name'}});
  fireEvent.click(screen.getByRole('button',{name:'Save'}));
  expect((await screen.findByRole('alert')).textContent).toContain('Could not save');
  expect(screen.getByLabelText('Full Name')).toHaveProperty('value','Retry name');
  fireEvent.click(screen.getByRole('button',{name:'Save'}));
  await screen.findByText('Profile updated successfully.');
  expect(mocks.updateProfile).toHaveBeenCalledTimes(2);
 });
 it('cancels profile edits without calling updateProfile',()=>{
  renderPage();fireEvent.click(screen.getByRole('button',{name:'Edit Profile'}));
  fireEvent.change(screen.getByLabelText('Country'),{target:{value:'Elsewhere'}});
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
  fireEvent.click(screen.getByRole('button',{name:'Edit Profile'}));
  expect(screen.getByLabelText('Country')).toHaveProperty('value','Kenya');
  expect(mocks.updateProfile).not.toHaveBeenCalled();
 });
 it('preserves favourite team search, follow, unfollow, and clear actions',()=>{
  renderPage();
  fireEvent.click(screen.getByRole('button',{name:'Unfollow Boston Celtics'}));
  expect(mocks.toggleFavorite).toHaveBeenCalledWith('Boston Celtics');
  fireEvent.change(screen.getByLabelText('Search favourite teams'),{target:{value:'Arsenal'}});
  fireEvent.click(screen.getByRole('button',{name:'Arsenal'}));
  expect(mocks.toggleFavorite).toHaveBeenCalledWith('Arsenal');
  fireEvent.click(screen.getByRole('button',{name:'Clear all (1)'}));
  expect(mocks.clearFavorites).toHaveBeenCalledTimes(1);
 });
 it('uses the existing browser notification toggle',()=>{
  renderPage();fireEvent.click(screen.getByRole('button',{name:'Background browser notifications'}));
  expect(mocks.setEnabled).toHaveBeenCalledWith(false);
 });
 it.each([['denied',true,'Blocked'],['unsupported',false,'Unsupported'],['default',true,'Off']])('does not claim browser alerts are on for %s',(permission,supported,label)=>{
  mocks.permission=permission;mocks.supported=supported;
  renderPage();expect(screen.getByText('Browser alerts').closest('a')?.textContent).toContain(label);
 });
 it('keeps expired passes on the free-plan summary',()=>{
  mocks.user.plan='premium';mocks.user.plan_expires_at='2000-01-01T00:00:00Z';
  renderPage();expect(screen.getByText('Current plan').closest('a')?.textContent).toContain('Free plan');
 });
});
