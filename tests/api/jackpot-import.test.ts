// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {captureJackpotsOnce,createJackpotStore} from '../../scripts/lib/jackpot-import.mjs';
import {validateJackpotSnapshot} from '../../shared/jackpotSnapshot.mjs';
const env={JACKPOT_IMPORT_ENABLED:'true',JACKPOT_LISTING_CONFIRMED:'true',JACKPOT_STORAGE_APPROVED:'true',RAPIDAPI_JACKPOTS_KEY:'test-only-provider-key-not-real'};
const id='11111111-1111-4111-8111-111111111111';
const store=()=>({reserve:vi.fn(async()=>id as string|null),finish:vi.fn(async()=>{})});
afterEach(()=>vi.restoreAllMocks());
it('does nothing when disabled or not reserved; reservation failure is never a provider call',async()=>{
 const db=store(),fetcher=vi.fn();
 expect(await captureJackpotsOnce({env:{},store:db,fetcher})).toEqual({status:'disabled'});expect(db.reserve).not.toHaveBeenCalled();
 db.reserve.mockResolvedValue(null);expect((await captureJackpotsOnce({env,store:db,fetcher})).status).toBe('not-reserved');expect(fetcher).not.toHaveBeenCalled();
 db.reserve.mockRejectedValue(Error('storage offline'));await expect(captureJackpotsOnce({env,store:db,fetcher})).rejects.toThrow();expect(fetcher).not.toHaveBeenCalled();
});
it('reserves before exactly one fixed-host GET and quarantines without publishing',async()=>{
 const db=store();const fetcher=vi.fn(async(url:URL,options:RequestInit)=>{
  expect(db.reserve).toHaveBeenCalledOnce();expect(url.hostname).toBe('soccer-jackpots-api1.p.rapidapi.com');expect(url.pathname).toBe('/jackpots');expect(url.searchParams.has('id')).toBe(false);expect(options.method).toBe('GET');expect(options.redirect).toBe('error');return new Response(JSON.stringify([{sample:'provider schema intentionally unverified'}]));
 });
 expect((await captureJackpotsOnce({env,store:db,fetcher})).status).toBe('captured');expect(fetcher).toHaveBeenCalledOnce();expect(db.finish).toHaveBeenCalledWith(id,'captured',expect.any(Array));
});
it.each([429,500,302])('never retries HTTP %i or persists its error body',async status=>{
 const db=store(),fetcher=vi.fn(async()=>new Response('private error text',{status}));
 expect((await captureJackpotsOnce({env,store:db,fetcher})).status).toBe('http-error');expect(fetcher).toHaveBeenCalledOnce();expect(db.finish).toHaveBeenCalledWith(id,'http-error',null);
});
it('does not retry a counted timeout or failed persistence, and removes echoed credentials',async()=>{
 const db=store(),fetcher=vi.fn(async()=>{throw Object.assign(Error('private detail'),{name:'TimeoutError'});});
 expect((await captureJackpotsOnce({env,store:db,fetcher})).status).toBe('timeout');expect(fetcher).toHaveBeenCalledOnce();
 const echoed=vi.fn(async()=>new Response(JSON.stringify({echo:env.RAPIDAPI_JACKPOTS_KEY})));
 await captureJackpotsOnce({env,store:db,fetcher:echoed});expect(JSON.stringify(db.finish.mock.calls)).not.toContain(env.RAPIDAPI_JACKPOTS_KEY);
 db.finish.mockRejectedValue(Error('save interrupted'));const once=vi.fn(async()=>new Response('[]'));
 await expect(captureJackpotsOnce({env,store:db,fetcher:once})).rejects.toThrow();expect(once).toHaveBeenCalledOnce();
});
it.each(['<html>error</html>','{"success":false}','{"error":"rejected"}','null'])('rejects invalid captures without publishing: %s',async body=>{
 const db=store();expect((await captureJackpotsOnce({env,store:db,fetcher:vi.fn(async()=>new Response(body))})).status).toBe('invalid-response');
 expect(db.finish).toHaveBeenCalledWith(id,'invalid-response',null);
});
it('uses service-only fixed RPCs and consumes empty mutation acknowledgements',async()=>{
 const fetcher=vi.fn(async(_url:URL,_init?:RequestInit)=>new Response(''));
 const db=createJackpotStore({SUPABASE_URL:'https://test-project.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-only-service-secret'},fetcher);
 await db.finish(id,'timeout');expect(fetcher.mock.calls[0][0].pathname).toBe('/rest/v1/rpc/finish_jackpot_import');
 expect(()=>createJackpotStore({SUPABASE_URL:'https://evil.test',SUPABASE_SERVICE_ROLE_KEY:'x'})).toThrow();
});
it('keeps publication order and strips unrecognized fields without inventing odds',()=>{
 const snapshot={version:1,source:'soccer-jackpots-api1',operator:'betika',providerCategoryId:'test-category',providerJackpotId:'test-id',title:'Test only',capturedAt:'2026-11-07T12:00:00Z',closesAt:'2026-11-08T12:00:00Z',private:'never public',legs:[{number:1,fixtureId:'b',homeTeam:'Home',awayTeam:'Away',kickoffAt:'2026-11-08T13:00:00Z',market:'1X2',options:[{label:'1',openingOdds:null},{label:'X',openingOdds:3}]}]};
 const parsed=validateJackpotSnapshot(snapshot,Date.parse('2026-11-07T12:00:00Z'));expect(parsed).not.toHaveProperty('private');expect(parsed.legs[0].fixtureId).toBe('b');expect(parsed.legs[0].options[0].openingOdds).toBeNull();
 for(const bad of [{...snapshot,operator:'invented'},{...snapshot,legs:[]},{...snapshot,legs:[snapshot.legs[0],snapshot.legs[0]]},{...snapshot,capturedAt:'2099-01-01T00:00:00Z'}])expect(()=>validateJackpotSnapshot(bad)).toThrow();
});
