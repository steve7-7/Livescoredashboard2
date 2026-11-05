import {afterEach,describe,expect,it} from 'vitest';
import {buildMatchSeo,matchHead} from './matchSeo';
import {installMatchSeo} from './installMatchSeo';
const input={origin:'http://scorehub.hyper.co.ke',scope:'basketball',league:'nba',eventId:'401999',home:'Boston Celtics',away:'New York Knicks',verified:true};
afterEach(()=>{document.head.innerHTML='';});
describe('fixture-specific SEO isolated from other pages',()=>{
 it('uses one clean HTTPS URL independently of tracking or return queries',()=>{
  const seo=buildMatchSeo(input);
  expect(seo.canonical).toBe('https://scorehub.hyper.co.ke/basketball/match/nba/401999');expect(seo.robots).toBe('index, follow');
  expect(seo.title).toContain('Boston Celtics vs New York Knicks');expect(seo.image).toContain('og-image-basketball.png');
  expect(seo.breadcrumbs.map(item=>item.name)).toEqual(['Home','Basketball Center','Boston Celtics vs New York Knicks']);
 });
 it('uses NFL metadata without touching basketball or other page definitions',()=>{
  const seo=buildMatchSeo({...input,scope:'nfl',league:'nfl'});
  expect(seo.canonical).toContain('/nfl/match/nfl/');expect(seo.image).toContain('og-image-nfl.png');expect(seo.breadcrumbs[1].name).toBe('NFL Center');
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
