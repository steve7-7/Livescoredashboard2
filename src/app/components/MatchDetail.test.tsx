import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { MatchDetail } from './MatchDetail';
import { useMatches } from '../hooks/useMatches';
import { useEspnSummary } from '../hooks/useEspnSummary';
import { fetchMatchStatistics } from '../services/matchStatistics';
import type { Match } from '../data/mockData';
import type { EspnSummary } from '../services/espnSummary';

vi.mock('../hooks/useMatches', () => ({ useMatches: vi.fn() }));
vi.mock('../hooks/useEspnSummary', () => ({ useEspnSummary: vi.fn() }));
vi.mock('../services/matchStatistics', async (original) => ({
  ...await original<typeof import('../services/matchStatistics')>(), fetchMatchStatistics: vi.fn(),
}));
vi.mock('./EspnMatchSummary', () => ({ EspnMatchSummaryContent: () => <div>ESPN summary</div> }));
vi.mock('./OddsPanel', () => ({ OddsPanel: () => <div>Pre-Match Odds</div> }));
vi.mock('@/utils/seoMeta', () => ({ setPageMeta: vi.fn() }));

const fixture: Match = {
  id: '123', sport: 'basketball', homeTeam: 'A Very Long Home Team Name', awayTeam: 'A Very Long Away Team Name',
  homeScore: 101, awayScore: 102, status: 'live', time: 'Q4', league: 'NBA',
};
const refetch = vi.fn();
function setFeed(match = fixture, overrides = {}) {
  vi.mocked(useMatches).mockReturnValue({ matches: [match], loading: false, error: null, useMockData: false, quotaExceeded: false, refetch, ...overrides });
}
function mount(state?: unknown) {
  return render(<MemoryRouter initialEntries={[{ pathname: '/match/123', state }]}><Routes><Route path="/match/:id" element={<MatchDetail />} /></Routes></MemoryRouter>);
}
beforeEach(() => {
  vi.clearAllMocks();
  setFeed();
  vi.mocked(useEspnSummary).mockReturnValue({ state: 'unavailable', summary: null, error: null, refresh: vi.fn() });
  vi.mocked(fetchMatchStatistics).mockResolvedValue({ success: true, statistics: {} });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('match detail', () => {
  it('opens the selected fixture immediately while the independent feed is loading', async () => {
    setFeed(fixture, { matches: [], loading: true });
    mount({ selectedMatch: { ...fixture, id: 123, status: 'live' }, demo: false });
    expect(screen.getByRole('heading', { name: fixture.homeTeam })).toBeTruthy();
    expect(screen.queryByText('Loading match details...')).toBeNull();
    await screen.findByText('No statistics are available for this match yet.');
  });

  it('keeps the selected real match when it is absent from the separate demo feed', async () => {
    setFeed(fixture, { matches: [], useMockData: true });
    mount({ selectedMatch: { ...fixture, id: 123, status: 'live' }, demo: false });
    expect(screen.getByRole('heading', { name: fixture.homeTeam })).toBeTruthy();
    expect(screen.queryByText(/Demo match/)).toBeNull();
    await screen.findByText('No statistics are available for this match yet.');
  });

  it('does not use a snapshot belonging to another match URL', () => {
    setFeed(fixture, { matches: [] });
    mount({ selectedMatch: { ...fixture, id: 999 } });
    expect(screen.getByRole('heading', { name: 'Match details unavailable' })).toBeTruthy();
  });

  it('uses a mobile stack and bounded desktop columns for long names and large scores', async () => {
    mount();
    await screen.findByText('No statistics are available for this match yet.');
    const team = screen.getByRole('heading', { name: fixture.homeTeam });
    expect(team.className).toContain('break-words');
    expect(team.parentElement?.parentElement?.className).toContain('grid-cols-1');
    expect(team.parentElement?.parentElement?.className).toContain('md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]');
    expect(screen.getByText('101')).toBeTruthy();
    expect(screen.getByText('Venue not available')).toBeTruthy();
    expect(screen.queryByText(/Stadium/)).toBeNull();
  });

  it('does not fabricate statistics for an empty provider response', async () => {
    mount();
    await screen.findByText('No statistics are available for this match yet.');
    expect(screen.queryByText('Rebounds')).toBeNull();
    expect(screen.queryByText('Wickets')).toBeNull();
  });

  it('shows an honest statistics failure instead of sample data', async () => {
    vi.mocked(fetchMatchStatistics).mockResolvedValue({ success: false, statistics: {}, error: 'Provider down' });
    mount();
    await screen.findByText('Statistics are temporarily unavailable. Please try again later.');
    expect(screen.queryByText(/sample stats/i)).toBeNull();
  });

  it('uses the shared ESPN summary for the current score, state and venue', async () => {
    vi.mocked(useEspnSummary).mockReturnValue({ state: 'ready', error: null, refresh: vi.fn(), summary: {
      home: { score: 115 }, away: { score: 118 }, statusState: 'post', statusDetail: 'Final', venue: 'Verified Arena',
    } as EspnSummary });
    mount();
    expect(screen.getByText('115')).toBeTruthy();
    expect(screen.getByText('118')).toBeTruthy();
    expect(screen.getByText('Verified Arena')).toBeTruthy();
    expect(screen.getByText('Full Time · Final')).toBeTruthy();
    await waitFor(() => expect(fetchMatchStatistics).toHaveBeenCalled());
  });

  it('keeps upcoming matches free of stats requests and uses responsive padding', () => {
    setFeed({ ...fixture, status: 'upcoming' });
    mount();
    expect(fetchMatchStatistics).not.toHaveBeenCalled();
    expect(screen.getByText('Match Upcoming').parentElement?.className).toContain('p-5 sm:p-10 lg:p-16');
  });

  it('explains missing feed coverage and offers retry rather than claiming a match does not exist', () => {
    setFeed(fixture, { matches: [] });
    mount();
    expect(screen.getByRole('heading', { name: 'Match details unavailable' })).toBeTruthy();
    expect(screen.getByText(/not in the current feed/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('labels demo matches and does not request live stats for demo ids', () => {
    setFeed(fixture, { useMockData: true });
    mount();
    expect(screen.getByRole('status').textContent).toContain('Demo match');
    expect(fetchMatchStatistics).not.toHaveBeenCalled();
  });

  it('refreshes live statistics every 30 seconds and clears the timer on unmount', async () => {
    vi.useFakeTimers();
    const view = mount();
    await act(async () => {});
    expect(fetchMatchStatistics).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(fetchMatchStatistics).toHaveBeenCalledTimes(2);
    view.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(fetchMatchStatistics).toHaveBeenCalledTimes(2);
  });
});
