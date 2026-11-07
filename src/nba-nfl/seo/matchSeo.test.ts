import {afterEach,describe,expect,it} from 'vitest';
import {buildMatchSeo,matchHead} from './matchSeo';
import {installMatchSeo} from './installMatchSeo';
const input={origin:'http://scorehub.hyper.co.ke',scope:'basketball',league:'nba',eventId:'401999',home:'Boston Celtics',away:'New York Knicks',verified:true};
afterEach(()=>{document.head.innerHTML='';});
describe('fixture-specific SEO isolated from other pages',()=>{
 it('uses one clean HTTPS URL independently of tracking or return queries',()=>{
  const seo=buildMatchSeo(input);
  expect(seo.canonical).toBe('https://scorehub.hyper.co.ke/basketball/match/nba/401999/boston-celtics-vs-new-york-knicks');expect(seo.robots).toBe('index, follow');
  expect(seo.title).toContain('Boston Celtics vs New York Knicks');expect(seo.image).toContain('/basketball/match-image/nba/401999');
  expect(seo.breadcrumbs.map(item=>item.name)).toEqual(['Home','Basketball Center','Boston Celtics vs New York Knicks']);
 });
 it('uses NFL metadata without touching basketball or other page definitions',()=>{
  const seo=buildMatchSeo({...input,scope:'nfl',league:'nfl'});
  expect(seo.canonical).toContain('/nfl/match/nfl/');expect(seo.image).toContain('/nfl/match-image/nfl/401999');expect(seo.breadcrumbs[1].name).toBe('NFL Center');
 });
 it.each([{verified:false},{league:'unknown'},{scope:'nfl'},{home:undefined},{eventId:'bad'}])('keeps unverified or malformed fixtures noindex: %o',override=>{
  expect(buildMatchSeo({...input,...override}).robots).toBe('noindex, follow');
 });
 it('escapes provider strings in HTML and JSON-LD',()=>{
  const html=matchHead(buildMatchSeo({...input,home:'</script><img src=x onerror=alert(1)>'}));
  expect(html).not.toContain('</script><img');expect(html).toContain('&lt;/script&gt;');expect(html).toContain('\\u003c/script\\u003e');
 });
 it('deduplicates head tags and restores the previous page metadata on leaving',()=>{
  document.head.innerHTML='<title>Other page</title><meta name="description" content="Keep this"><meta name="robots" content="noindex, follow"><link rel="canonical" href="https://scorehub.hyper.co.ke/other"><script id="scorehub-seo-jsonld" type="application/ld+json">{"original":true}</script>';
  const cleanup=installMatchSeo(buildMatchSeo(input));
  expect(document.title).toContain('Boston Celtics');expect(document.head.querySelectorAll('title')).toHaveLength(1);expect(document.head.querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
  expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
  cleanup();expect(document.title).toBe('Other page');expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe('Keep this');expect(document.getElementById('scorehub-seo-jsonld')?.textContent).toBe('{"original":true}');
 });
});

describe('verified SportsEvent and descriptions',()=>{
 const facts={startDate:'2026-11-08T16:30:00Z',state:'pre',homeLogo:'https://a.espncdn.com/i/teamlogos/nba/500/bos.png',awayLogo:'https://a.espncdn.com/i/teamlogos/nba/500/ny.png',venue:{name:'Real Arena',city:'Boston',region:'MA',country:'USA'}};
 it('adds one event linked to the WebPage, with real teams, crests, date and location',()=>{
  const seo=buildMatchSeo({...input,facts});const graph=seo.schema['@graph'];
  const event=graph.find(node=>node['@type']==='SportsEvent') as any;
  expect(event.startDate).toBe('2026-11-08T16:30:00.000Z');expect(event.sport).toBe('Basketball');
  expect(event.homeTeam.logo).toBe(facts.homeLogo);expect(event.awayTeam.logo).toBe(facts.awayLogo);
  expect(event.eventStatus).toBe('https://schema.org/EventScheduled');expect(event.eventProgress).toBe('Scheduled');
  expect(event.location.address.addressLocality).toBe('Boston');
  expect(graph[0].mainEntity).toEqual({'@id':event['@id']});expect((graph[0].publisher as any).url).toBe('https://scorehub.hyper.co.ke');
  expect(event.organizer).toBeUndefined();expect(event.league).toBeUndefined();expect(event.provider).toBeUndefined();
  expect(seo.description).toContain('8 Nov 2026');expect(seo.description).toContain('Real Arena');expect(seo.description).not.toMatch(/predictions|streaming|confirmed lineups/i);
  expect(matchHead(seo).match(/application\/ld\+json/g)).toHaveLength(1);
 });
 it.each([['in',undefined,'EventScheduled','Live'],['post',undefined,'EventScheduled','Final'],['pre','STATUS_POSTPONED','EventPostponed','Postponed'],['post','STATUS_CANCELED','EventCancelled','Cancelled']])('represents %s/%s without inventing a completed/live status URL',(state,statusName,status,progress)=>{
  const seo=buildMatchSeo({...input,scope:'nfl',league:'nfl',facts:{...facts,state,statusName,homeScore:'20',awayScore:'17'}});
  const event=seo.schema['@graph'].find(node=>node['@type']==='SportsEvent') as any;
  expect(event.eventStatus).toBe(`https://schema.org/${status}`);expect(event.eventProgress).toBe(progress);expect(event.sport).toBe('American Football');
  if(progress==='Final')expect(seo.description).toContain('Final 20–17');
 });
 it.each([{verified:false,facts},{facts:{...facts,startDate:undefined}},{facts:{...facts,startDate:'2026-02-30T16:30:00Z'}},{facts:{...facts,startDate:'invalid'}}])('omits event markup without verification and a valid kickoff: %o',override=>{
  expect(buildMatchSeo({...input,...override}).schema['@graph'].some(node=>node['@type']==='SportsEvent')).toBe(false);
 });
 it('omits unsafe crest URLs and unknown venue instead of guessing',()=>{
  const seo=buildMatchSeo({...input,facts:{...facts,venue:undefined,homeLogo:'http://localhost/secret'}});
  const event=seo.schema['@graph'].find(node=>node['@type']==='SportsEvent') as any;
  expect(event.homeTeam.logo).toBeUndefined();expect(event.location).toBeUndefined();
 });
});
