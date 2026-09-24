import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { useEspnSummary } from './useEspnSummary';
import { fetchEspnSummary, resolveEspnEvent } from '@/app/services/espnSummary';
import type { EspnSummary } from '@/app/services/espnSummary';

vi.mock('@/app/services/espnSummary', () => ({
  fetchEspnSummary: vi.fn(),
  resolveEspnEvent: vi.fn(),
}));

const scheduled = {
  id: 1001, homeTeam: 'Alpha', awayTeam: 'Bravo', status: 'scheduled',
  kickoffAt: '2026-09-25T17:00:00Z',
};

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(cleanup);

describe('useEspnSummary refresh', () => {
  it('retries a missing pre-match event against the latest scoreboard', async () => {
    const target = { eventId: 'espn-1001', sportSlug: 'soccer/eng.1' };
    const published = { eventId: 'espn-1001', statusState: 'pre' } as EspnSummary;
    vi.mocked(resolveEspnEvent).mockResolvedValueOnce(null).mockResolvedValueOnce(target);
    vi.mocked(fetchEspnSummary).mockResolvedValue(published);
    const hook = renderHook(() => useEspnSummary(scheduled, { poll: false, resolveScheduled: true }));
    await waitFor(() => expect(hook.result.current.state).toBe('unavailable'));
    expect(hook.result.current.summary).toBeNull();
    await act(async () => { await hook.result.current.refresh(); });
    expect(resolveEspnEvent).toHaveBeenCalledTimes(2);
    expect(resolveEspnEvent).toHaveBeenLastCalledWith({
      homeTeam: 'Alpha', awayTeam: 'Bravo', kickoffAt: scheduled.kickoffAt, force: true,
    });
    expect(fetchEspnSummary).toHaveBeenCalledWith({ ...target, force: true });
    expect(hook.result.current.state).toBe('ready');
    expect(hook.result.current.summary).toBe(published);
  });

  it('re-fetches a known event directly without repeating scoreboard discovery', async () => {
    const target = { eventId: 'espn-1001', sportSlug: 'soccer/eng.1' };
    vi.mocked(fetchEspnSummary).mockResolvedValue({ eventId: 'espn-1001', statusState: 'in' } as EspnSummary);
    const hook = renderHook(() => useEspnSummary({ ...scheduled, espnEventId: target.eventId,
      espnLeagueSlug: target.sportSlug }, { poll: false }));
    await waitFor(() => expect(hook.result.current.state).toBe('ready'));
    await act(async () => { await hook.result.current.refresh(); });
    expect(resolveEspnEvent).not.toHaveBeenCalled();
    expect(fetchEspnSummary).toHaveBeenLastCalledWith({ ...target, force: true });
  });
});
