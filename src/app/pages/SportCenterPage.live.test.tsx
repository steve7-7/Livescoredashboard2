/// <reference types="node" />
import React from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {readFileSync} from 'node:fs';
import {SportCenterPage} from './SportCenterPage';
import {centreDataFrom} from './sportCenterData';
import type {LiveMatch} from '@/app/data/sportsData';
import {useSportCenterData} from '@/app/hooks/useSportCenterData';
vi.mock('@/app/components/sports/SportCenterNews',()=>({SportCenterNews:()=>null}));
vi.mock('@/app/hooks/useSportCenterData',()=>({useSportCenterData:vi.fn()}));
const feed=vi.mocked(useSportCenterData);
const match:LiveMatch={id:91,sport:'basketball',league:'NBA',homeTeam:'Test Home',awayTeam:'Test Away',homeScore:84,awayScore:79,status:'live',time:'Q3 04:32',homeAbbr:'TH',awayAbbr:'TA',homeColor:'',awayColor:'',kickoffAt:new Date().toISOString()};
function props(){return centreDataFrom('basketball',[match,{...match,id:92,league:'NBL',homeTeam:'NBL Home'}],{leaders:{league:'nba',name:'NBA',stat:'points',label:'PPG',players:[{name:'New Live Player',team:'Real Team',display:'31.2',headshot:null,position:'PG',team_logo:null}]}});}
beforeEach(()=>{feed.mockReset();feed.mockReturnValue({props:props(),source:'live',loading:false});});
afterEach(cleanup);
describe('centre live-data regressions',()=>{
 it('offers the same region values the competition rows use',()=>{
  render(<SportCenterPage sport="basketball"/>);
  const select=screen.getByRole('combobox',{name:'Filter region'});
  expect(within(select).getByRole('option',{name:'Oceania'})).toBeTruthy();
  fireEvent.change(select,{target:{value:'Oceania'}});
  expect(document.querySelectorAll('.sh-game')).toHaveLength(1);
  expect(document.querySelector('.sh-game')?.textContent).toContain('NBL Home');
 });
 it('shows the partial-schedule warning without hiding the successful board',()=>{
  feed.mockReturnValue({props:props(),source:'live',loading:false,warning:'Incomplete schedule — NBA unavailable.'});
  render(<SportCenterPage sport="basketball"/>);
  expect(screen.getByText('Incomplete schedule — NBA unavailable.')).toBeTruthy();expect(document.querySelector('.sh-game')).toBeTruthy();
 });
 it('only offers continent controls represented by the actual feed',()=>{
  render(<SportCenterPage sport="basketball"/>);
  const nav=screen.getByRole('navigation',{name:'Filter by continent'});
  expect(within(nav).queryByRole('button',{name:'Europe'})).toBeNull();expect(within(nav).queryByRole('button',{name:'Africa'})).toBeNull();
  expect(within(nav).getByRole('button',{name:'Oceania'})).toBeTruthy();
 });
 it('preserves API unit abbreviations and provides profile and full leaderboard navigation',()=>{
  render(<SportCenterPage sport="basketball"/>);
  const card=document.querySelector('.sh-pcard') as HTMLElement;
  expect(within(card).getAllByText('PPG')).toHaveLength(3);
  expect(screen.getByRole('link',{name:'Player profile: New Live Player'}).getAttribute('href')).toBe('/basketball/player/new-live-player');
  expect(screen.getByRole('link',{name:/Open full leaderboard/}).getAttribute('href')).toBe('/basketball/top-scorers');
  expect(screen.getByRole('button',{name:'View all'})).toBeTruthy();
 });
 it('sends the selected matchday to the feed hook, not only a local filter',()=>{
  render(<SportCenterPage sport="basketball"/>);
  fireEvent.click(within(screen.getByRole('group',{name:'Matchday'})).getAllByRole('button')[0]);
  const requested=feed.mock.calls.at(-1)?.[1];
  expect(requested).toMatch(/^\d{4}-\d{1,2}-\d{1,2}$/);
  expect(requested).not.toBe(`${new Date().getFullYear()}-${new Date().getMonth()+1}-${new Date().getDate()}`);
 });
 it('uses live empty-state copy rather than calling an empty live board a demo',()=>{
  feed.mockReturnValue({props:centreDataFrom('basketball',[]),source:'empty',loading:false});
  render(<SportCenterPage sport="basketball"/>);
  expect(screen.getByText('No match to feature for this selection.')).toBeTruthy();
  expect(screen.queryByText(/No demonstration match/)).toBeNull();
 });
 it('labels selected-day failures without displaying fabricated fixtures',()=>{
  feed.mockReturnValue({props:centreDataFrom('basketball',[]),source:'error',loading:false});
  render(<SportCenterPage sport="basketball"/>);
  expect(screen.getByText('Featured match unavailable.')).toBeTruthy();
  expect(document.querySelectorAll('.sh-scard')).toHaveLength(0);
 });
 it('resets inherited grid areas on the separate hub at all viewport widths',()=>{
  const css=readFileSync('src/nba-nfl/hub.css','utf8');
  expect(css).toMatch(/\.sh-hub \.sh-dash\s*\{[^}]*grid-template-areas:\s*none/);
 });
});
