import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { fetchTransferStories } from '@/app/services/espnTransfers';
import TransfersFeed from './TransfersFeed';

vi.mock('@/app/services/espnTransfers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/app/services/espnTransfers')>()),
  fetchTransferStories: vi.fn(),
}));

const fetchStoriesMock = vi.mocked(fetchTransferStories);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('TransfersFeed', () => {
  it('renders ESPN transfer stories with links out', async () => {
    fetchStoriesMock.mockResolvedValue([
      {
        id: 'espn-transfer-1',
        headline: 'Chelsea sign £60m forward',
        summary: 'Done deal confirmed on deadline day',
        image: 'https://img/1.jpg',
        link: 'https://www.espn.com/story/1',
        timeLabel: '2h ago',
        league: 'Premier League',
      },
    ]);
    render(<MemoryRouter><TransfersFeed /></MemoryRouter>);

    expect(await screen.findByText('Chelsea sign £60m forward')).toBeTruthy();
    expect(screen.getByText('ESPN news')).toBeTruthy();
    expect(screen.getByRole('link', { name: /View all transfers/i }).getAttribute('href')).toBe('/transfers');
    const link = screen.getByRole('link', { name: /Read on ESPN/i });
    expect(link.getAttribute('href')).toBe('https://www.espn.com/story/1');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('shows an honest empty state when the wire is quiet', async () => {
    fetchStoriesMock.mockResolvedValue([]);
    render(<MemoryRouter><TransfersFeed /></MemoryRouter>);

    expect(await screen.findByText('No transfer stories right now')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Read on ESPN/i })).toBeNull();
  });
});
