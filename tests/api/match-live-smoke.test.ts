// @vitest-environment node
import {expect,it,vi,afterEach} from 'vitest';
import {assertPng,assertSummary,assertReuse,assertMatchHtml} from '../../scripts/check-match-live-smoke.mjs';
afterEach(()=>vi.useRealTimers());
it('rejects HTTP error documents, malformed images and wrong raster dimensions',()=>{
 const png=Buffer.alloc(33);Buffer.from('89504e470d0a1a0a','hex').copy(png);png.write('IHDR',12);png.writeUInt32BE(1200,16);png.writeUInt32BE(630,20);
 expect(()=>assertPng(png)).not.toThrow();
 for(const value of [Buffer.from('<html>Function failed</html>'),Buffer.alloc(0),Buffer.alloc(4*1024*1024+1)])expect(()=>assertPng(value)).toThrow();
 png.writeUInt32BE(1300,16);expect(()=>assertPng(png)).toThrow();
});
it('requires fresh metadata for the exact provider identity, not just HTTP 200',()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-07T12:00:00Z'));
 const data={header:{id:'401999'},_scorehubCache:{state:'fresh',source:'supabase',fetchedAt:'2026-11-07T12:00:00Z',freshUntil:'2026-11-07T12:00:30Z'}};
 expect(assertSummary(data,'401999').source).toBe('supabase');
 expect(()=>assertSummary(data,'other')).toThrow();expect(()=>assertSummary({header:{id:'401999'}},'401999')).toThrow();
 expect(()=>assertSummary({...data,_scorehubCache:{...data._scorehubCache,state:'stale'}},'401999')).toThrow();
 vi.advanceTimersByTime(30001);expect(()=>assertSummary(data,'401999')).toThrow();
});

it('allows a concurrent newer database snapshot but never an older row or ESPN-only second read',()=>{
 const first={source:'espn',fetchedAt:'2026-11-07T12:00:00Z'};
 expect(()=>assertReuse(first,{source:'supabase',fetchedAt:first.fetchedAt})).not.toThrow();
 expect(()=>assertReuse(first,{source:'supabase',fetchedAt:'2026-11-07T12:00:01Z'})).not.toThrow();
 expect(()=>assertReuse(first,{source:'supabase',fetchedAt:'2026-11-07T11:59:59Z'})).toThrow();
 expect(()=>assertReuse(first,{...first})).toThrow();
});

it('requires real match identity and canonical metadata in server HTML, not a loading shell',()=>{
 const fixture={scope:'basketball',league:'nba',id:'401909938',slug:'indiana-pacers-vs-denver-nuggets',home:'Indiana Pacers',away:'Denver Nuggets'};
 const html='<link rel="canonical" href="https://scorehub.hyper.co.ke/basketball/match/nba/401909938/indiana-pacers-vs-denver-nuggets"><script type="application/ld+json">{"@type":"SportsEvent"}</script><h1>Indiana Pacers vs Denver Nuggets</h1>';
 expect(()=>assertMatchHtml(html,fixture)).not.toThrow();
 for(const bad of ['<h1>Loading…</h1>',html.replace('Denver Nuggets','Other Team'),html.replace('401909938','401000000'),html.replace('SportsEvent','WebPage')])expect(()=>assertMatchHtml(bad,fixture)).toThrow();
});
