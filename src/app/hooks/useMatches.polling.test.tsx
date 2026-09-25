import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMatches } from './useMatches';
import { fetchEspnMatches } from '../services/espnMatches';
import type { LiveMatch } from '../data/sportsData';

vi.mock('../services/espnMatches', () => ({ fetchEspnMatches: vi.fn() }));
vi.mock('../services/streamMatches', () => ({
  fetchStreamListingMatches: vi.fn().mockResolvedValue([]),
  mergeStreamListingMatches: (base: unknown[]) => base,
}));
const match = { id: 123, sport: 'basketball', homeTeam: 'Home', awayTeam: 'Away', homeScore: 50, awayScore: 49, status: 'live', time: 'Q2', league: 'NBA' } as LiveMatch;
beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(fetchEspnMatches).mockReset();
  vi.mocked(fetchEspnMatches).mockResolvedValue({ matches: [match], leaguesServed: 1 });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('optional match polling', () => {
  it('refreshes scores without hiding the page and stops after unmount', async () => {
    const { result, unmount } = renderHook(() => useMatches({ pollIntervalMs: 30_000 }));
    await act(async () => {});
    expect(result.current.loading).toBe(false);
    vi.mocked(fetchEspnMatches).mockResolvedValue({ matches: [{ ...match, homeScore: 52 }], leaguesServed: 1 });
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(fetchEspnMatches).toHaveBeenLastCalledWith({ force: true });
    expect(result.current.matches[0].homeScore).toBe(52);
    expect(result.current.loading).toBe(false);
    unmount();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetchEspnMatches).toHaveBeenCalledTimes(2);
  });

  it('retains real scores rather than substituting demo data when a refresh fails', async () => {
    const { result } = renderHook(() => useMatches({ pollIntervalMs: 30_000 }));
    await act(async () => {});
    vi.mocked(fetchEspnMatches).mockResolvedValue({ matches: [], leaguesServed: 0 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 503 })));
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(result.current.matches[0].id).toBe('123');
    expect(result.current.useMockData).toBe(false);
    expect(result.current.error).toBeTruthy();
  });
});
