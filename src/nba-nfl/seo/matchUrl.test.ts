import {describe,expect,it} from 'vitest';
import {matchTeamSlug,matchUrlPath} from './matchUrl';
import {matchPath} from '../utils/dashboard';
describe('ESPN-ID-backed team slugs',()=>{
 it('normalizes names and punctuation without interpreting names as IDs',()=>{
  expect(matchTeamSlug('São Paulo','L.A. Lakers')).toBe('sao-paulo-vs-l-a-lakers');
  expect(matchTeamSlug('  ','Lakers')).toBe('');
  expect(matchTeamSlug('北京','上海')).toBe('北京-vs-上海');
  expect(matchUrlPath('nfl','nfl','401999','Dallas Cowboys','New York Giants')).toBe('/nfl/match/nfl/401999/dallas-cowboys-vs-new-york-giants');
 });
 it('disambiguates repeat fixtures and retains college league lookup identity',()=>{
  const fixture={id:'401999',competitionId:'ncaam',home:'Duke Blue Devils',away:'Kansas Jayhawks'};
  expect(matchPath('/basketball',fixture)).toBe('/basketball/match/mens-college-basketball/401999/duke-blue-devils-vs-kansas-jayhawks');
  expect(matchPath('/basketball',{...fixture,id:'402000'})).toContain('/402000/');
  expect(matchPath('/nfl',{id:'401999',home:'Dallas Cowboys',away:'New York Giants'})).toBe('/nfl/match/nfl/401999/dallas-cowboys-vs-new-york-giants');
 });
 it('preserves legacy fallback for non-ESPN/demo identities',()=>{
  expect(matchPath('/basketball',{id:'demo-1',competitionId:'ncaam',home:'Home',away:'Away'})).toBe('/basketball/match/demo-1?competition=ncaam');
 });
});
