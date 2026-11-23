// @vitest-environment node
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {clearSportSrcCache,loadBroadcastListing,loadBroadcastDetail,SPORTSRC_FALLBACK_CATEGORIES} from './sportSrcStreams';
const now=Date.UTC(2026,9,19,12);
const row=(sport:string,id='shared')=>({id,category:sport,title:`${sport} broadcast`,date:now-60000,teams:{home:{name:'Home'},away:{name:'Away'}}});
const response=(data:unknown)=>new Response(JSON.stringify({success:true,data}));
beforeEach(()=>clearSportSrcCache());afterEach(()=>vi.unstubAllGlobals());
it.each(SPORTSRC_FALLBACK_CATEGORIES.filter(s=>s.id!=='football').map(s=>s.id))('loads %s exclusively via keyless V1, never the football proxy',async sport=>{
 const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=new URL(String(input));expect(url.origin).toBe('https://api.sportsrc.org');expect(url.pathname).toBe('/');expect(url.searchParams.get('data')).toBe('matches');expect(url.searchParams.get('category')).toBe(sport);expect(init?.headers).not.toHaveProperty('Authorization');
  return response([row(sport),row('football','wrong'),{...row(sport,'no-category'),category:undefined}]);
 });vi.stubGlobal('fetch',fetcher);
 const listing=await loadBroadcastListing(sport,'inprogress',{now});expect(listing.matches.map(m=>m.sport)).toEqual([sport]);expect(listing.degraded).toBe(false);expect(fetcher).toHaveBeenCalledOnce();
});
it('shares one V1 read for simultaneous live/upcoming and all dates, without changing football',async()=>{
 const fetcher=vi.fn(async()=>response([row('basketball'),{...row('basketball','later'),date:now+86400000}]));vi.stubGlobal('fetch',fetcher);
 const [live,upcoming]=await Promise.all([loadBroadcastListing('basketball','inprogress',{now}),loadBroadcastListing('basketball','upcoming',{now,date:'2026-10-20'})]);
 expect(fetcher).toHaveBeenCalledOnce();expect(live.matches.map(m=>m.id)).toEqual(['shared']);expect(upcoming.matches.map(m=>m.id)).toEqual(['later']);
 await loadBroadcastListing('basketball','upcoming',{now:now+1000});expect(fetcher).toHaveBeenCalledOnce();
 await loadBroadcastListing('basketball','upcoming',{now:now+1000,maxAgeMs:0});expect(fetcher).toHaveBeenCalledTimes(2);
});
it('does not cache failures and preserves channels without inventing fixture teams',async()=>{
 const fetcher=vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(response([{id:'golf-channel',category:'golf',title:'Golf Channel',date:0}]));vi.stubGlobal('fetch',fetcher);
 await expect(loadBroadcastListing('golf','inprogress',{now})).rejects.toThrow();
 const result=await loadBroadcastListing('golf','inprogress',{now});expect(result.matches[0].kind).toBe('channel');expect(result.matches[0].homeTeam).toBeUndefined();expect(fetcher).toHaveBeenCalledTimes(2);
});
it('recomputes inferred status on a raw-cache hit rather than keeping a finished fixture live',async()=>{
 const start=now-3*60*60*1000+60000;const fetcher=vi.fn(async()=>response([{...row('basketball'),date:start}]));vi.stubGlobal('fetch',fetcher);
 const first=await loadBroadcastListing('basketball','inprogress',{now});
 const second=await loadBroadcastListing('basketball','inprogress',{now:now+120000});
 expect(first.matches).toHaveLength(1);expect(second.matches).toHaveLength(0);expect(fetcher).toHaveBeenCalledOnce();
});
it('scopes V1 detail caches by category even when IDs collide',async()=>{
 const fetcher=vi.fn(async(input:RequestInfo|URL)=>{const category=new URL(String(input)).searchParams.get('category');return response({...row(category!),sources:[{embedUrl:`https://player.example/${category}`,source:'example'}]});});vi.stubGlobal('fetch',fetcher);
 const basketball=await loadBroadcastDetail({source:'v1',sport:'basketball',id:'shared'},{now});const hockey=await loadBroadcastDetail({source:'v1',sport:'hockey',id:'shared'},{now});
 expect(basketball.feeds[0].embedUrl).toContain('/basketball');expect(hockey.feeds[0].embedUrl).toContain('/hockey');expect(fetcher).toHaveBeenCalledTimes(2);
});

it('rejects cross-sport V1 details rather than showing football on another sport',async()=>{
 const fetcher=vi.fn(async()=>response({...row('football'),sources:[{embedUrl:'https://player.example/football'}]}));vi.stubGlobal('fetch',fetcher);
 await expect(loadBroadcastDetail({source:'v1',sport:'tennis',id:'shared'},{now})).rejects.toThrow('different sport');
});
