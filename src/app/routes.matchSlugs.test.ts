import {afterAll,describe,expect,it} from 'vitest';
import {matchRoutes} from 'react-router';
import {router} from './routes';
afterAll(()=>router.dispose());
describe('real match route table preserves ESPN identity',()=>{
 it.each(['basketball','nfl'])('matches named and legacy %s links with the same event id',scope=>{
  const league=scope==='nfl'?'nfl':'nba';
  for(const suffix of ['', '/home-team-vs-away-team']){
   const matches=matchRoutes(router.routes,`/${scope}/match/${league}/401999${suffix}`);
   const params=matches?.at(-1)?.params;
   expect(params?.league).toBe(league);expect(params?.eventId).toBe('401999');
   expect(params?.matchSlug).toBe(suffix? 'home-team-vs-away-team':undefined);
  }
 });
 it('retains old league-less match routes and the separate football match page',()=>{
  expect(matchRoutes(router.routes,'/basketball/match/401999')?.at(-1)?.params.matchId).toBe('401999');
  expect(matchRoutes(router.routes,'/nfl/match/401999')?.at(-1)?.params.matchId).toBe('401999');
  expect(matchRoutes(router.routes,'/match/401999')?.at(-1)?.params.id).toBe('401999');
 });
});
