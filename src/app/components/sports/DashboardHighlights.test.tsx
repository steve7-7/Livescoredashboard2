import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import DashboardHighlights from './DashboardHighlights';
import { fetchLatestHighlights } from '@/app/services/latestHighlights';
import { fetchEspnVideoHighlights, fetchEspnClipVideos, type EspnVideoHighlight } from '@/app/services/espnVideos';

vi.mock('@/app/services/latestHighlights', () => ({ fetchLatestHighlights: vi.fn() }));
vi.mock('@/app/services/espnVideos', () => ({
  fetchEspnVideoHighlights: vi.fn(),
  fetchEspnClipVideos: vi.fn(),
}));

const listMock = vi.mocked(fetchLatestHighlights);
const fallbackMock = vi.mocked(fetchEspnVideoHighlights);
const clipFetchMock = vi.mocked(fetchEspnClipVideos);

afterEach(() => {
  cleanup();
  listMock.mockReset();
  fallbackMock.mockReset();
  clipFetchMock.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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
    clipApiHref: `https://content.core.api.espn.com/v1/video/clips/${i}`,
    ...over,
  };
}

function renderSection() {
  return render(<MemoryRouter><DashboardHighlights /></MemoryRouter>);
}
function showClips(clips: EspnVideoHighlight[], source: 'espn' | 'cached' = 'espn') {
  listMock.mockResolvedValue({ highlights: clips, source });
}

