import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { useMatches } from '@/app/hooks/useMatches';
import { useMatchCentreData, type MatchCentreData } from '@/app/hooks/useMatchCentreData';
import { useEspnSummary } from '@/app/hooks/useEspnSummary';
import { fetchMatchLineups } from '@/app/services/matchLineups';
import type { EspnSummary } from '@/app/services/espnSummary';

vi.mock('@/app/hooks/useMatches', () => ({
  useMatches: vi.fn(),
}));

vi.mock('@/app/hooks/useMatchCentreData', () => ({
  useMatchCentreData: vi.fn(),
}));

vi.mock('@/app/hooks/useEspnSummary', () => ({
  useEspnSummary: vi.fn(),
}));

vi.mock('@/app/services/matchLineups', () => ({
  fetchMatchLineups: vi.fn(),
}));

// The odds tab polls the odds edge function; the feed itself is covered by
// useMatchOdds tests, so it stays stubbed here.
vi.mock('@/app/services/matchOdds', () => ({
  fetchOdds: vi.fn(async () => ({
    success: false,
    bookmaker: '',
    oddsType: 'prematch',
    matches: [],
    error: 'mocked',
  })),
}));

const { MatchCentrePage } = await import('./MatchCentrePage');

const useMatchesMock = vi.mocked(useMatches);
const useCentreDataMock = vi.mocked(useMatchCentreData);
const useEspnSummaryMock = vi.mocked(useEspnSummary);
const fetchLineupsMock = vi.mocked(fetchMatchLineups);

const EMPTY_DATA: MatchCentreData = {
  summary: null,
  summaryState: 'unavailable',
  summaryError: null,
  refreshSummary: async () => {},
  detail: null,
  detailState: 'unavailable',
  edgeStats: null,
  edgeStatsState: 'unavailable',
  formHome: [],
  formAway: [],
  formState: 'unavailable',
  h2h: null,
  probability: null,
  probabilityState: 'unavailable',
  table: null,
  tableRef: null,
  tableState: 'unavailable',
};

function summaryFixture(): EspnSummary {
  const stats = {
    possession: 58,
    shots: 14,
    shotsOnTarget: 6,
    corners: 7,
    fouls: 9,
    yellowCards: 1,
    redCards: 0,
  };
  return {
    eventId: '740000',
    sportSlug: 'soccer/eng.1',
    leagueName: 'Premier League',
    venue: 'Etihad Stadium',
    city: 'Manchester',
    broadcast: 'Sky Sports',
    statusState: 'in',
    clock: "72'",
    home: {
      name: 'Manchester City',
      abbreviation: 'MCI',
      score: 2,
      homeAway: 'home',
      logo: 'https://example.com/mci.png',
      color: '#6CABDD',
      stats,
      topScorer: { name: 'E. Haaland', goals: 19 },
    },
    away: {
      name: 'Liverpool',
      abbreviation: 'LIV',
      score: 2,
      homeAway: 'away',
      logo: 'https://example.com/liv.png',
      color: '#C8102E',
      stats: { ...stats, possession: 42, shots: 9 },
      topScorer: { name: 'M. Salah', goals: 17 },
    },
    scorers: {
      home: [{ name: 'E. Haaland', clock: "23'" }],
      away: [{ name: 'M. Salah', clock: "51'" }],
    },
    odds: null,
    timeline: [
      { id: 't1', minute: "23'", minuteValue: 23, kind: 'goal', text: 'Haaland scores' },
    ],
    commentary: [
      { id: 'c1', minute: "72'", minuteValue: 72, text: 'City pressing for a winner' },
    ],
    hasSoccerStats: true,
  };
}

