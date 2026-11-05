import {afterEach,describe,expect,it,vi} from 'vitest';
import {fetchSportCenterDay} from './sportCenterDay';
vi.mock('./espnMatches',()=>({ESPN_MATCH_LEAGUES:[{slug:'basketball/nba',sport:'basketball',label:'NBA'},{slug:'football/nfl',sport:'football',label:'NFL'}],espnEventToLiveMatches:(event)=>[event]}));
afterEach(()=>vi.unstubAllGlobals());
describe('explicit centre-day scoreboard requests',()=>{
 it('requests the selected YYYYMMDD through the same-origin API',async()=>{
  const fetcher=vi.fn(async(_url: string)=>({ok:true,json:async()=>({events:[{id:1}],leagues:[{name:'NBA'}]})}));
  vi.stubGlobal('fetch',fetcher);
  expect(await fetchSportCenterDay('basketball','2026-1-2')).toHaveLength(1);
  expect(fetcher.mock.calls[0][0]).toBe('/api/matches/scoreboard?league=basketball%2Fnba&dates=20260102');
 });
 it('keeps a successful empty scoreboard empty',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({events:[]})})));
  expect(await fetchSportCenterDay('basketball','2026-1-2')).toEqual([]);
 });
 it('distinguishes an unavailable day from a day with no games',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>({ok:false})));
  await expect(fetchSportCenterDay('basketball','2026-1-2')).rejects.toThrow('Matchday unavailable');
 });
});
