import {readFileSync} from 'node:fs';
import { describe, expect, it } from 'vitest';
import { apiSourceFiles, validateApiFiles, validateFunctionPackaging } from '../../scripts/check-vercel-functions.mjs';
describe('Vercel function packaging', () => {
  it('deploys only the eight real API entrypoints, preserving every public endpoint', () => {
    const files = apiSourceFiles();
    expect(files).toEqual([
      'api/espn.ts', 'api/highlights/latest.ts', 'api/leaders/index.ts',
      'api/matches/basketball.ts', 'api/matches/odds.ts',
      'api/matches/scoreboard.ts', 'api/matches/trending.ts', 'api/sport-match-page.ts',
    ]);
    expect(validateApiFiles(files)).toEqual([]);
  });
  it('uses a schema-compatible glob for the match shell, theme and local preview font', () => {
    const config=JSON.parse(readFileSync('vercel.json','utf8'));
    expect(validateFunctionPackaging(config)).toEqual([]);
    expect(config.functions['api/sport-match-page.ts'].includeFiles).toBe('{dist/index.html,src/styles/theme.css,node_modules/@fontsource/oswald/files/oswald-latin-600-normal.woff}');
    expect(validateFunctionPackaging({functions:{'api/example.ts':{includeFiles:['dist/index.html']}}}).join(' ')).toContain('must be a glob string');
  });
  it('rejects colocated API tests even below the function limit', () => {
    expect(validateApiFiles(['api/espn.ts', 'api/espn.test.ts']).join(' ')).toContain('outside api/');
    expect(validateApiFiles(['api/__tests__/handler.ts']).join(' ')).toContain('outside api/');
    expect(validateApiFiles(['api/handler.spec.js']).join(' ')).toContain('outside api/');
  });
  it('rejects more than twelve potential functions rather than silently demanding a paid plan', () => {
    expect(validateApiFiles(Array.from({ length: 13 }, (_, i) => `api/handler${i}.ts`)).join(' ')).toContain('exceeds the Hobby limit');
    expect(validateApiFiles(Array.from({ length: 12 }, (_, i) => `api/handler${i}.ts`))).toEqual([]);
  });
});
