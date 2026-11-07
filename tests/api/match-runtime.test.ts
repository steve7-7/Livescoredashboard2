// @vitest-environment node
import {mkdtempSync,mkdirSync,copyFileSync,readFileSync,writeFileSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import ts from 'typescript';
import {it,expect} from 'vitest';

it('starts the transpiled ESPN and match handlers in native Node ESM, without Vite resolution',()=>{
 const directory=mkdtempSync(resolve(tmpdir(),'scorehub-runtime-'));
 try{
  writeFileSync(resolve(directory,'package.json'),'{"type":"module"}');
  symlinkSync(resolve('node_modules'),resolve(directory,'node_modules'),'dir');
  const files=['api/espn.ts','api/sport-match-page.ts','src/server/espnMatchCache.ts','src/server/matchPreview.ts','src/nba-nfl/seo/matchSeo.ts','src/nba-nfl/seo/matchFacts.ts','src/nba-nfl/seo/matchUrl.ts','src/nba-nfl/seo/verifyMatch.ts','src/utils/siteUrl.ts'];
  for(const file of files){
   const output=resolve(directory,file.replace(/\.ts$/,'.js'));
   mkdirSync(dirname(output),{recursive:true});
   writeFileSync(output,ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
  }
  mkdirSync(resolve(directory,'src/styles'),{recursive:true});
  copyFileSync('src/styles/theme.css',resolve(directory,'src/styles/theme.css'));
  const modules=['api/espn.js','api/sport-match-page.js','src/server/matchPreview.js'].map(file=>pathToFileURL(resolve(directory,file)).href);
  const script=`
   for(const url of ${JSON.stringify(modules)}) await import(url);
   const {default:handler}=await import(${JSON.stringify(modules[1])});
   process.env.ESPN_MATCH_CACHE_ENABLED='false';
   const payload={header:{id:'401999',competitions:[{id:'401999',status:{type:{state:'pre'}},competitors:[{homeAway:'home',team:{id:'1',displayName:'Test Home'}},{homeAway:'away',team:{id:'2',displayName:'Test Away'}}]}]}};
   globalThis.fetch=async()=>new Response(JSON.stringify(payload));
   let status,body;const headers={};
   const res={status(code){status=code;return this;},setHeader(name,value){headers[name]=value;return this;},send(value){body=value;return this;},end(){return this;}};
   await handler({method:'GET',query:{mode:'image',scope:'basketball',league:'nba',eventId:'401999'}},res);
   if(status!==200||headers['Content-Type']!=='image/png'||!Buffer.isBuffer(body)||body.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||body.readUInt32BE(16)!==1200||body.readUInt32BE(20)!==630)throw Error('Native PNG response failed: '+status);
  `;
  const check=spawnSync(process.execPath,['--input-type=module','-e',script],{cwd:directory,encoding:'utf8',timeout:10000});
  expect(check.stderr, 'Native Node must resolve the entire server import graph').toBe('');
  expect(check.status).toBe(0);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