describe('DashboardHighlights', () => {
  it('shows a featured placeholder and four smaller placeholders while the API loads', () => {
    listMock.mockReturnValue(new Promise(() => {}));
    renderSection();
    expect(screen.getAllByTestId('highlight-skeleton')).toHaveLength(5);
    expect(listMock).toHaveBeenCalledWith(expect.any(AbortSignal));
  });

  it('shows a featured video and lets smaller clips use full width on narrow phones', async () => {
    showClips(Array.from({ length: 7 }, (_, i) => clip(i)));
    renderSection();
    await waitFor(() => expect(screen.getByTestId('highlight-card-v0')).toBeTruthy());
    expect(screen.getByText('Featured video')).toBeTruthy();
    const featured = screen.getByTestId('highlight-card-v0');
    expect(featured.textContent).toContain('Play featured clip');
    expect(featured.querySelector('img')?.getAttribute('src')).toBe('https://a.espncdn.com/photo/clip-0.jpg');
    expect(screen.getAllByTestId(/highlight-card-/)).toHaveLength(5);
    const grid = screen.getByLabelText('More highlight clips');
    expect(grid.children).toHaveLength(4);
    expect(grid.className).toContain('grid-cols-1');
    expect(grid.className).toContain('min-[400px]:grid-cols-2');
    expect(grid.className).toContain('lg:grid-cols-4');
    expect(screen.getByTestId('highlight-card-v1').textContent).toContain('Chelsea vs Arsenal');
    expect(fallbackMock).not.toHaveBeenCalled();
  });

  it('plays a clip in the modal on click', async () => {
    clipFetchMock.mockResolvedValue([
      { title: 'Palmer stunner', url: 'https://espnmedia-cdn.akamaized.net/espn/media/clip-1.mp4' },
    ]);
    showClips([clip(1)]);
    renderSection();
    fireEvent.click(await screen.findByTestId('highlight-card-v1'));
    await waitFor(() => expect(screen.getByTestId('clip-player').querySelector('video')).toBeTruthy());
    const video = screen.getByTestId('clip-player').querySelector('video')!;
    expect(video.getAttribute('src')).toBe('https://espnmedia-cdn.akamaized.net/espn/media/clip-1.mp4');
    expect(video.hasAttribute('controls')).toBe(true);
    expect(screen.getByTestId('clip-player').textContent).toContain('Clip hosted by ESPN');
  });

  it('lazily autoplays a muted hover preview and stops when the pointer leaves', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    clipFetchMock.mockResolvedValue([
      { title: 'Palmer stunner', url: 'https://espnmedia-cdn.akamaized.net/a/b.mp4' },
    ]);
    showClips([clip(1)]);
    renderSection();
    const card = await screen.findByTestId('highlight-card-v1');
    expect(card.querySelector('video')).toBeNull();
    expect(clipFetchMock).not.toHaveBeenCalled();

    fireEvent.pointerEnter(card, { pointerType: 'mouse' });
    const preview = await screen.findByTestId('hover-preview-v1');
    expect((preview as HTMLVideoElement).muted).toBe(true);
    expect(preview.hasAttribute('loop')).toBe(true);
    expect(preview.hasAttribute('controls')).toBe(false);
    await waitFor(() => expect(play).toHaveBeenCalled());

    fireEvent.pointerLeave(card, { pointerType: 'mouse' });
    expect(screen.queryByTestId('hover-preview-v1')).toBeNull();
    expect(pause).toHaveBeenCalled();
  });

  it('never preloads preview media for touch pointers or missing media', async () => {
    clipFetchMock.mockResolvedValue([]);
    showClips([clip(3)]);
    renderSection();
    const card = await screen.findByTestId('highlight-card-v3');
    fireEvent.pointerEnter(card, { pointerType: 'touch' });
    expect(clipFetchMock).not.toHaveBeenCalled();
    expect(card.querySelector('video')).toBeNull();
    // Hovering an unpublished clip keeps the provider thumbnail instead.
    fireEvent.pointerEnter(card, { pointerType: 'mouse' });
    await waitFor(() => expect(clipFetchMock).toHaveBeenCalled());
    expect(card.querySelector('img')).toBeTruthy();
    expect(card.querySelector('video')).toBeNull();
  });

  it('offers the real ESPN clip page when a stream is unavailable', async () => {
    clipFetchMock.mockResolvedValue([]);
    showClips([clip(4)]);
    renderSection();
    fireEvent.click(await screen.findByTestId('highlight-card-v4'));
    await waitFor(() => expect(screen.getByTestId('clip-player').textContent).toContain("ESPN hasn't published a playable file"));
    const out = screen.getByTestId('clip-player').querySelector('a')!;
    expect(out.getAttribute('href')).toBe('https://www.espn.com/video/clip/_/id/4');
    expect(out.getAttribute('target')).toBe('_blank');
  });

  it('handles a media load error and allows closing with Escape', async () => {
    clipFetchMock.mockResolvedValue([{ title: 't', url: 'https://cdn.example/x.mp4' }]);
    showClips([clip(5)]);
    renderSection();
    fireEvent.click(await screen.findByTestId('highlight-card-v5'));
    const player = await screen.findByTestId('clip-player');
    await waitFor(() => expect(player.querySelector('video')).toBeTruthy());
    fireEvent.error(player.querySelector('video')!);
    expect(player.textContent).toContain('The video refused to play here');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('clip-player')).toBeNull();
  });

  it('shows only published clips, including the case of fewer than five', async () => {
    showClips([clip(1), clip(2)]);
    renderSection();
    await screen.findByTestId('highlight-card-v1');
    expect(screen.getAllByTestId(/highlight-card-/)).toHaveLength(2);
    expect(screen.getByLabelText('More highlight clips').children).toHaveLength(1);
  });

  it('labels cached provider data and has honest empty and retry states', async () => {
    showClips([], 'cached');
    renderSection();
    expect(await screen.findByText(/No clips right now/)).toBeTruthy();
    expect(screen.getByText(/Recently cached ESPN clips/)).toBeTruthy();
    expect(screen.queryAllByTestId(/highlight-card-/)).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('falls back to ESPN directly when the API is unavailable but never invents clips', async () => {
    listMock.mockRejectedValue(new Error('API unavailable'));
    fallbackMock.mockResolvedValue([clip(2)]);
    renderSection();
    await screen.findByTestId('highlight-card-v2');
    expect(fallbackMock).toHaveBeenCalledOnce();
  });

  it('shows a retryable unavailable state when neither provider path works', async () => {
    listMock.mockRejectedValue(new Error('API unavailable'));
    fallbackMock.mockResolvedValue([]);
    renderSection();
    expect(await screen.findByText(/Highlights are unavailable right now/)).toBeTruthy();
    expect(screen.queryAllByTestId(/highlight-card-/)).toHaveLength(0);
  });

  it('keeps the thumbnail fallback and the full highlights link', async () => {
    showClips([clip(3, { image: '' })]);
    renderSection();
    await screen.findByTestId('highlight-card-v3');
    expect(screen.getByTestId('highlight-card-v3').querySelector('img')).toBeNull();
    expect(screen.getByRole('link', { name: /All highlights/ }).getAttribute('href')).toBe('/highlights');
  });
});
