// Explicit, bounded production browser verification. Anonymous GET/HEAD only;
// no login, clicks, form submissions, credentials, schedules or outage injection.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertSummary} from './check-match-live-smoke.mjs';
class BrowserVerificationError extends Error {}
const ORIGIN='https://scorehub.hyper.co.ke';
const FIXTURES=[
 {scope:'basketball',league:'nba',id:'401909287',slug:'atlanta-hawks-vs-washington-wizards'},
 {scope:'basketball',league:'nba',id:'401909938',slug:'indiana-pacers-vs-denver-nuggets',samples:3},
 {scope:'nfl',league:'nfl',id:'401873037',slug:'baltimore-ravens-vs-jacksonville-jaguars'},
];
export function allowedBrowserRequest(value,method){
 try{
  const url=new URL(value);
  if(!['GET','HEAD'].includes(method)||url.protocol!=='https:'||url.username||url.password||url.port)return false;
  if(url.origin===ORIGIN)return !url.pathname.startsWith('/api/')||['/api/espn','/api/matches/scoreboard','/api/matches/basketball'].includes(url.pathname);
  return /^(a[1-4]?|secure)\.espncdn\.com$/.test(url.hostname)&&/^\/i\/teamlogos\//.test(url.pathname);
 }catch{return false;}
}
export function assertHydratedMatch(observed,body,fixture){
 const meta=assertSummary(body,fixture.id);
 assert.equal(body.header.league.slug,fixture.league,'Browser summary league mismatch');
 const competition=body.header.competitions[0];
 const home=competition.competitors.find(team=>team.homeAway==='home');
 const away=competition.competitors.find(team=>team.homeAway==='away');
 assert.deepEqual(observed.names,[home.team.displayName,away.team.displayName],'Hydrated teams differ from the browser API response');
 assert.deepEqual(observed.scores,[String(home.score??'—'),String(away.score??'—')],'Hydrated scores differ from provider');
 assert.equal(observed.badge,{pre:'PRE-MATCH DATA',in:'LIVE MATCH DATA',post:'FINAL MATCH DATA'}[competition.status.type.state],'Expected real fresh match badge, not demonstration/cached/loading data');
 assert.equal(observed.canonical,`${ORIGIN}/${fixture.scope}/match/${fixture.league}/${fixture.id}/${fixture.slug}`);
 assert.equal(observed.fetchedAt,meta.fetchedAt,'Browser freshness differs from verified summary');
 assert.ok(observed.title.includes(home.team.displayName)&&observed.title.includes(away.team.displayName),'Hydrated title lost provider team names');
 assert.ok(observed.schema.includes('"SportsEvent"'),'Hydrated structured data missing');
 assert.ok(!observed.loading,'Browser still displays the loading shell');
 return meta;
}
export async function run(){
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({serviceWorkers:'block'});
  await context.route('**/*',route=>allowedBrowserRequest(route.request().url(),route.request().method())?route.continue():route.abort('blockedbyclient'));
  const errors=[];
  for(const fixture of FIXTURES){
   const page=await context.newPage();page.setDefaultTimeout(30000);
   let exceptions=0;page.on('pageerror',()=>exceptions++);
   let previous,stage='navigation';
   try{
    for(let sample=0;sample<(fixture.samples??1);sample++){
     // Cadence intentionally crosses the 30-second live TTL. Never loop forever.
     if(sample)await new Promise(resolve=>setTimeout(resolve,35000));
     stage='summary request';
     const pending=page.waitForResponse(response=>{
      const url=new URL(response.url());
      return response.status()===200&&url.origin===ORIGIN&&url.pathname==='/api/espn'&&url.searchParams.get('event')===fixture.id&&url.searchParams.get('path')===`site/v2/sports/${fixture.scope==='nfl'?'football':'basketball'}/${fixture.league}/summary`;
     });
     // Observe both promises even when navigation fails; no unhandled timeout.
     const [,response]=await Promise.all([page.goto(`${ORIGIN}/${fixture.scope}/match/${fixture.league}/${fixture.id}/${fixture.slug}`,{waitUntil:'domcontentloaded',timeout:30000}),pending]);
     assert.equal(response.status(),200,'Browser summary request failed');
     const bytes=await response.body();assert.ok(bytes.length<=4*1024*1024,'Browser summary exceeds byte bound');
     const body=JSON.parse(bytes.toString('utf8'));
     stage='hydrated match';
     await page.locator('.sh-h2h-badge').waitFor({state:'visible'});
     const observed=await page.evaluate(()=>({
      names:[...document.querySelectorAll('.sh-match-team b')].map(node=>node.textContent.trim()),
      scores:[...document.querySelectorAll('.sh-match-score')].map(node=>node.textContent.trim()),
      badge:document.querySelector('.sh-h2h-badge')?.textContent.trim(),
      canonical:document.querySelector('link[rel="canonical"]')?.href,
      fetchedAt:document.querySelector('.sh-h2h > p time')?.getAttribute('datetime'),
      title:document.title,schema:document.querySelector('#scorehub-seo-jsonld')?.textContent??'',
      loading:document.body.textContent.includes('Loading the play-by-play from ESPN'),
     }));
     const meta=assertHydratedMatch(observed,body,fixture);
     assert.equal(exceptions,0,'Uncaught browser exception');
     if(previous)assert.ok(Date.parse(meta.fetchedAt)>=Date.parse(previous),'Browser snapshot timestamp moved backward');
     previous=meta.fetchedAt;
     const state=body.header.competitions[0].status.type.state;
     console.log(`::notice::${fixture.league}/${fixture.id} browser sample ${sample+1}: hydrated, source=${meta.source}, state=${state}, verified=${meta.fetchedAt}; live-state-observed=${state==='in'}`);
    }
   }catch{errors.push(`${fixture.league}/${fixture.id}: ${stage} verification failed`);}
   finally{await page.close();}
  }
  await context.close();
  if(errors.length)throw new BrowserVerificationError(errors.join('; '));
 }finally{await browser.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))run().catch(error=>{console.error(`::error::${error instanceof BrowserVerificationError?error.message:'Match browser setup failed; raw network errors are not logged.'}`);process.exitCode=1;});
