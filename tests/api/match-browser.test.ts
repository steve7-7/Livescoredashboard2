// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {allowedBrowserRequest,assertHydratedMatch} from '../../scripts/check-match-browser.mjs';
afterEach(()=>vi.useRealTimers());
it('permits only anonymous public read requests and provider crest images',()=>{
 expect(allowedBrowserRequest('https://scorehub.hyper.co.ke/api/espn?event=401909938','GET')).toBe(true);
 expect(allowedBrowserRequest('https://scorehub.hyper.co.ke/assets/app.js','GET')).toBe(true);
 expect(allowedBrowserRequest('https://a.espncdn.com/i/teamlogos/nba/500/ind.png','GET')).toBe(true);
 for(const [url,method] of [
  ['https://scorehub.hyper.co.ke/api/espn','POST'],
  ['https://scorehub.hyper.co.ke/api/paystack','GET'],
  ['https://scorehub.hyper.co.ke/api/admin','GET'],
  ['https://cache.supabase.co/rest/v1/users','GET'],
  ['https://a.espncdn.com/track','GET'],
  ['https://evil.test/assets/app.js','GET'],
  ['https://user:password@scorehub.hyper.co.ke/','GET'],
  ['http://scorehub.hyper.co.ke/','GET'],
  ['not-a-url','GET'],
 ])expect(allowedBrowserRequest(url,method)).toBe(false);
});
it('compares hydrated identity, scores, freshness and metadata to the real response, not the server shell',()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-07T12:00:00Z'));
 const fixture={scope:'basketball',league:'nba',id:'401909938',slug:'indiana-pacers-vs-denver-nuggets'};
 const body={header:{id:fixture.id,league:{slug:'nba'},competitions:[{status:{type:{state:'pre'}},competitors:[{homeAway:'home',team:{displayName:'Indiana Pacers'},score:'0'},{homeAway:'away',team:{displayName:'Denver Nuggets'},score:'0'}]}]},_scorehubCache:{state:'fresh',source:'supabase',fetchedAt:'2026-11-07T12:00:00Z',freshUntil:'2026-11-07T12:05:00Z'}};
 const observed={names:['Indiana Pacers','Denver Nuggets'],scores:['0','0'],badge:'PRE-MATCH DATA',canonical:`https://scorehub.hyper.co.ke/basketball/match/nba/${fixture.id}/${fixture.slug}`,fetchedAt:body._scorehubCache.fetchedAt,title:'Indiana Pacers vs Denver Nuggets | NBA',schema:'{"@type":"SportsEvent"}',loading:false};
 expect(assertHydratedMatch(observed,body,fixture).source).toBe('supabase');
 for(const change of [{names:[]},{scores:['1','0']},{badge:'DEMONSTRATION DATA'},{canonical:'https://scorehub.hyper.co.ke/'},{fetchedAt:'2026-11-07T11:00:00Z'},{title:'NBA Match Details'},{schema:'{}'},{loading:true}])expect(()=>assertHydratedMatch({...observed,...change},body,fixture)).toThrow();
 expect(()=>assertHydratedMatch(observed,{...body,header:{...body.header,id:'401000000'}},fixture)).toThrow();
 expect(()=>assertHydratedMatch(observed,{...body,_scorehubCache:{...body._scorehubCache,state:'stale'}},fixture)).toThrow();
});
