import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { LiveMatch } from '@/app/data/sportsData';
import { useEspnSummary } from './useEspnSummary';
import { fetchTeamSchedule } from '@/app/services/espnSchedule';
import { resolveTeamEntries } from '@/app/services/espnTeams';
import { fetchLeagueTable } from '@/app/services/espnStandings';
import { fetchMatchDetailExtra } from '@/app/services/matchDetail';
import { fetchMatchStatistics } from '@/app/services/matchStatistics';
import { fetchEspnSecondOpinion } from '@/app/services/espnSecondOpinion';
import { useMatchCentreData } from './useMatchCentreData';

vi.mock('./useEspnSummary', () => ({
  useEspnSummary: vi.fn(),
}));

vi.mock('@/app/services/espnSchedule', () => ({
  fetchTeamSchedule: vi.fn(),
  selectForm: vi.fn((games: unknown[]) => games),
  deriveHeadToHead: vi.fn(() => ({ games: [], homeWins: 0, draws: 0, awayWins: 0 })),
}));

vi.mock('@/app/services/espnTeams', () => ({
  resolveTeamEntries: vi.fn(),
}));

vi.mock('@/app/services/espnStandings', () => ({
  fetchLeagueTable: vi.fn(),
}));

vi.mock('@/app/services/matchDetail', () => ({
  fetchMatchDetailExtra: vi.fn(),
}));

vi.mock('@/app/services/matchStatistics', () => ({
  fetchMatchStatistics: vi.fn(),
}));

// The win-probability fallback reads ESPN's predictor over the proxy. Stubbed
// by default to "ESPN publishes nothing", so no case reaches the network.
vi.mock('@/app/services/espnSecondOpinion', () => ({
  fetchEspnSecondOpinion: vi.fn(async () => null),
}));

const useEspnSummaryMock = vi.mocked(useEspnSummary);
const fetchTeamScheduleMock = vi.mocked(fetchTeamSchedule);
const resolveTeamEntriesMock = vi.mocked(resolveTeamEntries);
const fetchLeagueTableMock = vi.mocked(fetchLeagueTable);
const fetchMatchDetailExtraMock = vi.mocked(fetchMatchDetailExtra);
const fetchMatchStatisticsMock = vi.mocked(fetchMatchStatistics);
const fetchSecondOpinionMock = vi.mocked(fetchEspnSecondOpinion);

function match(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 4242,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 0,
    awayScore: 0,
    time: 'FT',
    status: 'final',
    homeColor: '#EF0107',
    awayColor: '#034694',
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    ...overrides,
  };
}

function scheduleGame(id: string, home: string, away: string, hs: number, as: number) {
  return {
    id,
    date: '2026-09-12T14:00:00Z',
    completed: true,
    homeTeam: home,
    awayTeam: away,
    homeScore: hs,
    awayScore: as,
  };
}

beforeEachSetup();
function beforeEachSetup() {
  useEspnSummaryMock.mockReturnValue({
    state: 'unavailable',
    summary: null,
    error: null,
    refresh: async () => {},
  });
  fetchTeamScheduleMock.mockResolvedValue([]);
  resolveTeamEntriesMock.mockResolvedValue(new Map());
  fetchLeagueTableMock.mockResolvedValue(null);
  fetchMatchDetailExtraMock.mockResolvedValue(null);
  fetchMatchStatisticsMock.mockResolvedValue({ success: false, statistics: {} });
  fetchSecondOpinionMock.mockResolvedValue(null);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  beforeEachSetup();
});

