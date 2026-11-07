import {renderMatchPreview} from '../../src/server/matchPreview';
vi.mock('../../src/server/matchPreview',()=>({renderMatchPreview:vi.fn(async()=>Buffer.from([137,80,78,71,13,10,26,10]))}));
import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import handler,{matchDocument} from '../../api/sport-match-page';
import {buildMatchSeo} from '../../src/nba-nfl/seo/matchSeo';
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
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>new Response(JSON.stringify({events:url.includes('/basketball/nba/')?[{id:'401999',competitions:payload.header.competitions},{id:'bad',competitions:[{competitors:[{},{}]}]}]:[]}))));
  const res=response();await handler({method:'GET',query:{mode:'sitemap'}},res);
  expect(res.status).toHaveBeenCalledWith(200);const xml=res.send.mock.calls[0][0];expect(xml).toContain('https://scorehub.hyper.co.ke/basketball/match/nba/401999');expect(xml).toContain('/401999/boston-celtics-vs-new-york-knicks');expect(xml).not.toContain('/bad');
 });
});

describe('team slugs and authoritative verification',()=>{
 it('serves a named URL using the same ESPN event lookup, not the slug',async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify(payload)));vi.stubGlobal('fetch',fetcher);
  const res=response();await handler({method:'GET',query:{scope:'basketball',league:'nba',eventId:'401999',matchSlug:'boston-celtics-vs-new-york-knicks'}},res);
  expect(res.status).toHaveBeenCalledWith(200);
  expect(res.send.mock.calls[0][0]).toContain('https://scorehub.hyper.co.ke/basketball/match/nba/401999/boston-celtics-vs-new-york-knicks');
  expect(fetcher.mock.calls[0][0]).toContain('/summary?event=401999');
 });
 it('redirects forged/stale slugs to ESPN names while preserving center navigation',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify(payload))));
  const res=response();await handler({method:'GET',query:{scope:'basketball',league:'nba',eventId:'401999',matchSlug:'fake-vs-teams',from:'center'}},res);
  expect(res.status).toHaveBeenCalledWith(308);
  expect(res.setHeader).toHaveBeenCalledWith('Location','https://scorehub.hyper.co.ke/basketball/match/nba/401999/boston-celtics-vs-new-york-knicks?from=center');
 });
 it.each(['duplicate-team','conflicting-id','wrong-league','missing-name','extra-team'])('keeps %s unverified and out of the index',async(kind)=>{
  const data=structuredClone(payload);const comp:any=data.header.competitions[0];
  if(kind==='duplicate-team')comp.competitors[1].team.id=comp.competitors[0].team.id;
  if(kind==='conflicting-id')comp.id='402000';
  if(kind==='wrong-league')(data.header as any).league={slug:'wnba'};
  if(kind==='missing-name')comp.competitors[1].team.displayName='  ';
  if(kind==='extra-team')comp.competitors.push(comp.competitors[0]);
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify(data))));
  const res=response();await handler({method:'GET',query:{scope:'basketball',league:'nba',eventId:'401999',matchSlug:'boston-celtics-vs-new-york-knicks'}},res);
  expect(res.status).toHaveBeenCalledWith(404);expect(res.setHeader).toHaveBeenCalledWith('X-Robots-Tag','noindex, follow');
  expect(res.send.mock.calls[0][0]).toContain('Verified ESPN match information is currently unavailable');
 });
 it('keeps named routes retryable/noindex during outages and verifies them on a later valid response',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(new Response(JSON.stringify(payload))));
  const query={scope:'basketball',league:'nba',eventId:'401999',matchSlug:'boston-celtics-vs-new-york-knicks'};
  const unavailable=response();await handler({method:'GET',query},unavailable);
  expect(unavailable.status).toHaveBeenCalledWith(503);expect(unavailable.setHeader).toHaveBeenCalledWith('X-Robots-Tag','noindex, follow');
  const verified=response();await handler({method:'GET',query},verified);
  expect(verified.status).toHaveBeenCalledWith(200);expect(verified.setHeader).toHaveBeenCalledWith('X-Robots-Tag','index, follow');
 });
});

describe('combined match facts and preview serving',()=>{
 const detailed=()=>{const data:any=structuredClone(payload);const comp=data.header.competitions[0];comp.date='2026-11-08T16:30:00Z';comp.status.type.state='post';comp.status.type.name='STATUS_FINAL';comp.competitors[0].team.logo='https://a.espncdn.com/i/teamlogos/nba/500/bos.png';comp.competitors[1].team.logo='https://a.espncdn.com/i/teamlogos/nba/500/ny.png';return data;};
 it('publishes one escaped SportsEvent with the same visible description and provider crests',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify(detailed()))));
  const res=response();await handler({method:'GET',query:{scope:'basketball',league:'nba',eventId:'401999'}},res);
  const html=res.send.mock.calls[0][0];expect(html).toContain('Final 91–90');expect(html).toContain('8 Nov 2026');
  expect(html).toContain('alt="Boston Celtics crest"');expect(html).toContain('https://scorehub.hyper.co.ke/basketball/match-image/nba/401999');
  const graph=JSON.parse(html.match(/<script id="scorehub-seo-jsonld" type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  expect(graph['@graph'].filter((node:any)=>node['@type']==='SportsEvent')).toHaveLength(1);
  const event=graph['@graph'].find((node:any)=>node['@type']==='SportsEvent');expect(html).toContain(event.description);
 });
 it('serves verified PNG previews through the same API, without requiring the app shell',async()=>{
  vi.mocked(readFileSync).mockImplementation(()=>{throw Error('No shell');});
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify(detailed()))));
  const res=response();await handler({method:'GET',query:{mode:'image',scope:'basketball',league:'nba',eventId:'401999'}},res);
  expect(res.status).toHaveBeenCalledWith(200);expect(res.setHeader).toHaveBeenCalledWith('Content-Type','image/png');
  expect(renderMatchPreview).toHaveBeenCalledWith(expect.objectContaining({home:'Boston Celtics',away:'New York Knicks',facts:expect.objectContaining({homeScore:'91'})}));
  expect(Buffer.isBuffer(res.send.mock.calls[0][0])).toBe(true);
 });
 it('does not render previews for unverified fixtures and supports cheap verified HEAD responses',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(new Response(JSON.stringify(detailed()))));
  const query={mode:'image',scope:'basketball',league:'nba',eventId:'401999'};
  const failure=response();await handler({method:'GET',query},failure);expect(failure.status).toHaveBeenCalledWith(503);expect(renderMatchPreview).not.toHaveBeenCalled();
  const head=response();await handler({method:'HEAD',query},head);expect(head.status).toHaveBeenCalledWith(200);expect(head.end).toHaveBeenCalled();expect(head.send).not.toHaveBeenCalled();expect(renderMatchPreview).not.toHaveBeenCalled();
 });
});

describe('production prerendered shell replacement',()=>{
 it('replaces nested home fallback content while preserving the real app scripts and one root',()=>{
  const shell='<html><head></head><body><div id="root"><div class="seo-prerender"><main><div>Old home content</div></main></div></div><script type="module" src="/assets/app.js"></script></body></html>';
  const seo=buildMatchSeo({origin:'https://scorehub.hyper.co.ke',scope:'basketball',league:'nba',eventId:'401999'});
  const html=matchDocument(shell,seo,'<main>Correct match snapshot</main>');
  expect(html).toContain('<div id="root"><main>Correct match snapshot</main></div>');
  expect(html).not.toContain('Old home content');expect(html).toContain('/assets/app.js');expect(html.match(/id="root"/g)).toHaveLength(1);
 });
});
