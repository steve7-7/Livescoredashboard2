import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import DashboardHighlights from './DashboardHighlights';
import { fetchEspnVideoHighlights, type EspnVideoHighlight } from '@/app/services/espnVideos';

vi.mock('@/app/services/espnVideos', () => ({
  fetchEspnVideoHighlights: vi.fn(),
}));

const fetchMock = vi.mocked(fetchEspnVideoHighlights);

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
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
    expect(screen.getAllByTestId('highlight-skeleton')).toHaveLength(3);
  });

  it('renders one ESPN card per clip, linking out honestly', async () => {
    fetchMock.mockResolvedValue([clip(1), clip(2)]);
    renderStrip();
    await waitFor(() => expect(screen.queryByTestId('highlight-card-v1')).toBeTruthy());
    const card = screen.getByTestId('highlight-card-v1');
    expect(card.getAttribute('href')).toBe('https://www.espn.com/video/clip/_/id/1');
    expect(card.getAttribute('target')).toBe('_blank');
    expect(card.getAttribute('rel')).toContain('noopener');
    expect(card.textContent).toContain('Palmer stunner settles Derby (1)');
    expect(card.textContent).toContain('Premier League');
    expect(card.textContent).toContain('Chelsea vs Arsenal');
    expect(card.textContent).toContain('Watch on ESPN');
    expect(card.querySelector('img')?.getAttribute('src')).toBe(
      'https://a.espncdn.com/photo/clip-1.jpg'
    );
  });

  it('caps the strip at six clips', async () => {
    fetchMock.mockResolvedValue(Array.from({ length: 8 }, (_, i) => clip(i)));
    renderStrip();
    await waitFor(() => expect(screen.queryByTestId('highlight-card-v0')).toBeTruthy());
    expect(
      document.querySelectorAll('[data-testid^="highlight-card-"]')
    ).toHaveLength(6);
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
