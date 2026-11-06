import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,renderHook,waitFor} from '@testing-library/react';
import {useSportCenterData} from './useSportCenterData';
import {fetchSportCenterDay,SportCenterDayPartialError} from '@/app/services/sportCenterDay';
vi.mock('./useSportPageMatches',()=>({useSportPageMatches:()=>({matches:[],source:'no-events',loading:false,updatedAt:1})}));
vi.mock('./useLeagueLeaders',()=>({useLeagueLeaders:()=>({data:null})}));
vi.mock('@/app/services/espnStandings',()=>({fetchLeagueGroups:async()=>[]}));
vi.mock('@/app/services/sportCenterDay',async()=>({...await vi.importActual('@/app/services/sportCenterDay'),fetchSportCenterDay:vi.fn()}));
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
 it('surfaces partial empty schedules as unavailable with a warning, not healthy empty',async()=>{
  vi.mocked(fetchSportCenterDay).mockRejectedValue(new SportCenterDayPartialError([],['NBA']));
  const {result}=renderHook(()=>useSportCenterData('basketball','2026-1-2'));
  await waitFor(()=>expect(result.current.source).toBe('error'));
  expect(result.current.warning).toContain('NBA');expect(result.current.props?.games).toEqual([]);
 });
 it('keeps successful fixtures visible with an incomplete-coverage warning',async()=>{
  const rows=[{id:88,sport:'basketball' as const,league:'WNBA',homeTeam:'Home',awayTeam:'Away',homeAbbr:'H',awayAbbr:'A',homeScore:1,awayScore:0,status:'live' as const,time:'Q1',homeColor:'',awayColor:'',kickoffAt:'2026-01-02T12:00:00Z'}];
  vi.mocked(fetchSportCenterDay).mockRejectedValue(new SportCenterDayPartialError(rows,['NBA']));
  const {result}=renderHook(()=>useSportCenterData('basketball','2026-1-2'));
  await waitFor(()=>expect(result.current.source).toBe('live'));
  expect(result.current.props?.games).toHaveLength(1);expect(result.current.warning).toContain('Incomplete schedule');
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
