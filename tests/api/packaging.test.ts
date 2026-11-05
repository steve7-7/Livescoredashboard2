import { describe, expect, it } from 'vitest';
import { apiSourceFiles, validateApiFiles } from '../../scripts/check-vercel-functions.mjs';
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
