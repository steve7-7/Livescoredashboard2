// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {loadPublishedJackpots} from './jackpotSnapshots';
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
const snapshot=()=>({version:1,source:'soccer-jackpots-api1',operator:'sportpesa',providerCategoryId:'test-category',providerJackpotId:'test-id',title:'Test snapshot',capturedAt:new Date(Date.now()-1000).toISOString(),closesAt:new Date(Date.now()+86400000).toISOString(),legs:[{number:1,fixtureId:'test-fixture',homeTeam:'Home',awayTeam:'Away',kickoffAt:new Date(Date.now()+86400000).toISOString(),market:'1X2',options:[{label:'1',openingOdds:2},{label:'X',openingOdds:null}]}]});
it('honors the explicit kill switch without any network request',async()=>{
 vi.stubEnv('VITE_ENABLE_JACKPOT_SNAPSHOTS','false');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);expect(await loadPublishedJackpots('sportpesa')).toEqual([]);expect(fetcher).not.toHaveBeenCalled();
});
it('reads only saved public columns from Supabase, never the provider, quota or raw tables',async()=>{
 vi.stubEnv('VITE_ENABLE_JACKPOT_SNAPSHOTS','true');const data=snapshot();const fetcher=vi.fn(async()=>new Response(JSON.stringify([{operator:'sportpesa',provider_jackpot_id:'test-id',snapshot:{...data,privateField:'not public'}}])));vi.stubGlobal('fetch',fetcher);
 expect((await loadPublishedJackpots('sportpesa'))[0]).not.toHaveProperty('privateField');
 const [url,init]=fetcher.mock.calls[0] as unknown as [URL,RequestInit];expect(url.hostname).toMatch(/\.supabase\.co$/);expect(url.pathname).toBe('/rest/v1/jackpot_published_snapshots');expect(url.searchParams.get('operator')).toBe('eq.sportpesa');expect(init.method).toBe('GET');expect(init.redirect).toBe('error');expect(JSON.stringify(init.headers)).not.toContain('x-rapidapi');
});
it('fails closed on unavailable or mixed-operator data without any fallback call',async()=>{
 vi.stubEnv('VITE_ENABLE_JACKPOT_SNAPSHOTS','true');const fetcher=vi.fn(async()=>new Response(JSON.stringify([{operator:'betika',provider_jackpot_id:'test-id',snapshot:snapshot()}])));vi.stubGlobal('fetch',fetcher);
 await expect(loadPublishedJackpots('sportpesa')).rejects.toThrow('identity');expect(fetcher).toHaveBeenCalledOnce();
 fetcher.mockResolvedValue(new Response('private body',{status:503}));await expect(loadPublishedJackpots('betika')).rejects.toThrow('Saved jackpots unavailable');expect(fetcher).toHaveBeenCalledTimes(2);
});

it('enables saved-only reads when no UI override is configured',async()=>{
 vi.stubEnv('VITE_ENABLE_JACKPOT_SNAPSHOTS',undefined);const fetcher=vi.fn(async()=>new Response('[]'));vi.stubGlobal('fetch',fetcher);
 expect(await loadPublishedJackpots('sportpesa')).toEqual([]);expect(fetcher).toHaveBeenCalledOnce();
});
