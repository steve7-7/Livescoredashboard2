import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,renderHook,waitFor} from '@testing-library/react';
import {useSportCenterData} from './useSportCenterData';
import {fetchSportCenterDay} from '@/app/services/sportCenterDay';
vi.mock('./useSportPageMatches',()=>({useSportPageMatches:()=>({matches:[],source:'no-events',loading:false,updatedAt:1})}));
vi.mock('./useLeagueLeaders',()=>({useLeagueLeaders:()=>({data:null})}));
vi.mock('@/app/services/espnStandings',()=>({fetchLeagueGroups:async()=>[]}));
vi.mock('@/app/services/sportCenterDay',()=>({fetchSportCenterDay:vi.fn()}));
beforeEach(()=>{vi.mocked(fetchSportCenterDay).mockReset();});
afterEach(cleanup);
describe('centre matchday fetching',()=>{
 it('loads the selected day and keeps a healthy empty answer empty',async()=>{
  vi.mocked(fetchSportCenterDay).mockResolvedValue([]);
  const {result}=renderHook(()=>useSportCenterData('basketball','2026-1-2'));
  await waitFor(()=>expect(result.current.source).toBe('empty'));
  expect(fetchSportCenterDay).toHaveBeenCalledWith('basketball','2026-1-2');
  expect(result.current.props?.games).toEqual([]);
 });
 it('never substitutes demonstrations after a selected-day failure',async()=>{
  vi.mocked(fetchSportCenterDay).mockRejectedValue(Error('offline'));
  const {result}=renderHook(()=>useSportCenterData('basketball','2026-1-2'));
  await waitFor(()=>expect(result.current.source).toBe('error'));
  expect(result.current.props?.games).toEqual([]);
 });
 it('ignores an old response after the selected date changes',async()=>{
  let finish:(rows:[])=>void;
  vi.mocked(fetchSportCenterDay).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;})).mockResolvedValueOnce([]);
  const {result,rerender}=renderHook(({day})=>useSportCenterData('basketball',day),{initialProps:{day:'2026-1-2'}});
  rerender({day:'2026-1-3'});
  await waitFor(()=>expect(result.current.source).toBe('empty'));
  await act(async()=>finish([]));
  expect(result.current.source).toBe('empty');
  expect(fetchSportCenterDay).toHaveBeenLastCalledWith('basketball','2026-1-3');
 });
});
