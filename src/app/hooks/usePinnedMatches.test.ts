import { act, renderHook, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { pinnedMatchKey, usePinnedMatches } from './usePinnedMatches';
import type { LiveMatch } from '@/app/data/sportsData';

const fixture = (id: number): LiveMatch => ({ id, sport: 'soccer', league: 'Premier League',
  homeTeam: `Home ${id}`, awayTeam: `Away ${id}`, homeScore: 1, awayScore: 0, status: 'live',
  time: "20'", homeColor: '#fff', awayColor: '#000', homeAbbr: 'H', awayAbbr: 'A' });
afterEach(cleanup);

describe('temporary match pins', () => {
  it('caps at four even when toggled in one batch, then permits replacement', () => {
    const { result } = renderHook(usePinnedMatches);
    act(() => { for (let id = 1; id <= 6; id++) result.current.toggle(fixture(id)); });
    expect(result.current.pins).toHaveLength(4);
    expect(result.current.pins[0]).not.toHaveProperty('homeScore');
    act(() => result.current.toggle(fixture(1)));
    act(() => result.current.toggle(fixture(6)));
    expect(result.current.pins.map((pin) => pin.homeTeam)).toEqual(['Home 2', 'Home 3', 'Home 4', 'Home 6']);
    act(() => result.current.clear());
    expect(result.current.pins).toHaveLength(0);
  });

  it('separates demo identities and different fixtures with colliding ids', () => {
    const match = fixture(1);
    expect(pinnedMatchKey(match, 'fallback-demo')).not.toBe(pinnedMatchKey(match, 'api-live'));
    expect(pinnedMatchKey(match, 'cache')).toBe(pinnedMatchKey(match, 'api-live'));
    expect(pinnedMatchKey(match)).not.toBe(pinnedMatchKey({ ...match, sport: 'basketball' }));
    expect(pinnedMatchKey(match)).not.toBe(pinnedMatchKey({ ...match, homeTeam: 'Other team' }));
  });
});
