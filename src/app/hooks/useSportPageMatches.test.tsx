import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { LiveMatch, Sport, UpcomingMatch } from '@/app/data/sportsData';
import { fetchEspnMatches, fetchEspnSlateWindow } from '@/app/services/espnMatches';
import { fetchBasketballMatchesViaServer } from '@/app/services/basketballMatches';
import {
  matchJoinKey,
  mergeFixtures,
  upcomingToLiveMatch,
  useSportPageMatches,
  type LeagueTest,
  type SportPageMatchesOptions,
} from './useSportPageMatches';
import { fetchStreamListingMatches } from '@/app/services/streamMatches';

vi.mock('@/app/services/espnMatches', () => ({
  fetchEspnMatches: vi.fn(),
  fetchEspnSlateWindow: vi.fn(),
}));
vi.mock('@/app/services/streamMatches', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/streamMatches')>(
    '@/app/services/streamMatches',
  );
  return { ...actual, fetchStreamListingMatches: vi.fn().mockResolvedValue([]) };
});

vi.mock('@/app/services/basketballMatches', () => ({
  fetchBasketballMatchesViaServer: vi.fn(),
}));
const fetchBasketballMock = vi.mocked(fetchBasketballMatchesViaServer);
const fetchEspnMock = vi.mocked(fetchEspnMatches);
const fetchSlateWindowMock = vi.mocked(fetchEspnSlateWindow);
const fetchStreamListingMock = vi.mocked(fetchStreamListingMatches);

function live(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 7001,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Manchester City',
    awayTeam: 'Liverpool',
    homeScore: 2,
    awayScore: 2,
    time: "72'",
    minute: "72'",
    status: 'live',
    kickoffAt: '2026-09-20T16:30:00.000Z',
    homeColor: '#6CABDD',
    awayColor: '#C8102E',
    homeAbbr: 'MCI',
    awayAbbr: 'LIV',
    ...overrides,
  };
}

function Probe({
  sport,
  leagueTest,
  honestEmpty,
  slateWindow,
}: {
  sport: Exclude<Sport, 'all'>;
  leagueTest?: LeagueTest;
  honestEmpty?: boolean;
  slateWindow?: SportPageMatchesOptions['slateWindow'];
}) {
  const { matches, source, loading, updatedAt } = useSportPageMatches(sport, leagueTest, {
    honestEmpty,
    slateWindow,
  });
  return (
    <div
      data-testid="probe"
      data-source={source}
      data-loading={String(loading)}
      data-updated-at={updatedAt ?? ''}
    >
      {matches.map((m) => (
        <span key={m.id} data-testid={`match-${m.id}`}>
          {m.homeTeam} v {m.awayTeam} ({m.league}, {m.status})
        </span>
      ))}
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  // clearAllMocks keeps implementations — pin the listing back to empty so a
  // merge test's listing does not leak into the next case.
  fetchStreamListingMock.mockResolvedValue([]);
});

describe('matchJoinKey', () => {
  it('normalizes case, punctuation and spacing', () => {
    expect(matchJoinKey('Manchester City', 'Liverpool')).toBe(
      matchJoinKey('manchester  city!', 'LIVERPOOL.'),
    );
  });
});

describe('upcomingToLiveMatch', () => {
  it('adapts a fixture without a kickoff instant', () => {
    const fixture: UpcomingMatch = {
      id: 3,
      sport: 'soccer',
      league: 'Champions League',
      homeTeam: 'PSG',
      awayTeam: 'Arsenal',
      date: 'Mar 9',
      time: '3:00 PM',
      homeAbbr: 'PSG',
      awayAbbr: 'ARS',
      odds: { home: '+120', draw: '+240', away: '+180' },
    };
    const match = upcomingToLiveMatch(fixture);
    expect(match.status).toBe('scheduled');
    expect(match.homeScore).toBe(0);
    expect(match.awayScore).toBe(0);
    expect(match.scheduleDate).toBe('Mar 9');
    expect(match.time).toBe('3:00 PM');
    expect(match.odds).toEqual(fixture.odds);
    // Negative ids can never collide with a live-feed or seed id.
    expect(match.id).toBeLessThan(0);
  });
});

