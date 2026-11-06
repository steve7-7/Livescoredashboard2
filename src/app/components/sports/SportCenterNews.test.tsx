import React from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router';
import {SportCenterNews} from './SportCenterNews';
import {useSportNews} from './useSportNews';
import {articleReaderPath,type NewsArticle} from '@/app/data/sportsData';
vi.mock('./useSportNews',()=>({useSportNews:vi.fn()}));
const hook=vi.mocked(useSportNews),refresh=vi.fn();
const article=(id:number,sport:string):NewsArticle=>({id,sport,title:`${sport} story ${id}`,category:sport,excerpt:'ESPN summary',image:'',author:'ESPN',time:'1h',readTime:'2 min',url:`https://www.espn.com/story/${id}`});
const stories=[article(1,'basketball'),article(2,'football'),article(3,'soccer')];
beforeEach(()=>{vi.clearAllMocks();hook.mockReturnValue({articles:stories,source:'espn-live',loading:false,updatedAt:1,refresh});});
afterEach(cleanup);
const show=(sport:'basketball'|'nfl')=>render(<MemoryRouter><SportCenterNews sport={sport}/></MemoryRouter>);
describe('centre news integration',()=>{
 it.each([['basketball','basketball',1],['nfl','football',2]] as const)('shows only %s news from the shared hook', (sport,key,id)=>{
  show(sport);expect(hook).toHaveBeenCalledWith(key);expect(screen.getByText(`${key} story ${id}`)).toBeTruthy();
  expect(screen.queryByText('soccer story 3')).toBeNull();expect(screen.getAllByRole('link',{name:/^Read/})).toHaveLength(1);
 });
 it('keeps college stories without a sport tag and links the same article reader',()=>{
  const college={...article(4,'basketball'),sport:undefined,leagueCode:'NCAAM',category:"Men's College Basketball"};
  hook.mockReturnValue({articles:[college],source:'espn-live',loading:false,updatedAt:1,refresh});show('basketball');
  expect(screen.getByRole('link',{name:/Read/}).getAttribute('href')).toBe(articleReaderPath(college));
  expect(screen.getByRole('link',{name:/More sports news/}).getAttribute('href')).toBe('/sports-news');
 });
 it('caps cards at six and refreshes via the existing hook',()=>{
  hook.mockReturnValue({articles:Array.from({length:9},(_,i)=>article(i+10,'basketball')),source:'espn-live',loading:false,updatedAt:1,refresh});show('basketball');
  expect(screen.getAllByRole('link',{name:/^Read/})).toHaveLength(6);fireEvent.click(screen.getByRole('button',{name:'Refresh news'}));expect(refresh).toHaveBeenCalledTimes(1);
 });
 it('labels demo fallback instead of claiming it is live',()=>{
  hook.mockReturnValue({articles:stories,source:'fallback-demo',loading:false,updatedAt:null,refresh});show('nfl');expect(screen.getByRole('status').textContent).toContain('Demonstration news');
 });
 it('shows an honest loading/empty state and never substitutes soccer',()=>{
  hook.mockReturnValue({articles:stories,source:'loading',loading:true,updatedAt:null,refresh});const {unmount}=show('nfl');expect(screen.queryByText('football story 2')).toBeNull();unmount();
  hook.mockReturnValue({articles:[stories[2]],source:'espn-live',loading:false,updatedAt:1,refresh});show('nfl');expect(screen.getByText('No NFL headlines are available right now.')).toBeTruthy();
 });
});
