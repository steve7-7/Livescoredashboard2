// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {Resvg} from '@resvg/resvg-js';
import {readCrest,renderMatchPreview} from '../../src/server/matchPreview';
import {espnCrestUrl,matchFactsFromEspn,matchStartDate} from '../../src/nba-nfl/seo/matchFacts';
afterEach(()=>vi.unstubAllGlobals());
const crest='https://a.espncdn.com/i/teamlogos/nba/500/bos.png';
describe('safe match preview images',()=>{
 it.each(['http://a.espncdn.com/i/teamlogos/nba/500/bos.png','https://localhost/i/teamlogos/a.png','https://a.espncdn.com.evil.test/i/teamlogos/a.png','https://a.espncdn.com/private/a.png','https://user:pass@a.espncdn.com/i/teamlogos/a.png','https://a.espncdn.com/i/teamlogos/a.svg'])('blocks untrusted image locations: %s',url=>{
  expect(espnCrestUrl(url)).toBeUndefined();
 });
 it('uses bounded, non-redirecting downloads only for provider team logos',async()=>{
  const fetcher=vi.fn(async(_url:string,_init?:RequestInit)=>new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/png'}}));
  expect(await readCrest(crest,fetcher)).toBe('data:image/png;base64,AQID');
  expect(fetcher.mock.calls[0][1]?.redirect).toBe('error');
  expect(await readCrest('https://example.test/a.png',fetcher)).toBeUndefined();expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('rejects non-images, oversize headers and oversize streamed bodies',async()=>{
  for(const response of [new Response('html',{headers:{'Content-Type':'text/html'}}),new Response('x',{headers:{'Content-Type':'image/png','Content-Length':'999999'}}),new Response(new Uint8Array(512*1024+1),{headers:{'Content-Type':'image/png'}})]){
   expect(await readCrest(crest,vi.fn(async()=>response))).toBeUndefined();
  }
 });
 it('renders with downloaded crests and safely falls back when the provider is offline',async()=>{
  const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
  const fetcher=vi.fn(async()=>new Response(pixel,{headers:{'Content-Type':'image/png'}}));vi.stubGlobal('fetch',fetcher);
  const facts={homeLogo:crest,awayLogo:crest,state:'post',homeScore:'91',awayScore:'90'};
  const input={home:'Boston Celtics',away:'New York Knicks',competition:'NBA',facts};
  const image=await renderMatchPreview(input);expect(image.readUInt32BE(16)).toBe(1200);expect(fetcher).toHaveBeenCalledTimes(2);
  fetcher.mockRejectedValue(Error('offline'));
  const fallback=await renderMatchPreview(input);expect(fallback.readUInt32BE(20)).toBe(630);
 },15000);
 it('extracts only supplied provider facts and rejects invalid/undated kickoffs',()=>{
  expect(matchFactsFromEspn({})).toEqual({}); // Optional undefined fields compare as absent.
  expect(matchStartDate('2026-02-30T00:00:00Z')).toBeUndefined();expect(matchStartDate('2026-11-08')).toBeUndefined();
 });
 it('renders a real 1200×630 PNG using local Oswald and theme tokens, even without crests',async()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  const image=await renderMatchPreview({home:'Boston Celtics',away:'New York Knicks',competition:'NBA',facts:{state:'pre',startDate:'2026-11-08T16:30:00Z'}});
  expect(image.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
  expect(image.readUInt32BE(16)).toBe(1200);expect(image.readUInt32BE(20)).toBe(630);expect(fetcher).not.toHaveBeenCalled();
  // Raster-level regression: a content-box frame clips its footer and right header
  // even though the PNG's declared dimensions are still correct.
  const pixels=new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><image href="data:image/png;base64,${image.toString('base64')}" width="1200" height="630"/></svg>`).render().pixels;
  const ink=(left,top,width,height,test)=>{
   for(let y=top;y<top+height;y++)for(let x=left;x<left+width;x++){
    const offset=(y*1200+x)*4;if(test(pixels[offset],pixels[offset+1],pixels[offset+2]))return true;
   }return false;
  };
  expect(ink(50,530,300,70,(r,g,b)=>r>150&&g>150&&b>150),'status footer stays inside the canvas').toBe(true);
  expect(ink(1040,40,110,60,(r,g,b)=>r<100&&g>150&&b>150),'competition label stays inside the canvas').toBe(true);
 },15000);
});