describe('mergeFixtures', () => {
  it('drops fixtures that duplicate a base match by team pair', () => {
    const base = [live({ homeTeam: 'PSG', awayTeam: 'Arsenal', status: 'scheduled' })];
    const fixture: UpcomingMatch = {
      id: 3,
      sport: 'soccer',
      league: 'Champions League',
      homeTeam: 'psg',
      awayTeam: 'arsenal!',
      date: 'Mar 9',
      time: '3:00 PM',
      homeAbbr: 'PSG',
      awayAbbr: 'ARS',
    };
    expect(mergeFixtures(base, [fixture])).toHaveLength(1);
  });

  it('drops fixtures that duplicate a base match by ESPN event id', () => {
    const base = [live({ espnEventId: '401879300', espnLeagueSlug: 'soccer/eng.1' })];
    const fixture: UpcomingMatch = {
      id: 9,
      sport: 'soccer',
      league: 'Premier League',
      homeTeam: 'Totally Different',
      awayTeam: 'Teams Here',
      date: 'Mar 9',
      time: '3:00 PM',
      homeAbbr: 'TOT',
      awayAbbr: 'TEA',
      espnEventId: '401879300',
      espnLeagueSlug: 'soccer/eng.1',
    };
    expect(mergeFixtures(base, [fixture])).toHaveLength(1);
  });

  it('keeps fixtures that match nothing', () => {
    const merged = mergeFixtures([live()], [
      {
        id: 6,
        sport: 'soccer',
        league: 'Premier League',
        homeTeam: 'Chelsea',
        awayTeam: 'Tottenham',
        date: 'Mar 8',
        time: '12:30 PM',
        homeAbbr: 'CHE',
        awayAbbr: 'TOT',
      },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[1].status).toBe('scheduled');
  });
});

describe('useSportPageMatches', () => {
  it('waits for the provider before showing a clearly labelled demo fallback', async () => {
    let resolveFeed!: (value: { matches: LiveMatch[]; leaguesServed: number }) => void;
    fetchEspnMock.mockReturnValue(
      new Promise((resolve) => {
        resolveFeed = resolve;
      }),
    );
    render(<Probe sport="hockey" />);

    const probe = screen.getByTestId('probe');
    expect(probe.dataset.source).toBe('loading');
    expect(probe.dataset.loading).toBe('true');
    expect(probe.textContent).toBe('');

    resolveFeed({ matches: [], leaguesServed: 0 });
    await waitFor(() => expect(probe.dataset.source).toBe('fallback-demo'));
    expect(probe.textContent).toContain('Edmonton Oilers v Colorado Avalanche');
    expect(probe.textContent).not.toContain('Manchester City');
  });

  it('replaces the seed with the live feed filtered to the sport', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({
          id: 9001,
          sport: 'hockey',
          league: 'NHL',
          homeTeam: 'Edmonton Oilers',
          awayTeam: 'Colorado Avalanche',
          homeAbbr: 'EDM',
          awayAbbr: 'COL',
        }),
        live({ id: 9002, homeTeam: 'Manchester City', awayTeam: 'Liverpool' }),
      ],
      leaguesServed: 2,
    });
    render(<Probe sport="hockey" />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('espn-live'));
    expect(probe.textContent).toContain('Edmonton Oilers v Colorado Avalanche');
    expect(probe.textContent).not.toContain('Manchester City');
  });

  it('keeps this sport’s seed when the live feed has nothing for it', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [live({ homeTeam: 'Manchester City', awayTeam: 'Liverpool' })],
      leaguesServed: 1,
    });
    render(<Probe sport="tennis" />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('fallback-demo'));
    // The mocked feed carried only a soccer row, so after sport filtering
    // ESPN has nothing for tennis — the seeded tennis list stays put.
    expect(probe.textContent).toContain('C. Alcaraz v N. Djokovic');
    expect(probe.textContent).not.toContain('Manchester City');
  });

  it('merges seed fixtures into a fallback list but never into a live one', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    const { unmount } = render(<Probe sport="soccer" />);
    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('fallback-demo'));
    // Seed fixtures have no name overlap with the seed matches, so both merge.
    expect(probe.textContent).toContain('PSG v Arsenal (Champions League, scheduled)');
    unmount();

    fetchEspnMock.mockResolvedValue({
      matches: [live({ homeTeam: 'Manchester City', awayTeam: 'Liverpool' })],
      leaguesServed: 1,
    });
    render(<Probe sport="soccer" />);
    const liveProbe = await screen.findByTestId('probe');
    await waitFor(() => expect(liveProbe.dataset.source).toBe('espn-live'));
    // A live list is never padded with fabricated fixtures.
    expect(liveProbe.textContent).not.toContain('PSG v Arsenal');
  });

  it('unions stream-listing rows (leagues ESPN does not carry) into the live feed', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [live({ homeTeam: 'Manchester City', awayTeam: 'Liverpool' })],
      leaguesServed: 1,
    });
    fetchStreamListingMock.mockResolvedValue([
      live({
        id: 8101,
        league: 'Finnish 1. Division',
        homeTeam: 'SJK',
        awayTeam: 'HIFK',
        homeAbbr: 'SJK',
        awayAbbr: 'HIFK',
      }),
    ]);
    render(<Probe sport="soccer" />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('espn-live'));
    // ESPN rows stay first; the listing's lower-division row joins the list.
    await waitFor(() =>
      expect(probe.textContent).toContain('SJK v HIFK (Finnish 1. Division, live)'),
    );
    expect(probe.textContent).toContain('Manchester City v Liverpool');
  });

  it('does not duplicate a listing row that matches an ESPN row by team pair', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [live({ homeTeam: 'Manchester City', awayTeam: 'Liverpool' })],
      leaguesServed: 1,
    });
    fetchStreamListingMock.mockResolvedValue([
      live({ id: 8102, league: 'EPL', homeTeam: 'manchester city', awayTeam: 'Liverpool!' }),
    ]);
    render(<Probe sport="soccer" />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('espn-live'));
    expect(probe.textContent).toBe('Manchester City v Liverpool (Premier League, live)');
  });

  it('applies a league predicate for competition-scoped pages', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        // Real feed label (ESPN scoreboard leagues[0].name) and the short
        // label seed rows use must both satisfy the NFL predicate.
        live({ id: 9010, sport: 'football', league: 'National Football League', homeTeam: 'Kansas City Chiefs', awayTeam: 'Buffalo Bills' }),
        live({ id: 9011, sport: 'football', league: 'NFL', homeTeam: 'Dallas Cowboys', awayTeam: 'Philadelphia Eagles' }),
        live({ id: 9012, sport: 'football', league: 'College Football', homeTeam: 'Georgia Bulldogs', awayTeam: 'Alabama Crimson Tide' }),
      ],
      leaguesServed: 2,
    });
    const nflOnly: LeagueTest = (league) => {
      const label = (league || '').trim().toLowerCase();
      return label === 'nfl' || label.includes('national football league');
    };
    render(<Probe sport="football" leagueTest={nflOnly} />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('espn-live'));
    expect(probe.textContent).toContain('Kansas City Chiefs');
    expect(probe.textContent).toContain('Dallas Cowboys');
    expect(probe.textContent).not.toContain('Georgia Bulldogs');
  });
});

