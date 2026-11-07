import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import StoredJackpotBoard from './StoredJackpotBoard';
import {loadPublishedJackpots} from '../../services/jackpotSnapshots';
vi.mock('../../services/jackpotSnapshots',()=>({loadPublishedJackpots:vi.fn()}));
const load=vi.mocked(loadPublishedJackpots);
afterEach(()=>{cleanup();vi.unstubAllEnvs();vi.clearAllMocks();});
it('does not mount or fetch when the feature is disabled',()=>{
 vi.stubEnv('VITE_ENABLE_JACKPOT_SNAPSHOTS','false');const {container}=render(<StoredJackpotBoard/>);expect(container.textContent).toBe('');expect(load).not.toHaveBeenCalled();
});
it('switches operator stored reads and shows honest empty/error states',async()=>{
 vi.stubEnv('VITE_ENABLE_JACKPOT_SNAPSHOTS','true');load.mockResolvedValue([]);render(<StoredJackpotBoard/>);
 await screen.findByText('No verified SportPesa jackpot snapshot has been published yet.');
 load.mockRejectedValue(Error('offline'));fireEvent.click(screen.getByRole('button',{name:'Betika'}));await screen.findByText(/Saved Betika jackpots are unavailable/);
 expect(load).toHaveBeenCalledTimes(2);expect(load.mock.calls.map(call=>call[0])).toEqual(['sportpesa','betika']);expect(screen.getByRole('button',{name:'Betika'}).getAttribute('aria-pressed')).toBe('true');
});
it('preserves real publication order and count, and labels old closed snapshots without fabricated prices',async()=>{
 vi.stubEnv('VITE_ENABLE_JACKPOT_SNAPSHOTS','true');load.mockResolvedValue([{version:1,source:'soccer-jackpots-api1',operator:'sportpesa',providerCategoryId:'test-category',providerJackpotId:'test-id',title:'Saved test edition',capturedAt:'2020-01-01T12:00:00Z',closesAt:'2020-01-02T12:00:00Z',legs:[{number:1,fixtureId:'late-first',homeTeam:'Home First',awayTeam:'Away First',kickoffAt:'2020-01-02T14:00:00Z',market:'1X2',options:[{label:'1',openingOdds:null},{label:'X',openingOdds:3.2}]},{number:2,fixtureId:'early-second',homeTeam:'Home Second',awayTeam:'Away Second',kickoffAt:'2020-01-02T13:00:00Z',market:'GG/NG',options:[{label:'GG',openingOdds:2},{label:'NG',openingOdds:2}]}]}]);
 render(<StoredJackpotBoard/>);await screen.findByText('Saved test edition');await waitFor(()=>expect(screen.getAllByRole('listitem')).toHaveLength(2));
 expect(screen.getAllByRole('listitem')[0].textContent).toContain('Home First');expect(screen.getByText(/Opening price unavailable/)).toBeTruthy();expect(screen.getByText(/Closed — archive only/)).toBeTruthy();expect(screen.getByText(/over 24 hours old/)).toBeTruthy();expect(document.body.textContent).toContain('not an official bookmaker service');
 load.mockImplementation(()=>new Promise(()=>{}));fireEvent.click(screen.getByRole('button',{name:'Betika'}));expect(screen.queryByText('Saved test edition')).toBeNull();await screen.findByText('Loading saved Betika jackpots…');
});

it('shows both saved-data tabs by default without requiring a published snapshot',async()=>{
 vi.stubEnv('VITE_ENABLE_JACKPOT_SNAPSHOTS',undefined);load.mockResolvedValue([]);render(<StoredJackpotBoard/>);
 expect(screen.getByRole('button',{name:'SportPesa'})).toBeTruthy();expect(screen.getByRole('button',{name:'Betika'})).toBeTruthy();
 await screen.findByText('No verified SportPesa jackpot snapshot has been published yet.');
});
