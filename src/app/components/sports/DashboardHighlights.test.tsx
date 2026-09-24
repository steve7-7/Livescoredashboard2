import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import DashboardHighlights from './DashboardHighlights';
import {
  fetchEspnVideoHighlights,
  fetchEspnClipVideos,
  type EspnVideoHighlight,
} from '@/app/services/espnVideos';

vi.mock('@/app/services/espnVideos', () => ({
  fetchEspnVideoHighlights: vi.fn(),
  fetchEspnClipVideos: vi.fn(),
}));

const fetchMock = vi.mocked(fetchEspnVideoHighlights);
const clipFetchMock = vi.mocked(fetchEspnClipVideos);

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  clipFetchMock.mockReset();
});

function clip(i: number, over: Partial<EspnVideoHighlight> = {}): EspnVideoHighlight {
  return {
    id: `v${i}`,
    title: `Palmer stunner settles Derby (${i})`,
    description: 'Chelsea beat Arsenal 2-1.',
    leagueSlug: 'eng.1',
    leagueLabel: 'Premier League',
    teamLabels: ['Chelsea', 'Arsenal'],
    link: `https://www.espn.com/video/clip/_/id/${i}`,
    image: `https://a.espncdn.com/photo/clip-${i}.jpg`,
    publishedAt: new Date(Date.now() - 45 * 60_000).toISOString(),
    ...over,
  };
}

function renderStrip() {
  return render(
    <MemoryRouter>
      <DashboardHighlights />
    </MemoryRouter>
  );
}

describe('DashboardHighlights', () => {
  it('shows skeletons while the first fetch is in flight', () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    renderStrip();
    expect(screen.getAllByTestId('highlight-skeleton')).toHaveLength(2);
  });

  it('renders one card per clip, ready to play in place', async () => {
    fetchMock.mockResolvedValue([clip(1), clip(2)]);
    renderStrip();
    await waitFor(() => expect(screen.queryByTestId('highlight-card-v1')).toBeTruthy());
    const card = screen.getByTestId('highlight-card-v1');
    expect(card.tagName).toBe('BUTTON');
    expect(card.textContent).toContain('Palmer stunner settles Derby (1)');
    expect(card.textContent).toContain('Premier League');
    expect(card.textContent).toContain('Chelsea vs Arsenal');
    expect(card.textContent).toContain('Play clip here');
    expect(card.querySelector('img')?.getAttribute('src')).toBe(
      'https://a.espncdn.com/photo/clip-1.jpg'
    );
  });

  it('clicking a card resolves the stream and plays it in the modal', async () => {
    clipFetchMock.mockResolvedValue([
      {
        title: 'Palmer stunner',
        url: 'https://espnmedia-cdn.akamaized.net/espn/media/clip-1.mp4',
      },
    ]);
    fetchMock.mockResolvedValue([clip(1)]);
    renderStrip();
    await waitFor(() => expect(screen.queryByTestId('highlight-card-v1')).toBeTruthy());
    fireEvent.click(screen.getByTestId('highlight-card-v1'));
    expect(screen.getByRole('status')).toBeTruthy(); // loading state first
    await waitFor(() => expect(screen.getByTestId('clip-player').querySelector('video')).toBeTruthy());
    const video = screen.getByTestId('clip-player').querySelector('video')!;
    expect(video.getAttribute('src')).toBe('https://espnmedia-cdn.akamaized.net/espn/media/clip-1.mp4');
    expect(video.hasAttribute('controls')).toBe(true);
    // No clip-page round trip needed while the stream works.
    expect(screen.getByTestId('clip-player').textContent).toContain('Clip hosted by ESPN');
  });

  it('falls back to the honest clip-page link when nothing playable exists', async () => {
    clipFetchMock.mockResolvedValue([]);
    fetchMock.mockResolvedValue([clip(4)]);
    renderStrip();
    await waitFor(() => expect(screen.queryByTestId('highlight-card-v4')).toBeTruthy());
    fireEvent.click(screen.getByTestId('highlight-card-v4'));
    await waitFor(() => expect(screen.getByTestId('clip-player')).toBeTruthy());
    expect(screen.getByTestId('clip-player').textContent).toContain(
      "ESPN hasn't published a playable file"
    );
    const out = screen.getByTestId('clip-player').querySelector('a')!;
    expect(out.getAttribute('href')).toBe('https://www.espn.com/video/clip/_/id/4');
    expect(out.getAttribute('target')).toBe('_blank');
    expect(screen.getByTestId('clip-player').querySelector('video')).toBeNull();
  });

  it('a stream that errors mid-load degrades to the fallback, not a dead player', async () => {
    clipFetchMock.mockResolvedValue([{ title: 't', url: 'https://cdn.example/x.mp4' }]);
    fetchMock.mockResolvedValue([clip(5)]);
    renderStrip();
    await waitFor(() => expect(screen.queryByTestId('highlight-card-v5')).toBeTruthy());
    fireEvent.click(screen.getByTestId('highlight-card-v5'));
    const video = await screen.findByTestId('clip-player');
    fireEvent.error(video.querySelector('video')!);
    expect(video.textContent).toContain('The stream refused to play here');
  });

  it('closes on Escape', async () => {
    clipFetchMock.mockResolvedValue([]);
    fetchMock.mockResolvedValue([clip(6)]);
    renderStrip();
    await waitFor(() => expect(screen.queryByTestId('highlight-card-v6')).toBeTruthy());
    fireEvent.click(screen.getByTestId('highlight-card-v6'));
    await waitFor(() => expect(screen.getByTestId('clip-player')).toBeTruthy());
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('clip-player')).toBeNull();
  });

  it('features two clips and links to the full highlights page for the rest', async () => {
    fetchMock.mockResolvedValue(Array.from({ length: 8 }, (_, i) => clip(i)));
    renderStrip();
    await waitFor(() => expect(screen.queryByTestId('highlight-card-v0')).toBeTruthy());
    expect(
      document.querySelectorAll('[data-testid^="highlight-card-"]')
    ).toHaveLength(2);
  });

  it('an empty desk says so — no fabricated cards', async () => {
    fetchMock.mockResolvedValue([]);
    renderStrip();
    await waitFor(() =>
      expect(screen.getByText(/No clips right now/)).toBeTruthy()
    );
    expect(document.querySelectorAll('[data-testid^="highlight-card-"]')).toHaveLength(0);
  });

  it('a clip without a thumbnail keeps the band, not a stock stand-in', async () => {
    fetchMock.mockResolvedValue([clip(3, { image: '' })]);
    renderStrip();
    await waitFor(() => expect(screen.queryByTestId('highlight-card-v3')).toBeTruthy());
    expect(screen.getByTestId('highlight-card-v3').querySelector('img')).toBeNull();
  });

  it('links to the full highlights page', () => {
    fetchMock.mockResolvedValue([]);
    renderStrip();
    const link = screen.getByRole('link', { name: /All highlights/ });
    expect(link.getAttribute('href')).toBe('/highlights');
  });
});
