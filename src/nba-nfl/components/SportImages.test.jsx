import React from 'react';
import {afterEach,describe,expect,it} from 'vitest';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {SportImage} from './SportImages';
import BasketballPage from '../BasketballPage';
afterEach(cleanup);
describe('dashboard crests and portraits',()=>{
 it('shows an ESPN PNG headshot and retains its fixed-size monogram fallback on error',()=>{
  render(<SportImage className="sh-pcard-avatar" src="https://a.espncdn.com/i/headshots/nba/players/full/3945274.png" label="Luka portrait" fallback="LD"/>);
  const photo=screen.getByRole('img',{name:'Luka portrait'});
  expect(photo.getAttribute('src')).toContain('.png');
  fireEvent.error(photo);
  expect(screen.getByText('LD')).toBeTruthy();
  expect(document.querySelector('.sh-pcard-avatar')).toBeTruthy();
 });
 it('recovers when a previously failed image is replaced by a new URL',()=>{
  const {rerender}=render(<SportImage src="bad.png" fallback="AB" label="Portrait"/>);
  fireEvent.error(screen.getByRole('img'));
  rerender(<SportImage src="new.png" fallback="AB" label="Portrait"/>);
  expect(screen.getByRole('img').getAttribute('src')).toBe('new.png');
 });
 it('adds continent badge controls that drive the existing region filter',()=>{
  render(<BasketballPage/>);
  const nav=screen.getByRole('navigation',{name:'Filter by continent'});
  fireEvent.click(within(nav).getByRole('button',{name:'Africa'}));
  expect(screen.getByRole('combobox',{name:'Filter region'}).value).toBe('Africa');
  expect(document.querySelectorAll('.sh-game').length).toBeGreaterThan(0);
 });
 it('renders NBA league artwork without changing the league button accessible name',()=>{
  render(<BasketballPage/>);
  const button=screen.getByRole('button',{name:'NBA'});
  expect(within(button).getByRole('img',{name:'NBA crest'})).toBeTruthy();
  fireEvent.error(within(button).getByRole('img'));
  expect(within(button).getAllByText('NBA').length).toBeGreaterThan(0);
 });
});