describe('useSportPageMatches — honest empty boards', () => {
  it('reports no-events when a healthy feed has nothing for the sport', async () => {
    fetchBasketballMock.mockResolvedValue({
      matches: [live({ homeTeam: 'Manchester City', awayTeam: 'Liverpool' })],
      leaguesServed: 1,
    });
    render(<Probe sport="basketball" honestEmpty />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('no-events'));
    // Nothing is rendered from the seed: the board being empty is the answer.
    expect(probe.textContent).toBe('');
    expect(probe.dataset.source).not.toBe('fallback-demo');
  });

  it('leaves every other page on the labelled demo fallback', async () => {
    fetchBasketballMock.mockResolvedValue({
      matches: [live({ homeTeam: 'Manchester City', awayTeam: 'Liverpool' })],
      leaguesServed: 1,
    });
    render(<Probe sport="basketball" />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('fallback-demo'));
    expect(probe.textContent).toContain('Los Angeles Lakers');
  });

  it('still falls back to the labelled demo list when the feed failed outright', async () => {
    fetchBasketballMock.mockRejectedValue(new Error('espn unreachable'));
    render(<Probe sport="basketball" honestEmpty />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('fallback-demo'));
    expect(probe.textContent).toContain('Los Angeles Lakers');
  });

  it('treats a feed that served nothing at all as an outage, not an empty board', async () => {
    fetchBasketballMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    render(<Probe sport="basketball" honestEmpty />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('fallback-demo'));
  });

  it('keeps ESPN rows when the stream listing fails and timestamps the response', async () => {
    fetchBasketballMock.mockResolvedValue({
      matches: [
        live({
          sport: 'basketball',
          league: 'NBA',
          homeTeam: 'Boston Celtics',
          awayTeam: 'New York Knicks',
        }),
      ],
      leaguesServed: 1,
    });
    fetchStreamListingMock.mockRejectedValue(new Error('listing down'));
    render(<Probe sport="basketball" honestEmpty />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('espn-live'));
    expect(probe.textContent).toContain('Boston Celtics v New York Knicks');
    expect(Number(probe.dataset.updatedAt)).toBeGreaterThan(0);
  });
});

