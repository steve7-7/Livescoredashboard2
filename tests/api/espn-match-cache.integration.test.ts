import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {loadVerifiedSummary} from '../../src/server/espnMatchCache';
import espnProxy from '../../api/espn';
import matchPage from '../../api/sport-match-page';
vi.mock('../../src/server/espnMatchCache',async()=>({...await vi.importActual('../../src/server/espnMatchCache'),loadVerifiedSummary:vi.fn()}));
vi.mock('node:fs',async()=>{
 const actual=await vi.importActual<typeof import('node:fs')>('node:fs');
 // Vite may resolve the named import through the CommonJS default export.
 // Mock both shapes so a clean checkout never depends on a generated dist shell.
 const read=vi.fn(()=>'<html><head></head><body><div id="root"></div></body></html>');
 return {...actual,readFileSync:read,default:{...actual,readFileSync:read}};
});
const payload={header:{id:'401999',competitions:[{id:'401999',date:'2026-11-07T12:00:00Z',status:{type:{state:'in',detail:'Live'}},competitors:[{homeAway:'home',team:{id:'1',displayName:'Boston Celtics'},score:'40'},{homeAway:'away',team:{id:'2',displayName:'New York Knicks'},score:'39'}]}]}};
const result=()=>({status:200 as const,payload,state:'fresh' as const,source:'supabase' as const,fetchedAt:new Date().toISOString(),freshUntil:new Date(Date.now()+30000).toISOString()});
const response=()=>({status:vi.fn().mockReturnThis(),setHeader:vi.fn().mockReturnThis(),json:vi.fn().mockReturnThis(),send:vi.fn().mockReturnThis(),end:vi.fn().mockReturnThis()});
beforeEach(()=>vi.clearAllMocks());
afterEach(()=>vi.unstubAllGlobals());
describe('one verified cache path for browser, HTML and image clients',()=>{
 it('preserves the raw summary contract and adds explicit freshness for browser requests',async()=>{
  vi.mocked(loadVerifiedSummary).mockResolvedValue({...result(),cache:{read:'hit'}});const res=response();
  await espnProxy({method:'GET',query:{path:'site/v2/sports/basketball/nba/summary',event:'401999'}},res);
  expect(loadVerifiedSummary).toHaveBeenCalledWith({scope:'basketball',league:'nba',eventId:'401999'});
  expect(res.json.mock.calls[0][0].header.id).toBe('401999');expect(res.json.mock.calls[0][0]._scorehubCache.state).toBe('fresh');
  expect(res.setHeader).toHaveBeenCalledWith('X-ScoreHub-Data-State','fresh');
  expect(res.setHeader).toHaveBeenCalledWith('X-ScoreHub-Cache-Read','hit');
  expect(res.json.mock.calls[0][0]._scorehubCache).not.toHaveProperty('cache');
 });
 it('preserves the allowlisted ESPN web-host summary path as an alternative',async()=>{
  vi.mocked(loadVerifiedSummary).mockResolvedValue(result());const res=response();
  await espnProxy({method:'GET',query:{path:'site/v2/sports/basketball/nba/summary',event:'401999',host:'web'}},res);
  expect(loadVerifiedSummary).toHaveBeenCalledWith({scope:'basketball',league:'nba',eventId:'401999'},'web');
  expect(res.status).toHaveBeenCalledWith(200);
 });
 it('labels stale browser data and never caches it as fresh CDN content',async()=>{
  vi.mocked(loadVerifiedSummary).mockResolvedValue({...result(),state:'stale'});const res=response();
  await espnProxy({method:'GET',query:{path:'site/v2/sports/basketball/nba/summary',event:'401999'}},res);
  expect(res.status).toHaveBeenCalledWith(200);expect(res.setHeader).toHaveBeenCalledWith('Cache-Control','no-store');
  expect(res.json.mock.calls[0][0]._scorehubCache.state).toBe('stale');
 });
 it('renders labelled stale scores without indexing them or claiming a live SportsEvent',async()=>{
  vi.mocked(loadVerifiedSummary).mockResolvedValue({...result(),state:'stale'});const res=response();
  await matchPage({method:'GET',query:{scope:'basketball',league:'nba',eventId:'401999'}},res);
  expect(res.status).toHaveBeenCalledWith(200);expect(res.setHeader).toHaveBeenCalledWith('X-Robots-Tag','noindex, follow');
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control','no-store');const html=res.send.mock.calls[0][0];
  expect(html).toContain('Cached ESPN snapshot from');expect(html).toContain('not live updates');expect(html).toContain('Boston Celtics 40');
  expect(html).not.toContain('"@type":"SportsEvent"');expect(html).not.toContain('>Live</p>');
  expect(html).toContain('/401999/boston-celtics-vs-new-york-knicks');
 });
 it('does not render a current-live preview from stale data',async()=>{
  vi.mocked(loadVerifiedSummary).mockResolvedValue({...result(),state:'stale'});const res=response();
  await matchPage({method:'GET',query:{mode:'image',scope:'basketball',league:'nba',eventId:'401999'}},res);
  expect(res.status).toHaveBeenCalledWith(503);expect(res.setHeader).toHaveBeenCalledWith('Retry-After','60');
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control','no-store');
 });
 it('keeps fresh cached pages indexable only through the same verified result contract',async()=>{
  vi.mocked(loadVerifiedSummary).mockResolvedValue(result());const res=response();
  await matchPage({method:'GET',query:{scope:'basketball',league:'nba',eventId:'401999'}},res);
  expect(res.status).toHaveBeenCalledWith(200);expect(res.setHeader).toHaveBeenCalledWith('X-Robots-Tag','index, follow');
  expect(res.send.mock.calls[0][0]).toContain('"@type":"SportsEvent"');
 });
});