describe('useMatchCentreData', () => {
  it('returns idle sections without a match', () => {
    const { result } = renderHook(() => useMatchCentreData(null));
    expect(result.current.summaryState).toBe('idle');
    expect(result.current.formState).toBe('idle');
    expect(result.current.tableState).toBe('idle');
  });

  it('loads provider detail + edge stats for provider matches', async () => {
    fetchMatchDetailExtraMock.mockResolvedValue({ venue: 'Emirates Stadium' });
    fetchMatchStatisticsMock.mockResolvedValue({
      success: true,
      statistics: { Possession: ['58', '42'] },
    });

    const { result } = renderHook(() => useMatchCentreData(match()));

    await waitFor(() => {
      expect(result.current.detailState).toBe('ready');
    });
    expect(result.current.detail?.venue).toBe('Emirates Stadium');
    expect(result.current.edgeStatsState).toBe('ready');
    expect(fetchMatchDetailExtraMock).toHaveBeenCalledWith(4242);
  });

  it('skips provider calls for ESPN-feed matches without wasting quota', async () => {
    const { result } = renderHook(() =>
      useMatchCentreData(match({ espnEventId: '740000', espnLeagueSlug: 'soccer/eng.1' })),
    );

    await waitFor(() => {
      expect(result.current.detailState).toBe('unavailable');
    });
    expect(fetchMatchDetailExtraMock).not.toHaveBeenCalled();
    expect(fetchMatchStatisticsMock).not.toHaveBeenCalled();
    expect(result.current.edgeStatsState).toBe('unavailable');
  });

  it('derives form from schedules via summary team ids', async () => {
    useEspnSummaryMock.mockReturnValue({
      state: 'ready',
      summary: {
        eventId: '1',
        sportSlug: 'soccer/eng.1',
        home: { name: 'Arsenal', score: 2, homeAway: 'home', id: '359' },
        away: { name: 'Chelsea', score: 1, homeAway: 'away', id: '363' },
        scorers: { home: [], away: [] },
        timeline: [],
        commentary: [],
        hasSoccerStats: false,
      },
      error: null,
      refresh: async () => {},
    });
    fetchTeamScheduleMock.mockImplementation(async ({ teamId }: { teamId: string | number }) =>
      String(teamId) === '359'
        ? [scheduleGame('g1', 'Arsenal', 'Everton', 2, 0)]
        : [scheduleGame('g2', 'Fulham', 'Chelsea', 1, 1)],
    );

    const { result } = renderHook(() => useMatchCentreData(match()));

    await waitFor(() => {
      expect(result.current.formState).toBe('ready');
    });
    expect(fetchTeamScheduleMock).toHaveBeenCalledWith({ sportPath: 'soccer', slug: 'eng.1', teamId: '359' });
    expect(fetchTeamScheduleMock).toHaveBeenCalledWith({ sportPath: 'soccer', slug: 'eng.1', teamId: '363' });
    expect(result.current.formHome).toHaveLength(1);
    expect(result.current.formAway).toHaveLength(1);
    // Name resolution is the fallback — unused when the summary has ids.
    expect(resolveTeamEntriesMock).not.toHaveBeenCalled();
  });

  it('falls back to name resolution when the summary is unavailable', async () => {
    resolveTeamEntriesMock.mockResolvedValue(
      new Map([
        ['Arsenal', { id: '359', name: 'Arsenal', shortName: 'Arsenal', abbr: 'ARS' }],
        ['Chelsea', { id: '363', name: 'Chelsea', shortName: 'Chelsea', abbr: 'CHE' }],
      ]),
    );
    fetchTeamScheduleMock.mockResolvedValue([scheduleGame('g1', 'Arsenal', 'Chelsea', 2, 1)]);

    const { result } = renderHook(() => useMatchCentreData(match()));

    await waitFor(() => {
      expect(result.current.formState).toBe('ready');
    });
    expect(resolveTeamEntriesMock).toHaveBeenCalledWith(
      ['Arsenal', 'Chelsea'],
      [expect.objectContaining({ slug: 'eng.1' })],
    );
  });

  it('publishes the provider model when the detail feed carries one', async () => {
    fetchMatchDetailExtraMock.mockResolvedValue({
      venue: 'Emirates Stadium',
      probabilities: { home: 52, draw: 24, away: 24, model: 'prematch' },
    });

    const { result } = renderHook(() => useMatchCentreData(match()));

    await waitFor(() => expect(result.current.probabilityState).toBe('ready'));
    expect(result.current.probability).toEqual({
      home: 52,
      draw: 24,
      away: 24,
      source: 'provider',
      model: 'prematch',
    });
    // The provider answered, so ESPN is never asked.
    expect(fetchSecondOpinionMock).not.toHaveBeenCalled();
  });

  it('falls back to ESPN for a fixture the provider cannot price', async () => {
    const kickoffAt = '2026-10-06T19:45:00.000Z';
    fetchSecondOpinionMock.mockResolvedValue({
      home: 41.2,
      draw: 20.2,
      away: 38.6,
      favorite: 'home',
      source: 'predictor',
      eventId: '740000',
    });

    const { result } = renderHook(() =>
      useMatchCentreData(match({ id: 77, espnEventId: '740000', kickoffAt })),
    );

    await waitFor(() => expect(result.current.probabilityState).toBe('ready'));
    expect(result.current.probability).toEqual({
      home: 41.2,
      draw: 20.2,
      away: 38.6,
      source: 'predictor',
    });
    expect(fetchSecondOpinionMock).toHaveBeenCalledWith({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      league: 'Premier League',
      date: kickoffAt,
    });
  });

  it('leaves the probability empty rather than inventing a split', async () => {
    const { result } = renderHook(() =>
      useMatchCentreData(match({ id: 78, espnEventId: '740001', kickoffAt: '2026-10-06T19:45:00.000Z' })),
    );

    await waitFor(() => expect(result.current.probabilityState).toBe('unavailable'));
    expect(result.current.probability).toBeNull();
  });

  it('does not ask ESPN for a fixture with no kickoff instant to match', async () => {
    const { result } = renderHook(() =>
      useMatchCentreData(match({ id: 79, espnEventId: '740002', kickoffAt: undefined })),
    );

    await waitFor(() => expect(result.current.probabilityState).toBe('unavailable'));
    expect(fetchSecondOpinionMock).not.toHaveBeenCalled();
  });

  it('loads the league table for a recognized competition', async () => {
    fetchLeagueTableMock.mockResolvedValue({
      seasonLabel: '2026/27',
      rows: [
        {
          rank: 1, team: 'Arsenal', shortName: 'Arsenal', abbr: 'ARS',
          played: 5, won: 4, drawn: 1, lost: 0, gf: 12, ga: 3, gd: 9, points: 13,
        },
      ],
    });

    const { result } = renderHook(() => useMatchCentreData(match()));

    await waitFor(() => {
      expect(result.current.tableState).toBe('ready');
    });
    expect(result.current.tableRef?.label).toBe('Premier League');
    expect(result.current.table?.rows).toHaveLength(1);
  });
});
