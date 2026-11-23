// @vitest-environment node
import {describe, it, expect, vi} from 'vitest';
import {readFileSync, existsSync, readdirSync} from 'node:fs';
import {parse} from '@iarna/toml';
import {adapt, type FunctionEvent} from '../../netlify/lib/adapter';
import {handler as espn} from '../../netlify/functions/espn';
import {handler as scoreboard} from '../../netlify/functions/matches-scoreboard';
import {handler as basketball} from '../../netlify/functions/matches-basketball';
import {handler as odds} from '../../netlify/functions/matches-odds';
import {handler as trending} from '../../netlify/functions/matches-trending';
import {handler as highlights} from '../../netlify/functions/highlights-latest';
import {handler as leaders} from '../../netlify/functions/leaders';
import {handler as matchPage} from '../../netlify/functions/sport-match-page';
import {handler as missing} from '../../netlify/functions/not-found';
const event=(overrides:Partial<FunctionEvent>={}):FunctionEvent=>({httpMethod:'GET',headers:{},queryStringParameters:{},...overrides});
describe('Netlify handler bridge',()=>{
 it('preserves duplicate query params, lowercase request headers and JSON POST bodies',async()=>{
  const api=vi.fn((req,res)=>res.setHeader('Cache-Control','no-store').status(201).json(req));
  const result=await adapt(api)(event({httpMethod:'POST',headers:{'Content-Type':'application/json; charset=utf-8'},multiValueQueryStringParameters:{sport:['nba','nfl']},body:Buffer.from('{"limit":3}').toString('base64'),isBase64Encoded:true}));
  expect(result.statusCode).toBe(201);expect(result.headers['cache-control']).toBe('no-store');
  expect(JSON.parse(result.body)).toMatchObject({method:'POST',body:{limit:3},query:{sport:['nba','nfl']},headers:{'content-type':'application/json; charset=utf-8'}});
 });
 it('rejects malformed JSON before calling the API',async()=>{
  const api=vi.fn();expect((await adapt(api)(event({headers:{'content-type':'application/json'},body:'{'}))).statusCode).toBe(400);expect(api).not.toHaveBeenCalled();
 });
 it('preserves binary image bytes and content type',async()=>{
  const result=await adapt((_,res)=>res.setHeader('Content-Type','image/png').send(new Uint8Array([137,80,78,71])))(event());
  expect(result.isBase64Encoded).toBe(true);expect([...Buffer.from(result.body,'base64')]).toEqual([137,80,78,71]);expect(result.headers['content-type']).toBe('image/png');
 });
 it('preserves redirect headers and suppresses a HEAD body',async()=>{
  const result=await adapt((_,res)=>res.setHeader('Location','/target').status(308).send('redirect'))(event({httpMethod:'HEAD'}));
  expect(result.statusCode).toBe(308);expect(result.headers.location).toBe('/target');expect(result.body).toBe('');
 });
 it('does not expose exception details',async()=>{
  const result=await adapt(()=>{throw new Error('private detail')})(event());expect(result.statusCode).toBe(500);expect(result.body).not.toContain('private detail');expect(result.headers['cache-control']).toBe('no-store');
 });
 it.each([espn,scoreboard,basketball,odds,trending,highlights,leaders,matchPage])('retains the existing method guard without fetching',async(handler)=>{
  const fetch=vi.spyOn(globalThis,'fetch');try{expect((await handler(event({httpMethod:'DELETE'}))).statusCode).toBe(405);expect(fetch).not.toHaveBeenCalled();}finally{fetch.mockRestore();}
 });
 it('retains ESPN path validation and unknown API 404s',async()=>{
  expect((await espn(event({queryStringParameters:{path:'https://example.com'}}))).statusCode).toBe(400);expect((await missing()).statusCode).toBe(404);
 });
});
describe('Netlify deployment configuration',()=>{
 const config:any=parse(readFileSync('netlify.toml','utf8'));
 const vercel=JSON.parse(readFileSync('vercel.json','utf8'));
 const routes=config.redirects;
 const apiFiles=(dir:string):string[]=>readdirSync(dir,{withFileTypes:true}).flatMap(file=>file.isDirectory()?apiFiles(`${dir}/${file.name}`):[`${dir}/${file.name}`]);
 const functionName=(route:string)=>route.replace('/api/','').replace(/\//g,'-');
 it('builds the same production assets and explicitly packages runtime file reads',()=>{
  expect(config.build).toEqual({command:'npm run build:check',publish:'dist',functions:'netlify/functions',environment:{NODE_VERSION:'22'}});expect(config.build.environment.NODE_VERSION).toBe('22');expect(config.functions.node_bundler).toBe('esbuild');
  expect(config.functions['sport-match-page'].included_files).toEqual(['dist/index.html','src/styles/theme.css','node_modules/@fontsource/oswald/files/oswald-latin-600-normal.woff']);
  expect(config.headers[0]).toEqual({for:'/assets/*',values:{'Cache-Control':'public, max-age=31536000, immutable'}});
 });
 it('provides a wrapper and explicit route for every existing API entrypoint',()=>{
  const files=apiFiles('api').filter(file=>file.endsWith('.ts'));expect(files).toHaveLength(8);
  for(const file of files){const route='/'+file.replace(/\.ts$/,'').replace(/\/index$/,'');const name=functionName(route);expect(existsSync(`netlify/functions/${name}.ts`)).toBe(true);expect(routes).toContainEqual({from:route,to:`/.netlify/functions/${name}`,status:200,force:true});}
 });
 it('mirrors every static and dynamic SEO rewrite before the SPA fallback',()=>{
  for(const rewrite of vercel.rewrites.filter((r:any)=>!r.source.startsWith('/(('))){
   const to=rewrite.destination.replace(/^\/api\/([^?]+)/,(_,path)=>`/.netlify/functions/${path.replace(/\//g,'-')}`);
   expect(routes).toContainEqual({from:rewrite.source,to,status:200,force:true});
  }
  expect(routes.at(-1)).toEqual({from:'/*',to:'/index.html',status:200,force:false});
  expect(routes.findIndex((r:any)=>r.from==='/api/*')).toBeLessThan(routes.length-1);
  expect(routes.find((r:any)=>r.from==='/api/*').to).toBe('/.netlify/functions/not-found');
 });
});
