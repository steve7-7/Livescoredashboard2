// @vitest-environment node
import {expect,it,vi} from 'vitest';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {run as runManualImport} from '../../scripts/import-jackpot-snapshot.mjs';
import {reviewSavedResponse} from '../../scripts/review-jackpot-response.mjs';
import {buildJackpotRequest} from '../../scripts/lib/jackpot-endpoints.mjs';
import {captureJackpotsOnce} from '../../scripts/lib/jackpot-import.mjs';
import {parseJackpotCategories,parseJackpotListing,parseFixturePredictions,prepareReviewedJackpot} from '../../scripts/lib/jackpot-responses.mjs';
const category={id:1,name:'SportPesa Mega Jackpot',provider:'SportPesa',country:'Kenya',slug:'sportpesa-mega-jackpot',games_count:17};
const fixture={order:1,fixture_id:'1199501',home_team:'Everton',away_team:'Aston Villa',match_date:'2024-05-18T15:00:00Z',odds:{1:2.45,X:3.2,2:2.9}};
const edition={jackpot_id:1320,name:category.name,provider:category.provider,status:'Active',fixtures_count:1,fixtures:[fixture]};
const prediction={bet_id:'1151393',fixture_name:'Everton vs Aston Villa',prediction:'X',probability:'38%',analysis:'Example only',home_win_chance:'31%',draw_chance:'38%',away_win_chance:'31%',recommended_bet:'Draw or Double Chance X2',created_at:'2024-05-17T10:00:00Z'};
it('constructs only allowlisted fixed-host endpoint requests with correct parameter names',()=>{
 const bets=buildJackpotRequest({endpoint:'bets',fixtureId:'1151393'});expect(bets.pathname).toBe('/bets');expect(bets.searchParams.get('bet_id')).toBe('1151393');expect(bets.searchParams.has('fixture_id')).toBe(false);
 expect(buildJackpotRequest({endpoint:'odds-feeds',fixtureId:1199596}).searchParams.get('odd_id')).toBe('1199596');
 const categories=buildJackpotRequest({endpoint:'categories'});expect(categories.searchParams.get('_sort')).toBe('created_at:desc');expect(categories.searchParams.get('_limit')).toBe('-1');
 const history=buildJackpotRequest({endpoint:'fixtures',team:'Olympiakos Piraeus & other'});expect(history.searchParams.get('fixture_description_contains')).toBe('Olympiakos Piraeus & other');expect(history.searchParams.get('fixture_type')).toBe('Previous_Fixture');
 expect(buildJackpotRequest().searchParams.has('categories')).toBe(false);
});
it.each([{endpoint:'https://evil.test'},{endpoint:'bets',fixtureId:'1&extra=2'},{endpoint:'odds-feeds',fixtureId:1.5},{endpoint:'categories',url:'https://evil.test'},{endpoint:'fixtures',team:''},{endpoint:'jackpots',startDate:'2024-02-30'},{endpoint:'toString'}])('rejects unsafe plans before reservation: %j',async request=>{
 const reserve=vi.fn(),fetcher=vi.fn();await expect(captureJackpotsOnce({env:{JACKPOT_IMPORT_ENABLED:'true',JACKPOT_LISTING_CONFIRMED:'true',JACKPOT_STORAGE_APPROVED:'true',RAPIDAPI_JACKPOTS_KEY:'test-only-key-long-enough'},request,store:{reserve},fetcher})).rejects.toThrow();expect(reserve).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
});
it.each(['jackpots','categories','bets','odds-feeds','fixtures'])('captures one %s request with the same guard and never fans out',async endpoint=>{
 const id='11111111-1111-4111-8111-111111111111',reserve=vi.fn(async()=>id),finish=vi.fn(async(_id:string,_outcome:string,_payload:any)=>{}),fetcher=vi.fn(async()=>new Response('[]'));
 const request=endpoint==='bets'||endpoint==='odds-feeds'?{endpoint,fixtureId:'1151393'}:endpoint==='fixtures'?{endpoint,team:'Example team'}:{endpoint};
 const env={JACKPOT_IMPORT_ENABLED:'true',JACKPOT_LISTING_CONFIRMED:'true',JACKPOT_STORAGE_APPROVED:'true',RAPIDAPI_JACKPOTS_KEY:'test-only-key-long-enough'};
 expect((await captureJackpotsOnce({env,store:{reserve,finish},request,fetcher})).status).toBe('captured');expect(fetcher).toHaveBeenCalledOnce();expect(reserve).toHaveBeenCalledOnce();
 const payload=finish.mock.calls[0][2];expect(endpoint==='jackpots'?payload:payload.data).toEqual([]);if(endpoint!=='jackpots')expect(payload.endpoint).toBe(endpoint);
 reserve.mockResolvedValue(null);expect((await captureJackpotsOnce({env,store:{reserve,finish},request,fetcher})).status).toBe('not-reserved');expect(fetcher).toHaveBeenCalledOnce();
});
it('treats category IDs as supplied candidates without hardcoding samples or publishing',()=>{
 const parsed=parseJackpotCategories([{...category,id:987,secret:'not forwarded'},{...category,id:988,provider:'Betika',name:'Betika Midweek Jackpot',games_count:15},{...category,id:989,provider:'Other'}]);
 expect(parsed.map(c=>[c.id,c.candidateOperator])).toEqual([['987','sportpesa'],['988','betika'],['989',null]]);expect(parsed[0]).not.toHaveProperty('secret');expect(()=>parseJackpotCategories([category,category])).toThrow();
});
it('preserves source count/order and exposes missing IDs/odds without invention',()=>{
 const [parsed]=parseJackpotListing({...edition,fixtures_count:2,fixtures:[fixture,{...fixture,order:2,fixture_id:undefined,odds:undefined}]});
 expect(parsed.fixtures.map(f=>f.number)).toEqual([1,2]);expect(parsed.fixtures[1].fixtureId).toBeNull();expect(parsed.fixtures[1].options.every(o=>o.price===null)).toBe(true);
 expect(()=>parseJackpotListing({...edition,fixtures_count:17})).toThrow();expect(()=>parseJackpotListing({...edition,fixtures_count:2,fixtures:[fixture,fixture]})).toThrow();expect(()=>parseJackpotListing({...edition,fixtures:[{...fixture,match_date:'2024-02-30T00:00:00Z'}]})).toThrow();
});
it('validates prediction probabilities and refuses same-team-name joins across different IDs',()=>{
 const [parsed]=parseFixturePredictions([prediction],'1151393');expect(parsed.probability).toBe(38);expect(parsed.fixtureId).toBe('1151393');
 expect(()=>parseFixturePredictions([prediction],'1199501')).toThrow();expect(()=>parseFixturePredictions([{...prediction,home_win_chance:'80%'}],'1151393')).toThrow();expect(()=>parseFixturePredictions([{...prediction,probability:'90%'}],'1151393')).toThrow();
});
it('requires explicit reviewed metadata, rejects missing fixture IDs and strips unsupported claims',()=>{
 const [parsed]=parseJackpotListing(edition);const review={reviewed:true,openingOddsConfirmed:true,market:'1X2',category,capturedAt:'2026-11-07T12:00:00Z',closesAt:'2024-05-18T14:00:00Z'};
 const published=prepareReviewedJackpot(parsed,review,Date.parse(review.capturedAt));expect(published.providerCategoryId).toBe('1');expect(published.legs[0].options[0].openingOdds).toBe(2.45);expect(published).not.toHaveProperty('status');expect(published).not.toHaveProperty('jackpot_amount');
 for(const bad of [{...review,reviewed:false},{...review,openingOddsConfirmed:false},{...review,market:'Both Teams To Score'},{...review,closesAt:undefined},{...review,category:{...category,provider:'Betika'}}])expect(()=>prepareReviewedJackpot(parsed,bad)).toThrow();
 expect(()=>prepareReviewedJackpot({...parsed,fixtures:[{...parsed.fixtures[0],fixtureId:null}]},review)).toThrow();
});

