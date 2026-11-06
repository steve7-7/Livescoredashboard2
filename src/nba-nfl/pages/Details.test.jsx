import React from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {MemoryRouter,Routes,Route} from 'react-router';
import TeamPage from './TeamPage';
import MatchPage from './MatchPage';
import TopScorersPage from './TopScorersPage';
import PlayerPage from './PlayerPage';
import {loadTeamDetail,loadMatchSummary,loadLeaderboard} from '../services/espn';
import {resolveTeamId} from '../services/teamIdentity';
vi.mock('../services/espn',async()=>({...await vi.importActual('../services/espn'),isEspnDisabled:()=>false,loadTeamDetail:vi.fn(),loadMatchSummary:vi.fn(),loadLeaderboard:vi.fn(),loadAthleteDetail:vi.fn(async()=>null)}));
vi.mock('../services/teamIdentity',()=>({resolveTeamId:vi.fn(async()=> '2')}));
beforeEach(()=>{sessionStorage.clear();vi.clearAllMocks();loadTeamDetail.mockResolvedValue({games:[],roster:[],info:null});loadMatchSummary.mockRejectedValue(Error('offline'));loadLeaderboard.mockResolvedValue([]);});
afterEach(cleanup);
function page(Component,path,pattern){return render(<MemoryRouter initialEntries={[path]}><Routes><Route path={pattern} element={<Component/>}/><Route path="/basketball/player/:playerKey" element={<PlayerPage/>}/></Routes></MemoryRouter>);}
describe('supplied detail screens',()=>{
 it('loads a team schedule with a resolved numeric team id and keeps a healthy empty schedule empty',async()=>{
  page(TeamPage,'/basketball/team/boston-celtics','/basketball/team/:teamKey');
  await waitFor(()=>expect(loadTeamDetail).toHaveBeenCalledWith('nba','2',{force:false}));
  expect(resolveTeamId).toHaveBeenCalled();
  expect(screen.getByRole('link',{name:'All teams'}).getAttribute('href')).toBe('/teams');
  await screen.findByText('ESPN schedule');
  expect(document.querySelectorAll('.sh-detail-match')).toHaveLength(0);
 });
 it('offers a retry when the team request fails',async()=>{
  loadTeamDetail.mockRejectedValueOnce(Error('offline'));
  page(TeamPage,'/basketball/team/boston-celtics','/basketball/team/:teamKey');
  fireEvent.click(await screen.findByRole('button',{name:'Try again'}));
  await waitFor(()=>expect(loadTeamDetail).toHaveBeenLastCalledWith('nba','2',{force:true}));
 });
 it('handles an unknown team without making a bogus request',()=>{
  page(TeamPage,'/basketball/team/not-a-team','/basketball/team/:teamKey');
  expect(screen.getByText("We couldn't find that team")).toBeTruthy();
  expect(loadTeamDetail).not.toHaveBeenCalled();
 });
 it('links newly fetched scorers to functional profiles, without mixing in demo categories',async()=>{
  loadLeaderboard.mockResolvedValue([{metric:'Real category',entries:[{name:'New Live Player',espnId:'999',team:'Live Team',value:'42',initials:'NP'}]}]);
  page(TopScorersPage,'/basketball/top-scorers','/basketball/top-scorers');
  const link=await screen.findByRole('link',{name:/New Live Player/});
  expect(screen.queryByText('Points per game')).toBeNull();
  fireEvent.click(link);
  expect(screen.getByRole('heading',{name:'New Live Player'})).toBeTruthy();
 });
 it('labels offline scorer boards as demonstration data',async()=>{
  loadLeaderboard.mockRejectedValue(Error('offline'));
  page(TopScorersPage,'/basketball/top-scorers','/basketball/top-scorers');
  await screen.findByText('ESPN unavailable.');
  expect(screen.getAllByText('DEMONSTRATION DATA').length).toBeGreaterThan(0);
 });
 it('uses real match teams/scores ahead of an overlapping demonstration id',async()=>{
  loadMatchSummary.mockResolvedValue({teams:[{name:'Real Home',code:'RH',score:91,homeAway:'home'},{name:'Real Away',code:'RA',score:90,homeAway:'away'}],plays:[{clock:'Q4',text:'Real basket'}],state:'post',statusText:'Final',venue:'Real arena'});
  page(MatchPage,'/basketball/match/1','/basketball/match/:matchId');
  await screen.findByText('Real basket');
  expect(screen.getByText('Real Home')).toBeTruthy();
  expect(screen.queryByText('Boston Celtics')).toBeNull();
  expect(screen.queryByText('Sample play-by-play')).toBeNull();
 });
 it('routes a non-flagship match to its own league',async()=>{
  page(MatchPage,'/basketball/match/401999?competition=ncaam','/basketball/match/:matchId');
  await waitFor(()=>expect(loadMatchSummary).toHaveBeenCalledWith('mens-college-basketball','401999',{force:false}));
  expect(await screen.findByText('ESPN match details are unavailable')).toBeTruthy();
 });
});
