import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import type { TrendingMatch } from '@/app/services/trendingMatchFeed';
import { fetchTrendingMatches } from '@/app/services/trendingMatches';
import TrendingMatchTicker from './TrendingMatchTicker';

vi.mock('@/app/services/trendingMatches', () => ({ fetchTrendingMatches: vi.fn() }));
const api = vi.mocked(fetchTrendingMatches);

const live: TrendingMatch = {
  id: 21, sport: 'soccer', league: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
  homeAbbr: 'ARS', awayAbbr: 'CHE', homeScore: 2, awayScore: 1, status: 'live', time: "67'",
  espnEventId: '21', espnLeagueSlug: 'soccer/eng.1',
};
const fixture: LiveMatch = {
  ...live, homeScore: 2, awayScore: 1, homeColor: '#123456', awayColor: '#abcdef',
  status: 'live',
};
const mount = (props: Partial<React.ComponentProps<typeof TrendingMatchTicker>> = {}) => {
  const onMatchClick = vi.fn();
  const screenRender = render(<MemoryRouter><TrendingMatchTicker onMatchClick={onMatchClick} {...props} /></MemoryRouter>);
  return { onMatchClick, ...screenRender };
};

afterEach(() => { cleanup(); api.mockReset(); vi.restoreAllMocks(); });

