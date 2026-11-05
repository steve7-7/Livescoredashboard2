import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import handler from '../../api/sport-match-page';
vi.mock('node:fs',async()=>{const actual=await vi.importActual<typeof import('node:fs')>('node:fs');const read=vi.fn();return {...actual,readFileSync:read,default:{...actual,readFileSync:read}};});
const shell='<html><head><title>Home title</title><meta name="description" content="Home copy"><meta name="robots" content="index, follow"><meta name="keywords" content="home keywords"><link rel="canonical" href="https://old.test/"><script type="application/ld+json">{"home":true}</script></head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>';
const payload={header:{id:'401999',competitions:[{competitors:[{homeAway:'home',team:{id:'1',displayName:'Boston Celtics'},score:'91'},{homeAway:'away',team:{id:'2',displayName:'New York Knicks'},score:'90'}],status:{type:{detail:'Final'}},venue:{fullName:'Real arena'}}]}};
const response=()=>({status:vi.fn().mockReturnThis(),setHeader:vi.fn().mockReturnThis(),send:vi.fn().mockReturnThis(),end:vi.fn().mockReturnThis()});
beforeEach(()=>{vi.clearAllMocks();vi.mocked(readFileSync).mockReturnValue(shell);});
afterEach(()=>{vi.unstubAllGlobals();});
describe('match-only HTML and URL serving',()=>{
 it('serves indexable fixture-specific HTML, HTTPS canonical, breadcrumbs and original app bundle before JavaScript',async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify(payload)));vi.stubGlobal('fetch',fetcher);
  const res=response();await handler({method:'GET',query:{scope:'basketball',league:'nba',eventId:'401999',from:'center'}},res);
  expect(res.status).toHaveBeenCalledWith(200);
  const html=res.send.mock.calls[0][0];
  expect(html).toContain('Boston Celtics vs New York Knicks');expect(html).toContain('BreadcrumbList');expect(html).toContain('name="robots" content="index, follow"');
  expect(html).toContain('/basketball/match/nba/401999');expect(html).not.toContain('?from=');
  expect(html).not.toContain('Home title');expect(html).not.toContain('home keywords');
  expect(html.match(/rel="canonical"/g)).toHaveLength(1);expect(html.match(/<title>/g)).toHaveLength(1);
  expect(html).toContain('/assets/app.js');expect(html).toContain('Real arena');
  expect(fetcher.mock.calls[0][0]).toBe('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=401999');
 });
 it('canonicalizes old aliases with the correct competition instead of losing college fixture identity',async()=>{
  const res=response();await handler({method:'GET',query:{scope:'basketball',eventId:'401999',competition:'ncaam'}},res);
  expect(res.status).toHaveBeenCalledWith(308);expect(res.setHeader).toHaveBeenCalledWith('Location',expect.stringContaining('/basketball/match/mens-college-basketball/401999'));
 });
 it.each([{scope:'nfl',league:'nba',eventId:'1'},{scope:'basketball',league:'nba',eventId:'../bad'},{scope:'basketball',league:'https://evil.test',eventId:'1'},{scope:'basketball',eventId:'1',competition:'unknown'}])('rejects invalid routes without any upstream access: %o',async(query)=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const res=response();await handler({method:'GET',query},res);
  expect(res.status).toHaveBeenCalledWith(404);expect(res.setHeader).toHaveBeenCalledWith('X-Robots-Tag','noindex, follow');expect(fetcher).not.toHaveBeenCalled();
 });
 it('returns a retryable 503 and noindex on provider outages, not a fake match result',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockRejectedValue(Error('offline')));const res=response();await handler({method:'GET',query:{scope:'nfl',league:'nfl',eventId:'401999'}},res);
  expect(res.status).toHaveBeenCalledWith(503);expect(res.setHeader).toHaveBeenCalledWith('Retry-After','60');expect(res.send.mock.calls[0][0]).toContain('content="noindex, follow"');
 });
 it('returns noindex 404 for missing or mismatched fixtures',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({...payload,header:{...payload.header,id:'different'}}))));const res=response();await handler({method:'GET',query:{scope:'basketball',league:'nba',eventId:'401999'}},res);
  expect(res.status).toHaveBeenCalledWith(404);expect(res.setHeader).toHaveBeenCalledWith('X-Robots-Tag','noindex, follow');
 });
 it('redirects HTTP requests for only these match URLs to HTTPS',async()=>{
  const res=response();await handler({method:'GET',headers:{'x-forwarded-proto':'http'},query:{scope:'nfl',league:'nfl',eventId:'401999'}},res);
  expect(res.status).toHaveBeenCalledWith(308);expect(res.setHeader).toHaveBeenCalledWith('Location','https://scorehub.hyper.co.ke/nfl/match/nfl/401999');
 });
 it('supports HEAD and rejects write methods',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify(payload))));const res=response();await handler({method:'HEAD',query:{scope:'basketball',league:'nba',eventId:'401999'}},res);
  expect(res.status).toHaveBeenCalledWith(200);expect(res.send).not.toHaveBeenCalled();expect(res.end).toHaveBeenCalled();
  const write=response();await handler({method:'POST'},write);expect(write.status).toHaveBeenCalledWith(405);
 });
 it('publishes a separate real-fixture sitemap, deduplicated and without fabricated ids',async()=>{
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>new Response(JSON.stringify({events:url.includes('/basketball/nba/')?[{id:'401999',competitions:[{competitors:[{},{}]}]},{id:'bad',competitions:[{competitors:[{},{}]}]}]:[]}))));
  const res=response();await handler({method:'GET',query:{mode:'sitemap'}},res);
  expect(res.status).toHaveBeenCalledWith(200);const xml=res.send.mock.calls[0][0];expect(xml).toContain('https://scorehub.hyper.co.ke/basketball/match/nba/401999');expect(xml).not.toContain('/bad');
 });
});
