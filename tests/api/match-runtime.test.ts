// @vitest-environment node
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,symlinkSync,rmSync} from 'node:fs';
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
  const modules=['api/espn.js','api/sport-match-page.js','src/server/matchPreview.js'].map(file=>pathToFileURL(resolve(directory,file)).href);
  const check=spawnSync(process.execPath,['--input-type=module','-e',`for(const url of ${JSON.stringify(modules)}) await import(url);`],{encoding:'utf8',timeout:10000});
  expect(check.stderr, 'Native Node must resolve the entire server import graph').toBe('');
  expect(check.status).toBe(0);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