describe('homepage trending match ticker', () => {
  it('shows a subtle loading row and cleans up its 30-second poll on unmount', () => {
    api.mockReturnValue(new Promise(() => {}));
    const interval = vi.spyOn(window, 'setInterval');
    const { unmount } = mount();
    expect(screen.getByText(/Checking the latest matches/)).toBeTruthy();
    const ticker = screen.getByRole('heading', { name: 'Match pulse' }).closest('section');
    expect(ticker?.className).toContain('sticky');
    expect(ticker?.className).toContain('top-16');
    expect(ticker?.className).toContain('sm:relative');
    expect(interval).toHaveBeenCalledWith(expect.any(Function), 30_000);
    const signal = api.mock.calls[0][0]!;
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it('fades text in when loading changes to an honest unavailable state', async () => {
    let rejectRequest: (error: Error) => void = () => {};
    api.mockImplementationOnce(() => new Promise((_, reject) => { rejectRequest = reject; }));
    mount();
    const loading = screen.getByText('Checking the latest matches…');
    expect(loading.className).toContain('trending-ticker-text');
    expect(screen.getByRole('heading', { name: 'Match pulse' }).className).toContain('trending-ticker-text');
    await act(async () => { rejectRequest(new Error('503')); });
    const unavailable = await screen.findByText('Match feed unavailable right now.');
    expect(unavailable).not.toBe(loading);
    expect(unavailable.className).toContain('trending-ticker-text');
    expect(screen.getByRole('link', { name: /Open Match Center/ }).className).toContain('trending-ticker-text');
  });

  it('refreshes on a 30-second tick and ignores a late abort from an older request', async () => {
    let rejectOld: (error: Error) => void = () => {};
    api.mockImplementationOnce(() => new Promise((_, reject) => { rejectOld = reject; }));
    api.mockResolvedValueOnce({ matches: [{ ...live, homeScore: 3 }], source: 'espn', selection: 'live' });
    const interval = vi.spyOn(window, 'setInterval');
    mount();
    const firstSignal = api.mock.calls[0][0]!;
    const tick = interval.mock.calls.find((call) => call[1] === 30_000)?.[0] as () => void;
    act(() => tick());
    expect(firstSignal.aborted).toBe(true);
    expect(await screen.findByText('3 : 1')).toBeTruthy();
    await act(async () => { rejectOld(new Error('old request aborted')); });
    await waitFor(() => expect(screen.getByText('3 : 1')).toBeTruthy());
    expect(screen.queryByText('Match feed unavailable right now.')).toBeNull();
  });

  it('renders verified live scores and opens the provider-backed match details', async () => {
    api.mockResolvedValue({ matches: [live], source: 'espn', selection: 'live' });
    const { onMatchClick } = mount();
    expect((await screen.findByRole('heading', { name: 'Trending matches' })).className).toContain('trending-ticker-text');
    expect(screen.getByText('2 : 1').closest('.trending-ticker-text')).toBeTruthy();
    expect(screen.getByText('Live', { exact: true }).className).toContain('trending-ticker-text');
    const card = screen.getByRole('button', { name: /Live match: Arsenal 2 to 1 Chelsea/ });
    expect(card.className).toContain('w-[calc(100vw-2rem)]');
    expect(card.className).toContain('max-w-72');
    fireEvent.click(card);
    expect(onMatchClick).toHaveBeenCalledWith(expect.objectContaining({
      id: 21, status: 'live', homeScore: 2, awayScore: 1,
      espnEventId: '21', espnLeagueSlug: 'soccer/eng.1',
    }));
    expect(screen.getByText(/ranked by score and match time/).className).toContain('trending-ticker-text');
  });

  it('loops overflowing cards without adding duplicate keyboard tab stops', async () => {
    api.mockResolvedValue({ matches: [live, { ...live, id: 22, homeTeam: 'Liverpool' }], source: 'espn', selection: 'live' });
    mount();
    const group = await screen.findByTestId('trending-ticker-group');
    const viewport = screen.getByRole('region', { name: 'Match pulse ticker' });
    expect(screen.queryByTestId('trending-ticker-copy')).toBeNull();
    Object.defineProperty(group, 'scrollWidth', { configurable: true, value: 900 });
    Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 320 });
    fireEvent.resize(window);
    const copy = await screen.findByTestId('trending-ticker-copy');
    expect(screen.getByTestId('trending-ticker-track').className).toContain('trending-ticker-scrolling');
    expect(copy.getAttribute('aria-hidden')).toBe('true');
    expect(copy.querySelector('button')?.tabIndex).toBe(-1);
    expect(group.querySelector('button')?.tabIndex).toBe(0);
  });

  it('fills a wide viewport with repeated real matches so a short feed still scrolls seamlessly', async () => {
    api.mockResolvedValue({ matches: [live], source: 'espn', selection: 'live' });
    mount();
    const group = await screen.findByTestId('trending-ticker-group');
    const viewport = screen.getByRole('region', { name: 'Match pulse ticker' });
    Object.defineProperty(group, 'scrollWidth', { configurable: true, value: 268 });
    Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 1200 });
    fireEvent.resize(window);
    const copy = await screen.findByTestId('trending-ticker-copy');
    expect(screen.getAllByTestId('trending-ticker-extra')).toHaveLength(4);
    expect(copy.querySelectorAll('button')).toHaveLength(5);
    expect(screen.getAllByRole('button', { name: /Live match: Arsenal/ })).toHaveLength(1);
    expect(screen.getByTestId('trending-ticker-track').className).toContain('trending-ticker-scrolling');

    // Resizing back down removes unnecessary repeats but keeps the loop.
    Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 220 });
    fireEvent.resize(window);
    await waitFor(() => expect(screen.queryByTestId('trending-ticker-extra')).toBeNull());
    expect(copy.querySelectorAll('button')).toHaveLength(1);
  });

  it('shows upcoming fixtures as vs with a local kickoff, never as invented 0:0 live scores', async () => {
    const next = { ...live, id: 23, status: 'scheduled' as const, homeScore: null, awayScore: null,
      time: '', kickoffAt: new Date(Date.now() + 3_600_000).toISOString() };
    api.mockResolvedValue({ matches: [next], source: 'espn', selection: 'upcoming' });
    const { onMatchClick } = mount();
    expect(await screen.findByRole('heading', { name: 'Coming up' })).toBeTruthy();
    expect(screen.getByText('vs')).toBeTruthy();
    expect(screen.queryByText('0 : 0')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Upcoming match: Arsenal versus Chelsea/ }));
    expect(onMatchClick).toHaveBeenCalledWith(expect.objectContaining({ status: 'scheduled' }));
  });

  it('labels cached scores and never calls them live', async () => {
    api.mockResolvedValue({ matches: [live], source: 'cached', selection: 'live' });
    mount();
    expect(await screen.findByRole('heading', { name: 'Cached match pulse' })).toBeTruthy();
    expect(screen.getByText('Cached ESPN scores')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Cached match: Arsenal/ })).toBeTruthy();
    expect(screen.queryByText('Live', { exact: true })).toBeNull();
  });

  it('uses the independent verified scoreboard when this API fails, never demo or cached seeds', async () => {
    api.mockRejectedValue(new Error('503'));
    const first = mount({ fallbackMatches: [fixture], fallbackSource: 'espn-live' });
    expect(await screen.findByText('Scoreboard feed')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Live match: Arsenal/ })).toBeTruthy();
    first.unmount();

    mount({ fallbackMatches: [fixture], fallbackSource: 'fallback-demo' });
    await waitFor(() => expect(screen.getByText('Match feed unavailable right now.')).toBeTruthy());
    expect(screen.queryByRole('button', { name: /Live match/ })).toBeNull();
    expect(screen.getByRole('link', { name: /Open Match Center/ }).getAttribute('href')).toBe('/matches');
    cleanup();

    mount({ fallbackMatches: [{ ...fixture, awayScore: NaN }], fallbackSource: 'espn-live' });
    await waitFor(() => expect(screen.getByText('Match feed unavailable right now.')).toBeTruthy());
    expect(screen.queryByText('0 : 0')).toBeNull();
  });

  it('uses a verified backup when the new API returns empty, but keeps quiet days empty', async () => {
    api.mockResolvedValue({ matches: [], source: 'espn', selection: 'empty' });
    const first = mount({ fallbackMatches: [fixture], fallbackSource: 'api-live' });
    expect(await screen.findByText('Scoreboard feed')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Live match: Arsenal/ })).toBeTruthy();
    first.unmount();

    mount();
    expect(await screen.findByText('No verified matches to feature right now.')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Open Match Center/ })).toBeTruthy();
  });
});
