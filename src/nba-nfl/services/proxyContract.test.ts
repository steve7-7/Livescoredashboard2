import {describe,expect,it} from 'vitest';
import {isEspnProxyPathAllowed} from '../../../api/espn';
describe('hub proxy read shapes',()=>{
 it('allows leaders and athlete profiles only under fixed API shapes',()=>{
  expect(isEspnProxyPathAllowed('site/v3/sports/basketball/nba/leaders','site')).toBe(true);
  expect(isEspnProxyPathAllowed('common/v3/sports/football/nfl/athletes/123','web')).toBe(true);
  expect(isEspnProxyPathAllowed('common/v3/sports/football/nfl/athletes/../secret','web')).toBe(false);
 });
});
