import React from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,render,screen,waitFor} from '@testing-library/react';
import {MemoryRouter,Routes,Route} from 'react-router';
import MatchPage from './MatchPage';
import {loadMatchSummary} from '../services/espn';
vi.mock('../services/espn',async()=>({...await vi.importActual('../services/espn'),isEspnDisabled:()=>false,loadMatchSummary:vi.fn()}));
beforeEach(()=>{document.head.innerHTML='<title>Previous page</title>';loadMatchSummary.mockReset();});
afterEach(cleanup);
describe('indexable basketball and NFL match routes',()=>{
 it.each([['basketball','basketball','nba','Basketball Center'],['football','nfl','nfl','NFL Center']])('publishes match-only SEO for %s and keeps centre navigation intact',async(sport,scope,league,center)=>{
  loadMatchSummary.mockResolvedValue({eventId:'401999',teams:[{name:'Actual Home',code:'AH',homeAway:'home',score:'1'},{name:'Actual Away',code:'AA',homeAway:'away',score:'0'}],plays:[],state:'pre',statusText:'Scheduled'});
  const {unmount}=render(<MemoryRouter initialEntries={[`/${scope}/match/${league}/401999?from=center`]}><Routes><Route path={`/${scope}/match/:league/:eventId`} element={<MatchPage sport={sport}/>}/></Routes></MemoryRouter>);
  await screen.findByText('Actual Home');
  await waitFor(() => expect(document.title).toContain('Actual Home vs Actual Away'));
  expect(document.querySelector('meta[name="robots"]').content).toBe('index, follow');
  expect(document.querySelector('link[rel="canonical"]').href).toBe(`https://scorehub.hyper.co.ke/${scope}/match/${league}/401999`);
  expect(screen.getByRole('link',{name:`Back to ${center}`}).getAttribute('href')).toBe(scope==='nfl'?'/nfl-center':'/basketball-center');
  const json=JSON.parse(document.getElementById('scorehub-seo-jsonld').textContent);
  expect(json['@graph'][1].itemListElement[1].name).toBe(center);
  unmount();expect(document.title).toBe('Previous page');
 });
 it('does not index a failed fixture or claim demonstration team names as real match metadata',async()=>{
  loadMatchSummary.mockRejectedValue(Error('offline'));
  render(<MemoryRouter initialEntries={['/basketball/match/nba/401999']}><Routes><Route path="/basketball/match/:league/:eventId" element={<MatchPage/>}/></Routes></MemoryRouter>);
  await screen.findByText('ESPN match details are unavailable');
  expect(document.querySelector('meta[name="robots"]').content).toBe('noindex, follow');
  expect(document.title).not.toContain('Boston Celtics');
 });
});
