import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { LiveMatch } from '@/app/data/sportsData';
import { fetchOdds } from '@/app/services/matchOdds';
import { demoOddsFor, useMatchOdds } from './useMatchOdds';
import { matchJoinKey } from './useSportPageMatches';

vi.mock('@/app/services/matchOdds', () => ({
  fetchOdds: vi.fn(),
}));

const fetchOddsMock = vi.mocked(fetchOdds);

function scheduled(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 5001,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Manchester City',
    awayTeam: 'Liverpool',
    homeScore: 0,
    awayScore: 0,
    time: '5:30 PM',
    status: 'scheduled',
    homeColor: '#6CABDD',
    awayColor: '#C8102E',
    homeAbbr: 'MCI',
    awayAbbr: 'LIV',
    ...overrides,
  };
}

function Probe({ matches, demoMode }: { matches: LiveMatch[]; demoMode: boolean }) {
  const { oddsByKey, bookmaker, isDemoOdds } = useMatchOdds(matches, demoMode);
  return (
    <div
      data-testid="probe"
      data-bookmaker={bookmaker ?? ''}
      data-demo={String(isDemoOdds)}
      data-keys={Array.from(oddsByKey.keys()).join(';')}
    >
      {Array.from(oddsByKey.entries()).map(([key, odds]) => (
        <span key={key} data-testid={`odds-${key}`}>
          {odds.home}/{odds.draw ?? '–'}/{odds.away} ({odds.origin})
        </span>
      ))}
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('demoOddsFor', () => {
  it('is deterministic per fixture', () => {
    expect(demoOddsFor('Arsenal', 'Chelsea', 'soccer')).toEqual(
      demoOddsFor('Arsenal', 'Chelsea', 'soccer'),
    );
    expect(demoOddsFor('Arsenal', 'Chelsea', 'soccer')).not.toEqual(
      demoOddsFor('Arsenal', 'Tottenham', 'soccer'),
    );
  });

  it('prices three-way for soccer and hockey, two-way otherwise', () => {
    expect(demoOddsFor('A', 'B', 'soccer').draw).toBeTruthy();
    expect(demoOddsFor('A', 'B', 'hockey').draw).toBeTruthy();
    expect(demoOddsFor('A', 'B', 'basketball').draw).toBeUndefined();
    expect(demoOddsFor('A', 'B', 'tennis').draw).toBeUndefined();
  });
});

describe('useMatchOdds', () => {
  it('never touches the network in demo mode and prices every fixture', () => {
    render(
      <Probe
        demoMode
        matches={[
          scheduled(),
          scheduled({ id: 5002, status: 'live', time: "72'", minute: "72'" }),
          scheduled({ id: 5003, status: 'final', time: 'FT' }),
        ]}
      />,
    );

    expect(fetchOddsMock).not.toHaveBeenCalled();
    const probe = screen.getByTestId('probe');
    expect(probe.dataset.demo).toBe('true');
    expect(probe.dataset.bookmaker).toBe('Demo');
    // Only the scheduled match resolves — live and finished matches carry no
    // pre-match odds.
    expect(probe.dataset.keys).toBe(matchJoinKey('Manchester City', 'Liverpool'));
    expect(screen.getByTestId(`odds-${matchJoinKey('Manchester City', 'Liverpool')}`).textContent).toContain(
      '(demo)',
    );
  });

  it('joins the remote feed by normalized team pair in live mode', async () => {
    fetchOddsMock.mockResolvedValue({
      success: true,
      bookmaker: 'Stake.com',
      oddsType: 'prematch',
      matches: [
        {
          id: '1',
          homeTeam: 'manchester  city!',
          awayTeam: 'LIVERPOOL.',
          league: 'Premier League',
          homeOdds: 2.1,
          drawOdds: 3.4,
          awayOdds: 3.1,
        },
      ],
    });
    render(<Probe demoMode={false} matches={[scheduled()]} />);

    const key = matchJoinKey('Manchester City', 'Liverpool');
    const cell = await screen.findByTestId(`odds-${key}`);
    expect(cell.textContent).toContain('2.10/3.40/3.10 (remote)');
    await waitFor(() =>
      expect(screen.getByTestId('probe').dataset.bookmaker).toBe('Stake.com'),
    );
    expect(screen.getByTestId('probe').dataset.demo).toBe('false');
  });

  it('prefers odds already on the match over the remote feed', async () => {
    fetchOddsMock.mockResolvedValue({
      success: true,
      bookmaker: 'Stake.com',
      oddsType: 'prematch',
      matches: [
        {
          id: '1',
          homeTeam: 'Manchester City',
          awayTeam: 'Liverpool',
          league: 'Premier League',
          homeOdds: 9.99,
          drawOdds: null,
          awayOdds: 9.99,
        },
      ],
    });
    render(
      <Probe
        demoMode={false}
        matches={[scheduled({ odds: { home: '1.80', draw: '3.60', away: '4.20' } })]}
      />,
    );

    const key = matchJoinKey('Manchester City', 'Liverpool');
    const cell = await screen.findByTestId(`odds-${key}`);
    expect(cell.textContent).toContain('1.80/3.60/4.20 (fixture)');
  });

  it('resolves nothing when the remote feed fails in live mode', async () => {
    fetchOddsMock.mockResolvedValue({
      success: false,
      bookmaker: '',
      oddsType: 'prematch',
      matches: [],
      error: 'mocked outage',
    });
    render(<Probe demoMode={false} matches={[scheduled()]} />);

    // Fabricated odds must never sit next to real scores.
    await waitFor(() => expect(fetchOddsMock).toHaveBeenCalled());
    expect(screen.getByTestId('probe').dataset.keys).toBe('');
    expect(screen.getByTestId('probe').dataset.bookmaker).toBe('');
  });
});
