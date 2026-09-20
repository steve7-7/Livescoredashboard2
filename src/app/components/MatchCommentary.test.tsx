import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { LiveMatch } from '@/app/data/sportsData';
import { MatchCommentary } from './MatchCommentary';
import { fetchEspnSummary, resolveEspnEvent } from '@/app/services/espnSummary';

vi.mock('@/app/services/espnSummary', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/app/services/espnSummary')>()),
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

function summaryWith(
  commentary: Array<{ id: string; minute: string; text: string }>,
  statusState = 'in',
) {
  return {
    statusState,
    commentary: commentary.map((c) => ({ ...c, minuteValue: 0 })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe('MatchCommentary', () => {
  it('renders commentary newest-first for a match with ESPN ids without resolving', async () => {
    fetchMock.mockResolvedValue(
      summaryWith([
        { id: 'c1', minute: "67'", text: 'Goal! Saka curls one into the top corner!' },
        { id: 'c2', minute: "65'", text: 'Corner, Arsenal. Conceded by Cucurella.' },
      ]) as never,
    );
    const onAvailability = vi.fn();
    render(<MatchCommentary match={liveMatch()} onAvailability={onAvailability} />);

    expect(await screen.findByText('Live Commentary')).toBeTruthy();
    const goal = await screen.findByText(/Goal! Saka curls one/);
    const corner = screen.getByText(/Corner, Arsenal/);
    // Newest first: the 67' item precedes the 65' one in the DOM.
    expect(goal.compareDocumentPosition(corner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith({ eventId: '401879276', sportSlug: 'soccer/eng.1' });
    expect(resolveMock).not.toHaveBeenCalled();
    await waitFor(() => expect(onAvailability).toHaveBeenCalledWith(true));
  });

  it('shows the updating-live badge while the match is in play', async () => {
    fetchMock.mockResolvedValue(summaryWith([{ id: 'c1', minute: "67'", text: 'Play continues.' }]) as never);
    render(<MatchCommentary match={liveMatch()} />);

    expect(await screen.findByText('UPDATING LIVE')).toBeTruthy();
  });

  it('shows the plain credit once the match is finished', async () => {
    fetchMock.mockResolvedValue(
      summaryWith([{ id: 'c1', minute: "90'", text: 'Full time.' }], 'post') as never,
    );
    render(<MatchCommentary match={liveMatch({ status: 'final' })} />);

    expect(await screen.findByText('Full time.')).toBeTruthy();
    expect(screen.queryByText('UPDATING LIVE')).toBeNull();
    expect(screen.getByText('via ESPN')).toBeTruthy();
  });

  it('fuzzy-resolves matches that carry no ESPN ids', async () => {
    resolveMock.mockResolvedValue({ eventId: '123', sportSlug: 'soccer/eng.1' });
    fetchMock.mockResolvedValue(summaryWith([{ id: 'c1', minute: "10'", text: 'Early pressure.' }]) as never);
    const { espnEventId: _e, espnLeagueSlug: _s, ...noIds } = liveMatch();
    render(<MatchCommentary match={noIds} />);

    expect(await screen.findByText('Early pressure.')).toBeTruthy();
    expect(resolveMock).toHaveBeenCalledWith({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      kickoffAt: '2026-09-20T16:30:00.000Z',
    });
  });

  it('renders nothing for scheduled fixtures and fetches nothing', () => {
    const { container } = render(
      <MatchCommentary match={liveMatch({ status: 'scheduled', time: '8:00 PM', minute: undefined })} />,
    );
    expect(container.textContent).toBe('');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(resolveMock).not.toHaveBeenCalled();
  });

  it('reports unavailable when ESPN has no summary', async () => {
    fetchMock.mockResolvedValue(null);
    const onAvailability = vi.fn();
    render(<MatchCommentary match={liveMatch()} onAvailability={onAvailability} />);

    expect(await screen.findByText(/commentary unavailable/i)).toBeTruthy();
    await waitFor(() => expect(onAvailability).toHaveBeenCalledWith(false));
  });

  it('says so when a match simply has no commentary yet', async () => {
    fetchMock.mockResolvedValue(summaryWith([]) as never);
    const onAvailability = vi.fn();
    render(<MatchCommentary match={liveMatch()} onAvailability={onAvailability} />);

    expect(await screen.findByText(/no commentary reported/i)).toBeTruthy();
    await waitFor(() => expect(onAvailability).toHaveBeenCalledWith(false));
  });

  it('highlights goals and cards but not goal kicks', async () => {
    fetchMock.mockResolvedValue(
      summaryWith([
        { id: 'c1', minute: "67'", text: 'Goal! Saka scores!' },
        { id: 'c2', minute: "60'", text: 'Yellow card to Caicedo for a tactical foul.' },
        { id: 'c3', minute: "58'", text: 'Goal kick, Chelsea. Taken by the goalkeeper.' },
      ]) as never,
    );
    render(<MatchCommentary match={liveMatch()} />);

    expect(await screen.findByText('Goal! Saka scores!')).toBeTruthy();
    // Key moments get icons; the routine goal kick gets none.
    const highlighted = document.querySelectorAll('li.bg-white\\/\\[0\\.04\\]');
    expect(highlighted.length).toBe(2);
    expect(screen.queryByText('🟥')).toBeNull();
  });

  it('caps long feeds to the latest items', async () => {
    fetchMock.mockResolvedValue(
      summaryWith([
        { id: 'c1', minute: "30'", text: 'Third' },
        { id: 'c2', minute: "20'", text: 'Second' },
        { id: 'c3', minute: "10'", text: 'First' },
      ]) as never,
    );
    render(<MatchCommentary match={liveMatch()} limit={2} />);

    expect(await screen.findByText('Third')).toBeTruthy();
    expect(screen.getByText('Second')).toBeTruthy();
    expect(screen.queryByText('First')).toBeNull();
    expect(screen.getByText(/showing latest 2 of 3/i)).toBeTruthy();
  });
});
