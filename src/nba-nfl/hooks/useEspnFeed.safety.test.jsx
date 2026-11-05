import {act,cleanup,renderHook,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {useEspnFeed} from './useEspnFeed';
import {fetchBasketballSnapshot,loadLeaders} from '../services/espn';
vi.mock('../services/espn',()=>({fetchBasketballSnapshot:vi.fn(),loadLeaders:vi.fn(),isEspnDisabled:()=>false,SNAPSHOT_FETCHERS:{basketball:(...args)=>fetchBasketballSnapshot(...args)}}));
beforeEach(()=>{vi.mocked(loadLeaders).mockResolvedValue([]);});
afterEach(()=>{cleanup();vi.resetAllMocks();});
describe('uploaded hub feed lifecycle',()=>{
 it('does not show sample matches while loading and keeps healthy empties empty',async()=>{
  vi.mocked(fetchBasketballSnapshot).mockResolvedValue({games:[],standings:[],meta:{}});
  const {result}=renderHook(()=>useEspnFeed({fallbackDemo:false}));
  expect(result.current.games).toEqual([]);
  await waitFor(()=>expect(result.current.source).toBe('espn'));
  expect(result.current.games).toEqual([]);
 });
 it('exposes a retry and recovers after failure',async()=>{
  vi.mocked(fetchBasketballSnapshot).mockRejectedValueOnce(Error('offline')).mockResolvedValue({games:[],meta:{}});
  const {result}=renderHook(()=>useEspnFeed({fallbackDemo:false}));
  await waitFor(()=>expect(result.current.status).toBe('offline'));
  act(()=>result.current.refresh());
  await waitFor(()=>expect(result.current.status).toBe('live'));
  expect(fetchBasketballSnapshot.mock.calls.at(-1)[0].force).toBe(true);
 });
 it('does not leak last date scores into a new request',async()=>{
  let resolve;
  vi.mocked(fetchBasketballSnapshot).mockResolvedValueOnce({games:[{id:'old',status:'LIVE'}],meta:{}}).mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
  const {result,rerender}=renderHook(({date})=>useEspnFeed({date,fallbackDemo:false}),{initialProps:{date:'20261105'}});
  await waitFor(()=>expect(result.current.games).toHaveLength(1));
  rerender({date:'20261106'});
  expect(result.current.games).toHaveLength(0);
  await act(async()=>resolve({games:[],meta:{}}));
  expect(result.current.games).toHaveLength(0);
 });
 it('does not fetch when explicit props control the page',()=>{
  renderHook(()=>useEspnFeed({enabled:false,fallbackDemo:false}));
  expect(fetchBasketballSnapshot).not.toHaveBeenCalled();
 });
});
