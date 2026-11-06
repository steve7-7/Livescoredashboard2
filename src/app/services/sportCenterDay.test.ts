import {afterEach,describe,expect,it,vi} from 'vitest';
import {fetchSportCenterDay,SportCenterDayPartialError} from './sportCenterDay';
vi.mock('./espnMatches',()=>({ESPN_MATCH_LEAGUES:[{slug:'basketball/nba',sport:'basketball',label:'NBA'},{slug:'basketball/wnba',sport:'basketball',label:'WNBA'},{slug:'football/nfl',sport:'football',label:'NFL'}],espnEventToLiveMatches:(event)=>[event]}));
afterEach(()=>vi.unstubAllGlobals());
describe('explicit centre-day scoreboard requests',()=>{
 it('requests the selected YYYYMMDD through the same-origin API',async()=>{
  const fetcher=vi.fn(async(_url: string)=>({ok:true,json:async()=>({events:[{id:1}],leagues:[{name:'NBA'}]})}));
  vi.stubGlobal('fetch',fetcher);
  expect(await fetchSportCenterDay('basketball','2026-1-2')).toHaveLength(1);
  expect(fetcher.mock.calls[0][0]).toBe('/api/matches/scoreboard?league=basketball%2Fnba&dates=20260102');
 });
 it('reports a failed NBA feed even when other feeds answer empty',async()=>{
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>({ok:!url.includes('basketball%2Fnba'),json:async()=>({events:[]})})));
  await expect(fetchSportCenterDay('basketball','2026-11-5')).rejects.toMatchObject({name:'SportCenterDayPartialError',rows:[],failedLeagues:['NBA']});
 });
 it('preserves good rows in a partial failure rather than discarding or silently completing them',async()=>{
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>({ok:!url.includes('basketball%2Fnba'),json:async()=>({events:[{id:88,espnEventId:'88',espnLeagueSlug:'basketball/wnba'}]})})));
  try{await fetchSportCenterDay('basketball','2026-11-5');throw Error('Expected partial failure');}
  catch(error){expect(error).toBeInstanceOf(SportCenterDayPartialError);expect(error.rows).toHaveLength(1);expect(error.failedLeagues).toEqual(['NBA']);}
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
