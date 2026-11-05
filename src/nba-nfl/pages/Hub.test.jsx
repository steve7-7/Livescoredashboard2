import React from 'react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router';
import BasketballPage from './BasketballPage';
import NFLPage from './NFLPage';
import Hub from './Hub';
import {basketballGames,basketballLeaders,basketballStandings,nflGames} from '../data/sportsData';
import {proxyUrl} from '../services/transport';
import {useEspnFeed} from '../hooks/useEspnFeed';
vi.mock('../hooks/useEspnFeed',()=>({useEspnFeed:vi.fn(()=>({games:[],standings:[],leaders:[],stats:[],meta:{},status:'loading',source:'loading',badge:'LOADING',refresh:vi.fn()}))}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
describe('uploaded sport hub wiring',()=>{
 it('renders the supplied scoreboard, standings and player cards under the app router',()=>{
  render(<MemoryRouter><BasketballPage games={basketballGames} leaders={basketballLeaders} standings={basketballStandings}/></MemoryRouter>);
  expect(screen.getByText('Live Score')).toBeTruthy();
  expect(screen.getByText('League standings')).toBeTruthy();
  expect(screen.getByText('Player Details')).toBeTruthy();
  expect(document.querySelectorAll('main')).toHaveLength(0);
  expect(document.querySelector('a[href^="/basketball/player/"]')).toBeTruthy();
 });
 it('searches the supplied fixture rows',()=>{
  render(<MemoryRouter><BasketballPage games={basketballGames}/></MemoryRouter>);
  const input=document.querySelector('input');fireEvent.change(input,{target:{value:'NoSuchTeam'}});
  expect(document.querySelectorAll('.sh-match')).toHaveLength(0);
 });
 it('requests another selected calendar date',()=>{
  render(<MemoryRouter><BasketballPage/></MemoryRouter>);
  const buttons=document.querySelectorAll('.sh-date-rail button');fireEvent.click(buttons[0]);
  expect(useEspnFeed.mock.calls.at(-1)[0].date).not.toBe(useEspnFeed.mock.calls[0][0].date);
 });
 it('requests the NFL week chosen in its rail',()=>{
  render(<MemoryRouter><NFLPage games={nflGames}/></MemoryRouter>);
  fireEvent.click(document.querySelectorAll('.sh-date-rail button')[2]);
  expect(useEspnFeed.mock.calls.at(-1)[0].week).toBe(3);
 });
 it('mounts the section navigation and an honest loading board',()=>{
  render(<MemoryRouter initialEntries={['/basketball']}><Hub/></MemoryRouter>);
  expect(screen.getByRole('navigation',{name:'Sections'})).toBeTruthy();
  expect(document.querySelector('.sh-source').textContent).toContain('LOADING');
  expect(document.querySelectorAll('.sh-match')).toHaveLength(0);
 });
 it('sends production requests to the same-origin API, not a dev-only proxy',()=>{
  expect(proxyUrl('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?week=3')).toContain('/api/espn?week=3&path=');
  expect(proxyUrl('/espn-web/apis/common/v3/sports/basketball/nba/leaders')).toContain('path=site%2Fv3%2Fsports%2Fbasketball%2Fnba%2Fleaders');
 });
});
