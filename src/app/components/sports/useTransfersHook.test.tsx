import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchTransferStories, type TransferStory } from '@/app/services/espnTransfers';
import { useTransfers } from './useTransfersHook';

vi.mock('@/app/services/espnTransfers', () => ({ fetchTransferStories: vi.fn() }));
const fetchStoriesMock = vi.mocked(fetchTransferStories);
const latest: TransferStory = { id: 'new', headline: 'Player joins Madrid', summary: '', timeLabel: 'now' };
const older: TransferStory = { id: 'old', headline: 'Old report', summary: '', timeLabel: 'yesterday' };

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('useTransfers', () => {
  it('honours the requested limit and discards an old response after a refresh', async () => {
    let finishFirst!: (stories: TransferStory[]) => void;
    fetchStoriesMock
      .mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }))
      .mockResolvedValueOnce([latest]);

    const { result } = renderHook(() => useTransfers(24));
    expect(fetchStoriesMock).toHaveBeenCalledWith(24);
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.stories).toEqual([latest]));
    await act(async () => { finishFirst([older]); await Promise.resolve(); });
    expect(result.current.stories).toEqual([latest]);
    expect(result.current.loading).toBe(false);
  });

  it('shows an honest empty state if the service rejects', async () => {
    fetchStoriesMock.mockRejectedValueOnce(new Error('network down'));
    const { result } = renderHook(() => useTransfers());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.stories).toEqual([]);
    expect(result.current.source).toBe('empty');
  });
});
