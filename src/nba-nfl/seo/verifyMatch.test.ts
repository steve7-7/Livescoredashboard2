import {afterEach,describe,expect,it,vi} from 'vitest';
import {verifiedEspnMatch} from './verifyMatch';
import {clearEspnCache,loadMatchSummary} from '../services/espn';
const fixture=()=>({header:{id:'401999',league:{slug:'nba'},competitions:[{id:'401999',competitors:[
 {homeAway:'home',team:{id:'1',displayName:'Boston Celtics'},score:'91'},
 {homeAway:'away',team:{id:'2',displayName:'New York Knicks'},score:'90'},
]}]}});
afterEach(()=>{clearEspnCache();vi.unstubAllGlobals();});
describe('authoritative ESPN match verification',()=>{
 it('keeps real scores and team identities while fetching only by ESPN event ID',async()=>{
  const fetcher=vi.fn(async(_url:string)=>new Response(JSON.stringify(fixture())));vi.stubGlobal('fetch',fetcher);
  const summary=await loadMatchSummary('nba','401999',{force:true});
  expect(summary.eventId).toBe('401999');expect(summary.teams.map(team=>team.score)).toEqual(['91','90']);
  expect(fetcher.mock.calls[0][0]).toContain('event=401999');
 });
 it('rejects an unrelated event in the browser loader rather than displaying its scores',async()=>{
  const data=fixture();data.header.id='402000';
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify(data))));
  await expect(loadMatchSummary('nba','401999',{force:true})).rejects.toThrow('could not be verified');
 });
 it.each([null,{}, {header:{id:'401999'}}, {header:{id:'401999',competitions:[{competitors:[]}]}}])('never treats an incomplete payload as verification: %o',data=>{
  expect(verifiedEspnMatch(data,'401999','nba')).toBe(false);
 });
 it('requires a unique home and away identity, matching league and matching competition ID',()=>{
  const data=fixture();expect(verifiedEspnMatch(data,'401999','nba')).toBe(true);
  expect(verifiedEspnMatch(data,'401999','wnba')).toBe(false);
  data.header.competitions[0].id='402000';expect(verifiedEspnMatch(data,'401999','nba')).toBe(false);
  data.header.competitions[0].id='401999';data.header.competitions[0].competitors[1].homeAway='home';
  expect(verifiedEspnMatch(data,'401999','nba')).toBe(false);
 });
});
