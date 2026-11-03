// The leaders table on the landing pages.
//
// Basketball ranks per game and football ranks by volume, so the tabs differ by
// sport — and the tabs shrink to whatever the payload actually carried, so a
// tap on a category ESPN has not published yet cannot land on an empty table.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import LeagueLeaders from './LeagueLeaders';
import {
  FOOTBALL_LEADER_STATS,
  LEADER_STATS,
  clearLeadersCache,
  statOptionsFor,
} from '@/app/hooks/useLeagueLeaders';

function payload(overrides: Record<string, unknown> = {}) {
  return {
    league: 'nfl',
    name: 'NFL',
    sport: 'football',
    stat: 'passingYards',
    label: 'YDS',
    players: [
      {
        name: 'Jordan Love',
        headshot: null,
        position: 'QB',
        team: 'Green Bay Packers',
        team_logo: null,
        display: '2246',
      },
    ],
    ...overrides,
  };
}

/** Stub the endpoint and record every query it was asked for. */
function stubLeaders(reply: (url: string) => unknown) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    return new Response(JSON.stringify(reply(url)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  return calls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // The hook shares one short-lived cache between callers (the player rail and
  // the leaders table ask for the same table), so a case must not inherit the
  // previous case's payload.
  clearLeadersCache();
});

describe('stat lists', () => {
  it('offers volume stats to football and per-game stats to basketball', () => {
    const football = statOptionsFor('nfl').map((option) => option.key);
    expect(football).toEqual(['passingYards', 'rushingYards', 'receivingYards', 'receptions', 'sacks']);
    expect(statOptionsFor('nba').map((option) => option.key)).toEqual(
      LEADER_STATS.map((option) => option.key),
    );
    // The two lists must not overlap: a shared key would mean one sport's tab
    // asking for the other sport's category.
    const shared = football.filter((key) => LEADER_STATS.some((option) => option.key === key));
    expect(shared).toEqual([]);
    expect(FOOTBALL_LEADER_STATS.every((option) => option.full.length > 0)).toBe(true);
  });
});

describe('NFL leaders', () => {
  it('opens on passing yards and names the league', async () => {
    const calls = stubLeaders(() => payload());
    render(<LeagueLeaders league="nfl" />);

    expect(await screen.findByText('Jordan Love')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'NFL League Leaders' })).toBeTruthy();
    expect(calls[0]).toContain('league=nfl');
    expect(calls[0]).toContain('stat=passingYards');
    expect(screen.getByRole('tab', { name: 'Pass yds' }).getAttribute('aria-selected')).toBe('true');
  });

  it('switches to rushing yards when that tab is picked', async () => {
    const calls = stubLeaders((url) =>
      url.includes('stat=rushingYards')
        ? payload({
            stat: 'rushingYards',
            players: [
              { name: 'Saquon Barkley', headshot: null, position: 'RB', team: 'Philadelphia Eagles', team_logo: null, display: '1104' },
            ],
          })
        : payload(),
    );
    render(<LeagueLeaders league="nfl" />);

    await screen.findByText('Jordan Love');
    fireEvent.click(screen.getByRole('tab', { name: 'Rush yds' }));

    expect(await screen.findByText('Saquon Barkley')).toBeTruthy();
    expect(calls.at(-1)).toContain('stat=rushingYards');
    expect(screen.getByRole('tab', { name: 'Rush yds' }).getAttribute('aria-selected')).toBe('true');
  });

  it('offers only the tabs the payload actually carried', async () => {
    stubLeaders(() =>
      payload({
        available: ['passingYards', 'receivingYards'],
      }),
    );
    render(<LeagueLeaders league="nfl" />);

    await screen.findByText('Jordan Love');
    await waitFor(() => expect(screen.getAllByRole('tab')).toHaveLength(2));
    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual(['Pass yds', 'Rec yds']);
  });

  it('keeps every tab when the server does not say what it has', async () => {
    // An older deployment answers without `available`; the full list is right
    // there, and the table answers for itself.
    stubLeaders(() => payload());
    render(<LeagueLeaders league="nfl" />);

    await screen.findByText('Jordan Love');
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Pass yds',
      'Rush yds',
      'Rec yds',
      'Rec',
      'Sacks',
    ]);
  });

  it('says so instead of inventing a leader when the stat has none', async () => {
    stubLeaders(() => payload({ players: [], available: ['passingYards'] }));
    render(<LeagueLeaders league="nfl" />);

    expect(
      await screen.findByText('No leader data available for this stat right now.'),
    ).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('never asks for a stat the league does not publish', async () => {
    const calls = stubLeaders(() => payload());
    render(<LeagueLeaders league="nfl" />);

    await screen.findByText('Jordan Love');
    for (const call of calls) {
      expect(call).not.toContain('stat=points');
      expect(call).not.toContain('stat=rebounds');
    }
  });
});

describe('basketball leaders are unchanged', () => {
  it('still opens on points and asks the NBA', async () => {
    const calls = stubLeaders(() =>
      payload({
        league: 'nba',
        name: 'NBA',
        sport: 'basketball',
        stat: 'points',
        label: 'PPG',
        players: [
          { name: 'Luka Doncic', headshot: null, position: 'PG', team: 'Los Angeles Lakers', team_logo: null, display: '34.2' },
        ],
      }),
    );
    render(<LeagueLeaders league="nba" />);

    expect(await screen.findByText('Luka Doncic')).toBeTruthy();
    expect(calls[0]).toContain('league=nba');
    expect(calls[0]).toContain('stat=points');
    expect(screen.getByRole('tab', { name: 'PPG' }).getAttribute('aria-selected')).toBe('true');
    // No football tab leaks into the basketball table.
    expect(screen.queryByRole('tab', { name: 'Pass yds' })).toBeNull();
  });

  it('resets to the league’s first stat when the league changes', async () => {
    const calls = stubLeaders((url) =>
      url.includes('league=nfl')
        ? payload()
        : payload({
            league: 'wnba',
            name: 'WNBA',
            sport: 'basketball',
            stat: 'points',
            label: 'PPG',
            players: [
              { name: 'A’ja Wilson', headshot: null, position: 'F', team: 'Las Vegas Aces', team_logo: null, display: '27.3' },
            ],
          }),
    );

    const { rerender } = render(<LeagueLeaders league="nba" />);
    await screen.findByText('A’ja Wilson');

    rerender(<LeagueLeaders league="nfl" />);

    expect(await screen.findByText('Jordan Love')).toBeTruthy();
    // The switch asks for passing yards, not the basketball tab it was on.
    expect(calls.at(-1)).toContain('stat=passingYards');
    expect(calls.some((call) => call.includes('league=nfl') && call.includes('stat=points'))).toBe(false);
  });
});
