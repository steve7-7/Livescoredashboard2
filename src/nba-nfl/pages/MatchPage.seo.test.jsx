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
  const {unmount}=render(<MemoryRouter initialEntries={[`/${scope}/match/${league}/401999/actual-home-vs-actual-away?from=center`]}><Routes><Route path={`/${scope}/match/:league/:eventId/:matchSlug?`} element={<MatchPage sport={sport}/>}/></Routes></MemoryRouter>);
  await screen.findByText('Actual Home');
  await waitFor(() => expect(document.title).toContain('Actual Home vs Actual Away'));
  expect(loadMatchSummary).toHaveBeenCalledWith(league,'401999',{force:false});
  expect(document.querySelector('meta[name="robots"]').content).toBe('index, follow');
  expect(document.querySelector('link[rel="canonical"]').href).toBe(`https://scorehub.hyper.co.ke/${scope}/match/${league}/401999/actual-home-vs-actual-away`);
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

describe('visible match facts and shared event metadata',()=>{
 it('uses the same factual final description in the page, sharing tags and SportsEvent',async()=>{
  loadMatchSummary.mockResolvedValue({eventId:'401999',teams:[{name:'Actual Home',code:'AH',homeAway:'home',score:'91'},{name:'Actual Away',code:'AA',homeAway:'away',score:'90'}],plays:[],state:'post',statusText:'Final',seoFacts:{startDate:'2026-11-08T16:30:00Z',state:'post',homeScore:'91',awayScore:'90',venue:{name:'Actual Arena'}}});
  render(<MemoryRouter initialEntries={['/basketball/match/nba/401999/actual-home-vs-actual-away']}><Routes><Route path="/basketball/match/:league/:eventId/:matchSlug" element={<MatchPage/>}/></Routes></MemoryRouter>);
  await screen.findByText(/Actual Home vs Actual Away: NBA.*Final 91–90/);
  const description=document.querySelector('meta[name="description"]').content;
  expect(screen.getByText(description)).toBeTruthy();expect(document.querySelector('meta[property="og:description"]').content).toBe(description);
  expect(document.querySelector('meta[property="og:image"]').content).toContain('/basketball/match-image/nba/401999');
  const graph=JSON.parse(document.getElementById('scorehub-seo-jsonld').textContent)['@graph'];
  expect(graph.find(node=>node['@type']==='SportsEvent').description).toBe(description);
 });
});

describe('stale ESPN snapshots are not live match coverage',()=>{
 it('labels cached scores, keeps the named canonical and allows a fresh retry to restore verified metadata',async()=>{
  const summary={eventId:'401999',teams:[{name:'Actual Home',code:'AH',homeAway:'home',score:'40'},{name:'Actual Away',code:'AA',homeAway:'away',score:'39'}],plays:[],state:'in',statusText:'Live',seoFacts:{startDate:'2026-11-07T12:00:00Z',state:'in'}};
  loadMatchSummary.mockResolvedValueOnce({...summary,cacheInfo:{state:'stale',fetchedAt:'2026-11-07T12:01:00Z'}}).mockResolvedValueOnce({...summary,cacheInfo:{state:'fresh',fetchedAt:'2026-11-07T12:02:00Z'}});
  render(<MemoryRouter initialEntries={['/basketball/match/nba/401999/actual-home-vs-actual-away']}><Routes><Route path="/basketball/match/:league/:eventId/:matchSlug" element={<MatchPage/>}/></Routes></MemoryRouter>);
  await screen.findByText('CACHED MATCH DATA');expect(screen.queryByText('LIVE MATCH DATA')).toBeNull();
  expect(screen.getByText(/not live updates/)).toBeTruthy();expect(document.querySelector('meta[name="robots"]').content).toBe('noindex, follow');
  expect(document.querySelector('link[rel="canonical"]').href).toContain('/401999/actual-home-vs-actual-away');
  expect(document.getElementById('scorehub-seo-jsonld').textContent).not.toContain('SportsEvent');
  screen.getByRole('button',{name:'Refresh match data'}).click();
  await screen.findByText('LIVE MATCH DATA');expect(document.querySelector('meta[name="robots"]').content).toBe('index, follow');
 });
});