it('reviews saved categories offline without treating examples as database approval',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'jackpot-review-'));try{
  const file=join(dir,'response.json');await writeFile(file,JSON.stringify({captureContract:'soccer-jackpots-endpoint-v1',endpoint:'categories',query:{},data:[category]}));
  expect((await reviewSavedResponse(['categories',file]))[0].candidateOperator).toBe('sportpesa');
  await expect(reviewSavedResponse(['jackpots',file])).rejects.toThrow('Capture endpoint mismatch');
 }finally{await rm(dir,{recursive:true,force:true});}
});
it('reviews saved predictions only for an exact requested fixture ID',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'jackpot-review-'));try{
  const file=join(dir,'response.json');await writeFile(file,JSON.stringify({captureContract:'soccer-jackpots-endpoint-v1',endpoint:'bets',query:{bet_id:'1151393'},data:[prediction]}));
  expect((await reviewSavedResponse(['bets',file,'1151393']))[0].prediction).toBe('X');
  await expect(reviewSavedResponse(['bets',file,'1199501'])).rejects.toThrow('Capture fixture mismatch');
  await writeFile(file,JSON.stringify({unknownWrapper:[prediction]}));await expect(reviewSavedResponse(['bets',file,'1151393'])).rejects.toThrow();
 }finally{await rm(dir,{recursive:true,force:true});}
});
it('keeps capture disabled for every additional endpoint unless all approvals are present',async()=>{
 const reserve=vi.fn(),fetcher=vi.fn();for(const endpoint of ['categories','bets','odds-feeds','fixtures'])expect((await captureJackpotsOnce({env:{},request:{endpoint},store:{reserve},fetcher})).status).toBe('disabled');
 expect(reserve).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
});

it('enables manual CLI invocation while retaining explicit kill switch and review requirements',async()=>{
 const fetcher=vi.fn(async()=>new Response('null'));vi.stubGlobal('fetch',fetcher);const log=vi.spyOn(console,'log').mockImplementation(()=>{});
 try{
  await runManualImport({},['categories']);expect(fetcher).not.toHaveBeenCalled();
  const config={JACKPOT_LISTING_CONFIRMED:'true',JACKPOT_STORAGE_APPROVED:'true',SUPABASE_URL:'https://test-project.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-only-secret',RAPIDAPI_JACKPOTS_KEY:'test-only-provider-secret'};
  await runManualImport({...config,JACKPOT_IMPORT_ENABLED:'false'},['categories']);expect(fetcher).not.toHaveBeenCalled();
  await runManualImport(config,['categories']);expect(fetcher).toHaveBeenCalledOnce();
  const [url]=fetcher.mock.calls[0] as unknown as [URL];expect(url.pathname).toBe('/rest/v1/rpc/reserve_jackpot_import');
  expect(log).toHaveBeenLastCalledWith(expect.stringContaining('not-reserved'));
 }finally{log.mockRestore();vi.unstubAllGlobals();}
});
