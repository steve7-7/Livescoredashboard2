// @vitest-environment node
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {it,expect} from 'vitest';
it('accepts real CSS boxSizing without allowing invalid border classes or private colours',()=>{
 const directory=mkdtempSync(resolve(tmpdir(),'scorehub-tokens-'));
 try{
  for(const folder of ['src/styles','scripts','dist/assets'])mkdirSync(resolve(directory,folder),{recursive:true});
  writeFileSync(resolve(directory,'src/styles/theme.css'),readFileSync('src/styles/theme.css'));
  const sweep=readFileSync('scripts/token-sweep.mjs','utf8');
  writeFileSync(resolve(directory,'scripts/token-sweep.mjs'),sweep);
  writeFileSync(resolve(directory,'dist/assets/test.css'),'.bg-surface { background: var(--surface); }');
  const check=(source)=>{
   writeFileSync(resolve(directory,'src/App.ts'),source);
   return spawnSync(process.execPath,[resolve('scripts/check-design-tokens.mjs')],{cwd:directory,encoding:'utf8'});
  };
  expect(check("const style={boxSizing:'border-box'};").status).toBe(0);
  const invalid=check("const style={boxSizing:'border-box'}; const className='border-box bg-unknown';");
  expect(invalid.status).toBe(1);expect(invalid.stderr).toContain('border-box');expect(invalid.stderr).toContain('bg-unknown');
  const brand=sweep.match(/'([0-9a-f]{6})':\s*'([a-z-]+)'/)[1];
  const privateColour=check(`const className='bg-slate-750 bg-[#${brand}]';`);
  expect(privateColour.status).toBe(1);expect(privateColour.stderr).toContain('shade that does not exist');expect(privateColour.stderr).toContain('brand hex');
 }finally{rmSync(directory,{recursive:true,force:true});}
});
