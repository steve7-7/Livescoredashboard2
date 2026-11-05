import React from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {FeaturedVideo,findFeaturedBroadcast} from './FeaturedVideo';
import {loadBroadcastListing,loadBroadcastDetail} from '../../app/services/sportSrcStreams';
vi.mock('../../app/services/sportSrcStreams',()=>({loadBroadcastListing:vi.fn(),loadBroadcastDetail:vi.fn()}));
const game={id:'espn-1',home:'Boston Celtics',away:'New York Knicks',kickoffAt:'2026-11-05T18:00:00Z'};
const match={id:'sportsrc-20',kind:'fixture',source:'v1',sport:'basketball',homeTeam:game.home,awayTeam:game.away,startsAt:Date.parse(game.kickoffAt)};
const feeds=[{id:'one',language:'English',embedUrl:'https://example.test/player1'},{id:'two',language:'Spanish',embedUrl:'https://example.test/player2'}];
beforeEach(()=>{vi.clearAllMocks();loadBroadcastListing.mockResolvedValue({matches:[match]});loadBroadcastDetail.mockResolvedValue({feeds});});
afterEach(cleanup);
describe('in-card SportSRC video',()=>{
 it('loads nothing and embeds nothing before the visitor clicks',()=>{
  render(<FeaturedVideo game={game}/>);
  expect(loadBroadcastListing).not.toHaveBeenCalled();
  expect(document.querySelector('iframe')).toBeNull();
 });
 it('uses the matching provider identity, not the ESPN id, and supports feed switching and closing',async()=>{
  render(<FeaturedVideo game={game}/>);
  fireEvent.click(screen.getByRole('button',{name:/Watch video/}));
  await screen.findByTitle(/Boston Celtics v New York Knicks — English/);
  expect(loadBroadcastDetail).toHaveBeenCalledWith(match);
  expect(document.querySelector('iframe').getAttribute('allow')).toContain('fullscreen');
  fireEvent.change(screen.getByRole('combobox',{name:'Video feed'}),{target:{value:'1'}});
  expect(document.querySelector('iframe').getAttribute('src')).toBe(feeds[1].embedUrl);
  fireEvent.click(screen.getByRole('button',{name:'Back to scores'}));
  expect(document.querySelector('iframe')).toBeNull();
 });
 it('does not attach a stream to the wrong teams or another day',()=>{
  expect(findFeaturedBroadcast(game,[{...match,awayTeam:'Other Team'}],'basketball')).toBeNull();
  expect(findFeaturedBroadcast(game,[{...match,startsAt:match.startsAt+86400000}],'basketball')).toBeNull();
  expect(findFeaturedBroadcast(game,[match,match],'basketball')).toBeNull();
 });
 it('requires a verified kickoff and does not issue a provider request for sample fixtures without one',async()=>{
  render(<FeaturedVideo game={{...game,kickoffAt:undefined}}/>);
  fireEvent.click(screen.getByRole('button',{name:/Watch video/}));
  await screen.findByText('No verified broadcast is linked to this fixture.');
  expect(loadBroadcastListing).not.toHaveBeenCalled();
 });
 it('keeps an honest unavailable state when no matching listing exists',async()=>{
  loadBroadcastListing.mockResolvedValue({matches:[]});
  render(<FeaturedVideo game={game}/>);
  fireEvent.click(screen.getByRole('button',{name:/Watch video/}));
  await screen.findByText('No matching live broadcast is available for this fixture.');
  expect(loadBroadcastDetail).not.toHaveBeenCalled();
 });
 it('discards non-HTTPS feeds and offers retry for provider errors',async()=>{
  loadBroadcastDetail.mockResolvedValueOnce({feeds:[{embedUrl:'javascript:alert(1)'}]}).mockResolvedValueOnce({feeds});
  render(<FeaturedVideo game={game}/>);
  fireEvent.click(screen.getByRole('button',{name:/Watch video/}));
  fireEvent.click(await screen.findByRole('button',{name:'Try again'}));
  await screen.findByTitle(/English/);
  expect(document.querySelector('iframe').getAttribute('src')).toBe(feeds[0].embedUrl);
 });
 it('does not reopen the player after the visitor cancels a pending lookup',async()=>{
  let finish;loadBroadcastListing.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  render(<FeaturedVideo game={game}/>);
  fireEvent.click(screen.getByRole('button',{name:/Watch video/}));
  await waitFor(()=>expect(loadBroadcastListing).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
  finish({matches:[match]});
  await waitFor(()=>expect(screen.getByRole('button',{name:/Watch video/})).toBeTruthy());
  expect(document.querySelector('iframe')).toBeNull();
 });
});
