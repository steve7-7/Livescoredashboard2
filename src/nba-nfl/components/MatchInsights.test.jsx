import React from 'react';
import {readFileSync} from 'node:fs';
import {afterEach,describe,expect,it} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import {normalizeSummary} from '../services/espn';
import {normalizeH2H,comparisonNumber} from '../services/summaryH2H';
import {MatchInsights} from './MatchInsights';
const competitors=[{homeAway:'home',team:{id:'1',displayName:'Home',abbreviation:'H'}},{homeAway:'away',team:{id:'2',displayName:'Away',abbreviation:'A'}}];
const payload={header:{competitions:[{competitors}]},predictor:{homeTeam:{id:'1',gameProjection:'60'},awayTeam:{id:'2',gameProjection:'40'}},boxscore:{teams:[{team:{id:'2'},statistics:[{name:'rebounds',label:'Rebounds',displayValue:'10'},{name:'pct',label:'Shooting',displayValue:'40%'}]},{team:{id:'1'},statistics:[{name:'rebounds',label:'Rebounds',displayValue:'30'},{name:'pct',label:'Shooting',displayValue:'60%'}]}]},leaders:[{team:{id:'1'},leaders:[{displayName:'Points',leaders:[{athlete:{id:'99',displayName:'Real Player',headshot:{href:'https://example.test/player.png'}},displayValue:'28'}]}]}]};
afterEach(cleanup);
describe('match H2H reference integration',()=>{
 it('maps teams by ESPN identity rather than boxscore order and preserves units',()=>{
  const data=normalizeH2H(payload,competitors);
  expect(data.comparisons[0]).toEqual({key:'rebounds',label:'Rebounds',left:'30',right:'10'});
  expect(data.comparisons[1].left).toBe('60%');
  expect(data.probabilities).toEqual({home:60,away:40});
 });
 it('exposes summary insights from the existing summary loader',()=>{
  expect(normalizeSummary(payload).h2h.players[0]).toMatchObject({name:'Real Player',metric:'Points',value:'28',side:'home'});
 });
 it('rejects an unrelated predictor or an incomplete probability pair',()=>{
  expect(normalizeH2H({...payload,predictor:{homeTeam:{id:'99',gameProjection:60},awayTeam:{id:'2',gameProjection:40}}},competitors).probabilities).toBeNull();
  expect(normalizeH2H({...payload,predictor:{homeTeam:{id:'1',gameProjection:60}}},competitors).probabilities).toBeNull();
 });
 it('rejects out of range or inconsistent probabilities rather than renormalizing them',()=>{
  expect(normalizeH2H({...payload,predictor:{homeTeam:{id:'1',gameProjection:200},awayTeam:{id:'2',gameProjection:-100}}},competitors).probabilities).toBeNull();
  expect(normalizeH2H({...payload,predictor:{homeTeam:{id:'1',gameProjection:30},awayTeam:{id:'2',gameProjection:30}}},competitors).probabilities).toBeNull();
 });
 it('does not turn ratios, clock strings, or absent values into fake scalar metrics',()=>{
  expect(comparisonNumber('23-45')).toBeNull();expect(comparisonNumber('24:15')).toBeNull();expect(comparisonNumber(null)).toBeNull();expect(comparisonNumber('60%')).toBe(60);
 });
 it('renders data-proportional bars and two actual probability gauges without a fabricated Draw',()=>{
  const summary=normalizeSummary(payload);
  const {container}=render(<MatchInsights summary={summary} teams={{home:{code:'H'},away:{code:'A'}}}/>);
  expect(container.querySelector('.sh-h2h-bar i').style.width).toBe('75%');
  expect(container.querySelectorAll('.sh-h2h-gauge')).toHaveLength(2);
  expect(screen.getByText('60.0%')).toBeTruthy();expect(screen.queryByText('DRAW')).toBeNull();
  expect(screen.getByRole('img',{name:'Real Player portrait'}).getAttribute('src')).toContain('player.png');
  expect(screen.queryByText('RTG')).toBeNull();
 });
 it('uses honest empty states for every unsupported panel',()=>{
  render(<MatchInsights summary={null} teams={{}}/>);
  expect(screen.getByText(/complete two-team probability/)).toBeTruthy();
  expect(screen.getByText(/not published team comparison/)).toBeTruthy();
  expect(screen.getByText(/No match player leaders/)).toBeTruthy();
 });
 it('scopes the supplied glass treatment without injecting global Tailwind directives or palette literals',()=>{
  const css=readFileSync('src/nba-nfl/match-h2h.css','utf8');
  expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|@tailwind|\bbody\s*\{/i);
  expect(css).toContain('backdrop-filter:blur(20px)');
  expect(css).toContain('@media(max-width:34rem)');
 });
});
