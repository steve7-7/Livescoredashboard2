import {beforeEach,describe,expect,it,vi} from 'vitest';
import {resolveTeamId} from './teamIdentity';
import {requestEspn} from './espn';
vi.mock('./espn',()=>({ESPN_LEAGUES:{nba:{path:'basketball/nba'}},requestEspn:vi.fn()}));
beforeEach(()=>vi.resetAllMocks());
describe('safe team identity resolution',()=>{
 it('reuses a provider numeric id',async()=>{
  expect(await resolveTeamId('nba',{espnId:'2',code:'BOS'})).toBe('2');
  expect(requestEspn).not.toHaveBeenCalled();
 });
 it('resolves abbreviations from the real league directory',async()=>{
  requestEspn.mockResolvedValue({sports:[{leagues:[{teams:[{team:{id:'2',abbreviation:'BOS',displayName:'Boston Celtics'}}]}]}]});
  expect(await resolveTeamId('nba',{code:'BOS'})).toBe('2');
 });
 it('does not guess an id for an unknown club',async()=>{
  requestEspn.mockResolvedValue({sports:[]});
  await expect(resolveTeamId('nba',{code:'FAKE'})).rejects.toThrow('identifier unavailable');
 });
});