describe('useSportPageMatches — sparse-sport window', () => {
  it('asks for a 30-day scheduled window so sparse sports keep their real next events', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    render(<Probe sport="motorsport" />);
    await waitFor(() => expect(fetchEspnMock).toHaveBeenCalled());
    expect(fetchEspnMock).toHaveBeenCalledWith({ scheduledHorizonDays: 30 });
  });
});

describe('useSportPageMatches — surrounding slate window', () => {
  const NFL_LEAGUES = [{ slug: 'football/nfl', sport: 'football' as const, label: 'NFL' }];

  it('reads the window and adds the days the current board lacks', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 3 });
    fetchSlateWindowMock.mockResolvedValue({
      matches: [
        live({ id: 9901, sport: 'football', league: 'National Football League', homeTeam: 'Kansas City Chiefs', awayTeam: 'Buffalo Bills', status: 'final', time: 'FT' }),
        live({ id: 9902, sport: 'football', league: 'National Football League', homeTeam: 'Dallas Cowboys', awayTeam: 'Philadelphia Eagles', status: 'scheduled', homeScore: 0, awayScore: 0, time: '4:25 PM' }),
      ],
      daysQueried: ['20261028', '20261101'],
    });

    render(<Probe sport="football" slateWindow={{ leagues: NFL_LEAGUES, pastDays: 3, futureDays: 3 }} />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.textContent).toContain('Kansas City Chiefs'));
    expect(probe.textContent).toContain('Dallas Cowboys');
    expect(fetchSlateWindowMock).toHaveBeenCalledWith({ leagues: NFL_LEAGUES, pastDays: 3, futureDays: 3 });
  });

  it('keeps the board’s own copy of a row it already carries', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({ id: 77, sport: 'football', league: 'National Football League', homeTeam: 'Kansas City Chiefs', awayTeam: 'Buffalo Bills', status: 'live', time: 'Q3' }),
      ],
      leaguesServed: 2,
    });
    fetchSlateWindowMock.mockResolvedValue({
      matches: [
        // Same identity, staler copy.
        live({ id: 77, sport: 'football', league: 'National Football League', homeTeam: 'Kansas City Chiefs', awayTeam: 'Buffalo Bills', status: 'scheduled', time: '1:00 PM' }),
      ],
      daysQueried: [],
    });

    render(<Probe sport="football" slateWindow={{ leagues: NFL_LEAGUES }} />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('espn-live'));
    const rows = probe.querySelectorAll('[data-testid^="match-"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('live');
  });

  it('does not read a window when the page did not ask for one', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [live()], leaguesServed: 1 });
    render(<Probe sport="soccer" />);
    await screen.findByTestId('probe');
    expect(fetchSlateWindowMock).not.toHaveBeenCalled();
  });
});
