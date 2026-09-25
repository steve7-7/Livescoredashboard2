import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { fetchTransferStories, type TransferStory } from '../services/espnTransfers';
import { TransfersPage } from './TransfersPage';

vi.mock('../services/espnTransfers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/espnTransfers')>()),
  fetchTransferStories: vi.fn(),
}));

const fetchStoriesMock = vi.mocked(fetchTransferStories);
const arsenal: TransferStory = {
  id: 'story-1', headline: 'Arsenal agree deal for striker', summary: 'A move is under discussion',
  link: 'https://www.espn.com/soccer/story/1', league: 'Premier League', timeLabel: '1h ago',
};
const barcelona: TransferStory = {
  id: 'story-2', headline: 'Barcelona loan update', summary: 'The midfielder could move',
  link: 'https://www.espn.com/soccer/story/2', league: 'La Liga', timeLabel: '3h ago',
};

function renderPage() {
  return render(<MemoryRouter><TransfersPage /></MemoryRouter>);
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('TransfersPage', () => {
  it('shows ESPN headlines with original links and filters by search and league', async () => {
    fetchStoriesMock.mockResolvedValue([arsenal, barcelona]);
    renderPage();

    expect(await screen.findByText(arsenal.headline)).toBeTruthy();
    expect(fetchStoriesMock).toHaveBeenCalledWith(24);
    expect(screen.getByText(barcelona.headline)).toBeTruthy();
    expect(screen.getByText(/not a verified list of completed transactions/i)).toBeTruthy();
    const links = screen.getAllByRole('link', { name: /Read on ESPN/i });
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toBe(arsenal.link);
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');

    fireEvent.change(screen.getByRole('combobox', { name: 'League' }), { target: { value: 'La Liga' } });
    expect(screen.queryByText(arsenal.headline)).toBeNull();
    expect(screen.getByText(barcelona.headline)).toBeTruthy();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search stories' }), { target: { value: 'unknown player' } });
    expect(screen.getByText('No stories match your filters')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText(arsenal.headline)).toBeTruthy();
    expect(screen.getByText(barcelona.headline)).toBeTruthy();
  });

  it('explains empty feeds without claiming a deal is confirmed, and can retry', async () => {
    fetchStoriesMock.mockResolvedValueOnce([]).mockResolvedValueOnce([arsenal]);
    renderPage();

    expect(await screen.findByText('No transfer stories available')).toBeTruthy();
    expect(screen.getByText(/may be unavailable/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh stories' }));
    expect(await screen.findByText(arsenal.headline)).toBeTruthy();
    expect(fetchStoriesMock).toHaveBeenCalledTimes(2);
  });

  it('drops unsafe links and resets a league filter when refreshed stories no longer have that league', async () => {
    fetchStoriesMock.mockResolvedValueOnce([barcelona]).mockResolvedValueOnce([
      { ...arsenal, link: 'javascript:alert(1)' },
    ]);
    renderPage();
    expect(await screen.findByText(barcelona.headline)).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'League' }), { target: { value: 'La Liga' } });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh stories' }));

    expect(await screen.findByText(arsenal.headline)).toBeTruthy();
    await waitFor(() => expect((screen.getByRole('combobox', { name: 'League' }) as HTMLSelectElement).value).toBe('all'));
    expect(screen.queryByRole('link', { name: /Read on ESPN/i })).toBeNull();
  });
});
