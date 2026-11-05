import React from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,waitFor} from '@testing-library/react';
import {FeaturedArtwork} from './FeaturedArtwork';
import {loadBroadcastListing} from '../../app/services/sportSrcStreams';
vi.mock('../../app/services/sportSrcStreams',()=>({loadBroadcastListing:vi.fn()}));
const game={id:'1',home:'Boston Celtics',away:'New York Knicks',status:'LIVE',kickoffAt:'2026-11-05T18:00:00Z'};
const match={id:'20',kind:'fixture',source:'v1',sport:'basketball',homeTeam:game.home,awayTeam:game.away,startsAt:Date.parse(game.kickoffAt),poster:'https://example.test/match.jpg'};
beforeEach(()=>{vi.clearAllMocks();loadBroadcastListing.mockResolvedValue({matches:[match]});});
afterEach(cleanup);
describe('live fixture artwork',()=>{
 it('uses only the matched fixture poster as decorative in-card artwork',async()=>{
  const {container}=render(<FeaturedArtwork game={game}/>);
  await waitFor(()=>expect(container.querySelector('img')?.getAttribute('src')).toBe(match.poster));
  expect(container.querySelector('img').alt).toBe('');
  fireEvent.error(container.querySelector('img'));
  expect(container.querySelector('img')).toBeNull();
 });
 it('does not fetch artwork for upcoming or final fixtures',()=>{
  const {rerender,container}=render(<FeaturedArtwork game={{...game,status:'UPCOMING'}}/>);
  rerender(<FeaturedArtwork game={{...game,status:'FINAL'}}/>);
  expect(loadBroadcastListing).not.toHaveBeenCalled();
  expect(container.querySelector('img')).toBeNull();
 });
 it('never shows an unrelated fixture poster',async()=>{
  loadBroadcastListing.mockResolvedValue({matches:[{...match,homeTeam:'Other team'}]});
  const {container}=render(<FeaturedArtwork game={game}/>);
  await waitFor(()=>expect(loadBroadcastListing).toHaveBeenCalled());
  expect(container.querySelector('img')).toBeNull();
 });
 it('removes old artwork immediately when the featured fixture changes',async()=>{
  const {container,rerender}=render(<FeaturedArtwork game={game}/>);
  await waitFor(()=>expect(container.querySelector('img')).not.toBeNull());
  rerender(<FeaturedArtwork game={{...game,id:'2',home:'Other team'}}/>);
  expect(container.querySelector('img')).toBeNull();
 });
 it('leaves the score artwork intact if the provider is unavailable',async()=>{
  loadBroadcastListing.mockRejectedValue(new Error('offline'));
  const {container}=render(<FeaturedArtwork game={game}/>);
  await waitFor(()=>expect(loadBroadcastListing).toHaveBeenCalled());
  expect(container.querySelector('img')).toBeNull();
 });
});