function renderAt(path: string, state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path="/match/:id" element={<MatchCentrePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function mockRealFeed(refetch = async () => {}) {
  useMatchesMock.mockReturnValue({
    matches: [{ id: '3', sport: 'soccer', homeTeam: 'Manchester City', awayTeam: 'Liverpool',
      homeScore: 2, awayScore: 2, status: 'live', time: "72'", league: 'Premier League' }],
    loading: false, error: null, useMockData: false, quotaExceeded: false, refetch,
  });
}

beforeEachSetup();
function beforeEachSetup() {
  // Default: empty live feed (seeds resolve synchronously), no centre data,
  // ESPN summary unavailable.
  useMatchesMock.mockReturnValue({
    matches: [],
    loading: false,
    error: null,
    useMockData: false,
    quotaExceeded: false,
    refetch: async () => {},
  });
  useCentreDataMock.mockReturnValue(EMPTY_DATA);
  useEspnSummaryMock.mockReturnValue({
    state: 'unavailable',
    summary: null,
    error: null,
    refresh: async () => {},
  });
  fetchLineupsMock.mockResolvedValue(null);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  beforeEachSetup();
});

describe('MatchCentrePage', () => {
  it('opens a selected real fixture immediately even while the feed is loading', () => {
    useMatchesMock.mockReturnValue({ matches: [], loading: true, error: null, useMockData: false, quotaExceeded: false, refetch: async () => {} });
    const selectedMatch = { id: 888, sport: 'basketball', league: 'NBA', homeTeam: 'Selected Home', awayTeam: 'Selected Away',
      status: 'live', time: 'Q4', homeScore: 101, awayScore: 102, homeAbbr: 'HOM', awayAbbr: 'AWY', homeColor: '#fff', awayColor: '#fff' };
    renderAt('/match/888', { selectedMatch, demo: false });
    expect(screen.getByText('Selected Home')).toBeDefined();
    expect(screen.queryByText('Loading match…')).toBeNull();
    expect(useCentreDataMock).toHaveBeenCalledWith(selectedMatch);
  });

  it('keeps selected real data if the separate feed falls back to demo data', () => {
    useMatchesMock.mockReturnValue({ matches: [], loading: false, error: 'Offline', useMockData: true, quotaExceeded: false, refetch: async () => {} });
    renderAt('/match/888', { selectedMatch: { id: 888, sport: 'soccer', league: 'League', homeTeam: 'Selected Home', awayTeam: 'Selected Away',
      status: 'live', time: 'HT', homeScore: 1, awayScore: 0 }, demo: false });
    expect(screen.getByText('Selected Home')).toBeDefined();
    expect(screen.queryByText(/Demo match/)).toBeNull();
  });

  it('does not reuse navigation state for a different match URL', () => {
    renderAt('/match/888', { selectedMatch: { id: 999, homeTeam: 'Wrong Home', awayTeam: 'Wrong Away' } });
    expect(screen.getByText('Match details unavailable')).toBeDefined();
    expect(screen.queryByText('Wrong Home')).toBeNull();
  });

  it('labels seed fixtures as demo and skips live-data requests', () => {
    renderAt('/match/3');
    expect(screen.getByRole('status').textContent).toContain('Demo match');
    expect(useCentreDataMock).toHaveBeenCalledWith(null);
    fireEvent.click(screen.getByRole('tab', { name: 'Lineups' }));
    expect(fetchLineupsMock).not.toHaveBeenCalled();
  });

  it('labels demo fixtures and gives them pre-match context without pretending to load events', () => {
    renderAt('/match/19');
    expect(screen.getByRole('status').textContent).toMatch(/demo match/i);
    expect(screen.getByRole('heading', { level: 2, name: 'Before kickoff' })).toBeDefined();
    expect(screen.getByText(/sample fixture/i)).toBeDefined();
    expect(screen.getByRole('region', { name: 'Match information' })).toBeTruthy();
    expect(screen.getAllByText('Not available for demo fixtures')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Form & H2H/i })).toBeNull();
    expect(useCentreDataMock).toHaveBeenCalledWith(null);
  });

  it('uses the same final summary for the header and overview without a duplicate summary hook', () => {
    mockRealFeed();
    const summary = { ...summaryFixture(), statusState: 'post' as const, statusDetail: 'Final' };
    summary.home.score = 3;
    useCentreDataMock.mockReturnValue({ ...EMPTY_DATA, summary, summaryState: 'ready' });
    renderAt('/match/3');
    expect(screen.getByLabelText('Score: Manchester City 3, Liverpool 2')).toBeDefined();
    expect(screen.queryByText('LIVE')).toBeNull();
    expect(useEspnSummaryMock).not.toHaveBeenCalled();
    expect(screen.getByText('Manchester City').parentElement?.parentElement?.className).toContain('grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]');
  });

  it('renders the score header and section tabs for a seed match', () => {
    renderAt('/match/3');

    expect(screen.getByRole('heading', { level: 1, name: 'Manchester City vs Liverpool match details' })).toBeDefined();
    expect(screen.getByText('Manchester City')).toBeDefined();
    expect(screen.getByText('Liverpool')).toBeDefined();
    expect(screen.getByText('Premier League')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull();
    for (const tab of ['Overview', 'Stats', 'Lineups', 'Form & H2H', 'Teams & Table', 'Odds']) {
      expect(screen.getByRole('tab', { name: tab })).toBeDefined();
    }
    expect(screen.getByRole('tab', { name: 'Overview' }).getAttribute('aria-selected')).toBe('true');
  });

  it('shows venue and broadcast on live match information even without an ESPN summary', () => {
    const selectedMatch = { id: 888, sport: 'soccer', league: 'Premier League',
      homeTeam: 'City', awayTeam: 'United', homeScore: 2, awayScore: 1, status: 'live',
      time: "75'", venue: 'Scoreboard Stadium', broadcast: 'Scoreboard TV',
      homeAbbr: 'CIT', awayAbbr: 'UNI', homeColor: '#fff', awayColor: '#fff' };
    useCentreDataMock.mockReturnValue({ ...EMPTY_DATA, detail: { venue: 'Provider Stadium', city: 'Manchester' }, detailState: 'ready' });
    renderAt('/match/888', { selectedMatch, demo: false });
    const info = screen.getByRole('region', { name: 'Match information' });
    expect(within(info).getByText('Provider Stadium, Manchester')).toBeTruthy();
    expect(within(info).getByText('Scoreboard TV')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Match scorers' })).toBeTruthy();
    expect(screen.getByText('Scorer names are unavailable from this match feed.')).toBeTruthy();
    expect(screen.getByText('Season scoring leaders are unavailable from this match feed.')).toBeTruthy();
  });

  it('keeps venue and broadcast from the live scoreboard row', () => {
    useMatchesMock.mockReturnValue({ matches: [{ id: '999001', sport: 'soccer', homeTeam: 'Napoli', awayTeam: 'Roma',
      homeScore: 1, awayScore: 0, status: 'live', time: "55'", league: 'Serie A',
      venue: 'Stadio Diego Armando Maradona', broadcast: 'DAZN' }],
      loading: false, error: null, useMockData: false, quotaExceeded: false, refetch: async () => {} });
    renderAt('/match/999001');
    const info = screen.getByRole('region', { name: 'Match information' });
    expect(within(info).getByText('Stadio Diego Armando Maradona')).toBeTruthy();
    expect(within(info).getByText('DAZN')).toBeTruthy();
  });

  it('retains published selected-fixture match info if the newer score row omits it', () => {
    mockRealFeed();
    renderAt('/match/3', { selectedMatch: { id: 3, homeTeam: 'Manchester City', awayTeam: 'Liverpool',
      venue: 'Selected Stadium', broadcast: 'ESPN+', status: 'live' }, demo: false });
    const info = screen.getByRole('region', { name: 'Match information' });
    expect(within(info).getByText('Selected Stadium')).toBeTruthy();
    expect(within(info).getByText('ESPN+')).toBeTruthy();
  });

  it('does not copy match info from a different selected fixture', () => {
    mockRealFeed();
    renderAt('/match/3', { selectedMatch: { id: 3, homeTeam: 'Different Club', awayTeam: 'Liverpool',
      venue: 'Wrong Stadium', broadcast: 'Wrong Network', status: 'live' }, demo: false });
    expect(screen.queryByText('Wrong Stadium')).toBeNull();
    expect(screen.queryByText('Wrong Network')).toBeNull();
  });

  it('shows a useful pre-match overview when a real fixture has no published summary', () => {
    const selectedMatch = {
      id: 888, sport: 'soccer', league: 'La Liga', homeTeam: 'Real Madrid', awayTeam: 'Barcelona',
      status: 'scheduled', time: '8:00 PM', kickoffAt: '2026-09-25T17:00:00Z',
      homeScore: 0, awayScore: 0, homeAbbr: 'RMA', awayAbbr: 'BAR', homeColor: '#fff', awayColor: '#fff',
    };
    renderAt('/match/888', { selectedMatch, demo: false });
    expect(screen.getByRole('heading', { level: 2, name: 'Before kickoff' })).toBeDefined();
    expect(screen.getByText(/Match events are not available yet/i)).toBeDefined();
    expect(screen.getAllByText('La Liga').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('time[datetime="2026-09-25T17:00:00Z"]').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Form & H2H/i }));
    expect(screen.getByRole('tab', { name: 'Form & H2H' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Form & H2H' }));
  });

  it('supports keyboard tab navigation and keeps the selected tab tied to the panel', () => {
    renderAt('/match/3');
    const overview = screen.getByRole('tab', { name: 'Overview' });
    overview.focus();
    fireEvent.keyDown(overview, { key: 'ArrowRight' });
    const stats = screen.getByRole('tab', { name: 'Stats' });
    expect(stats.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(stats);
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe('match-tab-stats');
    fireEvent.keyDown(stats, { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Odds' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Odds' }), { key: 'Home' });
    expect(overview.getAttribute('aria-selected')).toBe('true');
  });

  it('checks both the score feed and ESPN summary on demand for a real match', async () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    const refreshSummary = vi.fn().mockResolvedValue(undefined);
    mockRealFeed(refetch);
    useCentreDataMock.mockReturnValue({ ...EMPTY_DATA, refreshSummary });
    renderAt('/match/3');
    fireEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
    await waitFor(() => {
      expect(refetch).toHaveBeenCalledTimes(1);
      expect(refetch).toHaveBeenCalledWith(true);
      expect(refreshSummary).toHaveBeenCalledTimes(1);
    });
  });

  it('shows two-way odds only when no draw price is published', () => {
    mockRealFeed();
    useCentreDataMock.mockReturnValue({ ...EMPTY_DATA, summary: {
      ...summaryFixture(), odds: { provider: 'ESPN', home: 1.8, away: 2.1 },
    }, summaryState: 'ready' });
    renderAt('/match/3');
    expect(screen.getByText('Match information from ESPN')).toBeDefined();
    expect(screen.queryByText('Draw')).toBeNull();
    expect(screen.getByText('1.80')).toBeDefined();
  });

  it('shows a not-found state for unknown ids', () => {
    renderAt('/match/424242');
    expect(screen.getByText('Match details unavailable')).toBeDefined();
    expect(screen.getByRole('link', { name: /Back to live scores/i }).getAttribute('href')).toBe('/');
  });

  it('shows honest empty states when no section data loads', async () => {
    renderAt('/match/3');

    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    expect(screen.getByText('Statistics unavailable')).toBeDefined();

    fireEvent.click(screen.getByRole('tab', { name: 'Form & H2H' }));
    expect(screen.getByText('Form guide unavailable')).toBeDefined();

    fireEvent.click(screen.getByRole('tab', { name: 'Teams & Table' }));
    expect(screen.getByText('No standings available for this competition.')).toBeDefined();

    fireEvent.click(screen.getByRole('tab', { name: 'Lineups' }));
    await waitFor(() => {
      expect(screen.getByText('Lineups unavailable')).toBeDefined();
    });
  });

  it('opens the overview with the head-to-head band, and only there', () => {
    mockRealFeed();
    const formGame = (id: string, result: 'W' | 'D' | 'L', gf: number, ga: number) => ({
      id, date: '2026-09-12T14:00:00Z', completed: true,
      homeTeam: 'Manchester City', awayTeam: 'Someone', homeScore: gf, awayScore: ga,
      result, goalsFor: gf, goalsAgainst: ga, opponent: 'Someone', homeAway: 'H' as const,
    });
    useCentreDataMock.mockReturnValue({
      ...EMPTY_DATA,
      probability: { home: 52, draw: 24, away: 24, source: 'predictor' },
      probabilityState: 'ready',
      formHome: [formGame('h1', 'W', 3, 1), formGame('h2', 'D', 1, 1)],
      formAway: [formGame('a1', 'L', 0, 2), formGame('a2', 'W', 2, 1)],
      formState: 'ready',
      h2h: { games: [], homeWins: 4, draws: 1, awayWins: 2 },
    });

    renderAt('/match/3');

    expect(screen.getByRole('region', { name: 'Win probability' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Recent form comparison' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Head-to-head record' })).toBeTruthy();
    // The band belongs to the overview — the deep-dive tabs keep their own panels.
    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    expect(screen.queryByRole('region', { name: 'Win probability' })).toBeNull();
  });

  it('renders ESPN scorers, venue and stats on the overview when the summary loads', () => {
    mockRealFeed();
    const summary = summaryFixture();
    useEspnSummaryMock.mockReturnValue({ state: 'ready', summary, error: null, refresh: async () => {} });
    useCentreDataMock.mockReturnValue({ ...EMPTY_DATA, summary, summaryState: 'ready' });

    renderAt('/match/3');

    // Once as tonight's scorer, once as the season top scorer.
    expect(screen.getAllByText('E. Haaland')).toHaveLength(2);
    // Score header + persistent overview card, both backed by the published match summary.
    expect(screen.getAllByText(/Etihad Stadium/)).toHaveLength(2);
    const info = screen.getByRole('region', { name: 'Match information' });
    expect(within(info).getByText('Sky Sports')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Match scorers' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Team top scorers (season)' })).toBeTruthy();
    expect(screen.getByText('Key events')).toBeDefined();
    expect(screen.getByText('Live commentary')).toBeDefined();

    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    expect(screen.getByText('Possession')).toBeDefined();
    expect(screen.getByText('58%')).toBeDefined();
  });

  it('renders published lineups with formations and starters', async () => {
    mockRealFeed();
    fetchLineupsMock.mockResolvedValue({
      home: {
        teamName: 'Manchester City',
        formation: '4-3-3',
        starters: [{ name: 'Ederson', number: 31, position: 'Goalkeeper' }],
        substitutes: [{ name: 'Ortega', number: 18 }],
      },
      away: {
        teamName: 'Liverpool',
        formation: '4-2-3-1',
        starters: [{ name: 'Alisson', number: 1, position: 'Goalkeeper' }],
        substitutes: [],
      },
    });

    renderAt('/match/3');
    fireEvent.click(screen.getByRole('tab', { name: 'Lineups' }));

    await waitFor(() => {
      expect(screen.getByText('4-3-3')).toBeDefined();
    });
    expect(screen.getByText('Ederson')).toBeDefined();
    expect(screen.getByText('Alisson')).toBeDefined();
    // Soccer lineups now render the shared Betika-style pitch; bench tables
    // with POS/#/Player columns replace the old "Starting XI" / "Substitutes"
    // side-by-side lists. The fixture only gives Man City a substitute.
    expect(screen.getByText(/Bench/i)).toBeTruthy();
    expect(screen.getByText('POS')).toBeTruthy();
    expect(screen.getByText('Ortega')).toBeTruthy();
  });

  it('resolves feed matches that are not seeds', () => {
    useMatchesMock.mockReturnValue({
      matches: [
        {
          id: '999001',
          sport: 'soccer',
          homeTeam: 'Napoli',
          awayTeam: 'Roma',
          homeScore: 1,
          awayScore: 1,
          status: 'live',
          time: "55'",
          league: 'Serie A',
          minute: "55'",
        },
      ],
      loading: false,
      error: null,
      useMockData: false,
      quotaExceeded: false,
      refetch: async () => {},
    });

    renderAt('/match/999001');
    expect(screen.getByText('Napoli')).toBeDefined();
    expect(screen.getByText('Roma')).toBeDefined();
  });
});
