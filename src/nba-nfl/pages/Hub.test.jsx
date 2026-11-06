import React from 'react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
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
 it.each([
  [BasketballPage, basketballGames, 'Competition snapshot'],
  [NFLPage, nflGames, 'League format'],
 ])('keeps player cards in the snapshot-side sidebar', (Page, games, snapshotTitle)=>{
  render(<MemoryRouter><Page games={games} leaders={basketballLeaders}/></MemoryRouter>);
  const players = screen.getByText('Player Details');
  const snapshot = screen.getByText(snapshotTitle);
  const sidebar = players.closest('aside.sh-right');
  expect(sidebar).toBeTruthy();
  expect(sidebar.contains(snapshot)).toBe(true);
  expect(players.closest('.sh-center')).toBeNull();
  expect(players.compareDocumentPosition(snapshot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 });
 it('toggles the mobile filter disclosure without clearing the chosen league',()=>{
  render(<MemoryRouter><BasketballPage games={basketballGames}/></MemoryRouter>);
  const toggle = screen.getByRole('button',{name:/Leagues & filters/});
  const content = document.getElementById(toggle.getAttribute('aria-controls'));
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(content.classList.contains('is-open')).toBe(true);
  const league = screen.getByRole('button',{name:'Competition: NBA'});
  fireEvent.click(league);
  fireEvent.click(toggle);
  expect(content.classList.contains('is-open')).toBe(false);
  fireEvent.click(toggle);
  expect(league.getAttribute('aria-pressed')).toBe('true');
 });
 it('opens the sidebar when the phone Filters tab is used',()=>{
  render(<MemoryRouter><NFLPage games={nflGames}/></MemoryRouter>);
  const toggle = screen.getByRole('button',{name:/Leagues & filters/});
  fireEvent.click(screen.getByRole('button',{name:'Filters'}));
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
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
 it.each([['/basketball-center','basketball'],['/nfl-center','football']])('uses the hub and active Live navigation at %s',(path,sport)=>{
  render(<MemoryRouter initialEntries={[path]}><Hub sport={sport}/></MemoryRouter>);
  expect(document.querySelector('.sh-hub')).toBeTruthy();
  expect(screen.getByRole('link',{name:'Live'}).className).toContain('is-active');
  expect(screen.getByRole('link',{name:'News'}).getAttribute('href')).toBe(sport==='football'?'/nfl/news':'/basketball/news');
 });
 it('advances the default basketball date across local midnight',()=>{
  vi.useFakeTimers();
  try {
   vi.setSystemTime(new Date(2026,10,5,23,59,59));
   render(<MemoryRouter><BasketballPage/></MemoryRouter>);
   expect(useEspnFeed.mock.calls.at(-1)[0].date).toBe('20261105');
   act(()=>vi.advanceTimersByTime(2000));
   expect(useEspnFeed.mock.calls.at(-1)[0].date).toBe('20261106');
   cleanup();
  } finally { vi.useRealTimers(); }
 });
 it('shows feed warnings without discarding available scores',()=>{
  useEspnFeed.mockReturnValueOnce({games:basketballGames,standings:[],leaders:[],stats:[],meta:{},status:'stale',source:'espn',warning:'Unavailable: wnba',refresh:vi.fn()});
  render(<MemoryRouter><BasketballPage/></MemoryRouter>);
  expect(screen.getByRole('status').textContent).toContain('Unavailable: wnba');
  expect(document.querySelectorAll('.sh-match').length).toBeGreaterThan(0);
 });
 it('sends production requests to the same-origin API, not a dev-only proxy',()=>{
  expect(proxyUrl('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?week=3')).toContain('/api/espn?week=3&path=');
  expect(proxyUrl('/espn-web/apis/common/v3/sports/basketball/nba/leaders')).toContain('path=site%2Fv3%2Fsports%2Fbasketball%2Fnba%2Fleaders');
 });
});
