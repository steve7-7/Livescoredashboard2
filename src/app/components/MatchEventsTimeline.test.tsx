import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { LiveMatch } from '@/app/data/sportsData';
import { MatchEventsTimeline } from './MatchEventsTimeline';
import { fetchEspnSummary, resolveEspnEvent } from '@/app/services/espnSummary';

vi.mock('@/app/services/espnSummary', () => ({
  fetchEspnSummary: vi.fn(),
  resolveEspnEvent: vi.fn(),
}));

const fetchMock = vi.mocked(fetchEspnSummary);
const resolveMock = vi.mocked(resolveEspnEvent);

function liveMatch(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 401879276,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 1,
    awayScore: 0,
    time: "67'",
    minute: "67'",
    status: 'live',
    kickoffAt: '2026-09-20T16:30:00.000Z',
    homeColor: '#EF0107',
    awayColor: '#034694',
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    espnEventId: '401879276',
    espnLeagueSlug: 'soccer/eng.1',
    ...overrides,
  };
}

function summaryWith(timeline: Array<{ id: string; minute: string; kind: 'goal' | 'yellow' | 'red' | 'substitution' | 'other'; text: string }>) {
  return {
    statusState: 'in',
    timeline: timeline.map((t) => ({ ...t, minuteValue: 0 })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe('MatchEventsTimeline', () => {
  it('renders key events for a match with ESPN ids without resolving', async () => {
    fetchMock.mockResolvedValue(
      summaryWith([
        { id: 't1', minute: "54'", kind: 'yellow', text: 'Yellow card to Caicedo' },
        { id: 't2', minute: "67'", kind: 'goal', text: 'Goal! Saka scores!' },
      ]) as never,
    );
    const onAvailability = vi.fn();
    render(<MatchEventsTimeline match={liveMatch()} onAvailability={onAvailability} />);

    expect(await screen.findByText('Goal! Saka scores!')).toBeTruthy();
    expect(screen.getByText('Yellow card to Caicedo')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith({ eventId: '401879276', sportSlug: 'soccer/eng.1' });
    expect(resolveMock).not.toHaveBeenCalled();
    await waitFor(() => expect(onAvailability).toHaveBeenCalledWith(true));
  });

  it('fuzzy-resolves matches that carry no ESPN ids', async () => {
    resolveMock.mockResolvedValue({ eventId: '123', sportSlug: 'soccer/eng.1' });
    fetchMock.mockResolvedValue(summaryWith([{ id: 't1', minute: "10'", kind: 'goal', text: 'Goal!' }]) as never);
    const { espnEventId: _e, espnLeagueSlug: _s, ...noIds } = liveMatch();
    render(<MatchEventsTimeline match={noIds} />);

    expect(await screen.findByText('Goal!')).toBeTruthy();
    expect(resolveMock).toHaveBeenCalledWith({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      kickoffAt: '2026-09-20T16:30:00.000Z',
    });
  });

  it('renders nothing for scheduled fixtures and fetches nothing', () => {
    const { container } = render(
      <MatchEventsTimeline match={liveMatch({ status: 'scheduled', time: '8:00 PM', minute: undefined })} />,
    );
    expect(container.textContent).toBe('');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(resolveMock).not.toHaveBeenCalled();
  });

  it('reports unavailable when ESPN has no summary', async () => {
    fetchMock.mockResolvedValue(null);
    const onAvailability = vi.fn();
    render(<MatchEventsTimeline match={liveMatch()} onAvailability={onAvailability} />);

    expect(await screen.findByText(/events unavailable/i)).toBeTruthy();
    await waitFor(() => expect(onAvailability).toHaveBeenCalledWith(false));
  });

  it('reports unavailable when the match cannot be resolved', async () => {
    resolveMock.mockResolvedValue(null);
    const { espnEventId: _e, espnLeagueSlug: _s, ...noIds } = liveMatch();
    const onAvailability = vi.fn();
    render(<MatchEventsTimeline match={noIds} onAvailability={onAvailability} />);

    expect(await screen.findByText(/events unavailable/i)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    await waitFor(() => expect(onAvailability).toHaveBeenCalledWith(false));
  });

  it('says so when a match simply has no key events yet', async () => {
    fetchMock.mockResolvedValue(summaryWith([]) as never);
    const onAvailability = vi.fn();
    render(<MatchEventsTimeline match={liveMatch()} onAvailability={onAvailability} />);

    expect(await screen.findByText(/no key events/i)).toBeTruthy();
    await waitFor(() => expect(onAvailability).toHaveBeenCalledWith(false));
  });

  it('uses the sport ball for non-soccer scoring plays', async () => {
    fetchMock.mockResolvedValue(
      summaryWith([{ id: 't1', minute: 'Q3', kind: 'goal', text: 'Tatum three-pointer' }]) as never,
    );
    render(<MatchEventsTimeline match={liveMatch({ sport: 'basketball' })} />);

    expect(await screen.findByText('Tatum three-pointer')).toBeTruthy();
    expect(screen.getByRole('listitem', { name: 'Score Q3' })).toBeTruthy();
    expect(screen.queryByText('⚽')).toBeNull();
  });

  it('caps long timelines to the latest events', async () => {
    fetchMock.mockResolvedValue(
      summaryWith([
        { id: 't1', minute: "10'", kind: 'goal', text: 'First' },
        { id: 't2', minute: "20'", kind: 'goal', text: 'Second' },
        { id: 't3', minute: "30'", kind: 'goal', text: 'Third' },
      ]) as never,
    );
    render(<MatchEventsTimeline match={liveMatch()} limit={2} />);

    expect(await screen.findByText('Third')).toBeTruthy();
    expect(screen.getByText('Second')).toBeTruthy();
    expect(screen.queryByText('First')).toBeNull();
    expect(screen.getByText(/showing latest 2 of 3/i)).toBeTruthy();
  });
});
