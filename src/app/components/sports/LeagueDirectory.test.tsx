// The league directory and the player rail — the left and right columns of the
// basketball layout.
//
// Two rules hold here:
//
//   • the directory only lists competitions that are on the board, so a tap can
//     never lead to a competition with no games (the same rule the chips follow);
//   • the rail shows what the leaders feed returned, and says so when it
//     returned nothing — it never paints placeholder players.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { LeagueDirectory } from './LeagueDirectory';
import { PlayerSpotlight } from './PlayerSpotlight';
import { clearLeadersCache } from '@/app/hooks/useLeagueLeaders';
import type { LeagueChip } from './SportMatchBrowser';
import type { LiveMatch } from '@/app/data/sportsData';

function chip(key: string, label: string, match: RegExp): LeagueChip {
  return { key, label, test: (league: string) => match.test(league) };
}

const CHIPS: LeagueChip[] = [
  chip('nba', 'NBA', /^nba$/i),
  chip('wnba', 'WNBA', /wnba/i),
  chip('ncaam', 'Men’s College', /ncaa men/i),
  chip('nbl', 'NBL', /\bnbl\b/i),
  chip('intl', 'Intl / FIBA / Olympics', /fiba|olympic/i),
];

function match(league: string, id = 1): LiveMatch {
  return {
    id,
    sport: 'basketball',
    league,
    homeTeam: 'Home',
    awayTeam: 'Away',
    homeScore: 1,
    awayScore: 2,
    status: 'live',
    homeAbbr: 'HOM',
    awayAbbr: 'AWY',
  } as LiveMatch;
}

const BOARD = [match('NBA', 1), match('NBA', 2), match('WNBA', 3), match('NCAA Men’s Basketball', 4)];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearLeadersCache();
});

describe('LeagueDirectory', () => {
  it('groups the competitions it is given by region, with their counts', () => {
    // The page hands this component only the competitions present on the board
    // (`visibleLeagueChips`), which is what keeps a tap from landing on an empty
    // competition. Here every chip is passed so the grouping itself is visible.
    render(<LeagueDirectory chips={CHIPS} matches={BOARD} chipKey={null} onSelect={() => {}} />);

    const nav = screen.getByRole('navigation', { name: 'Basketball competitions' });
    expect(within(nav).getByRole('button', { name: /^NBA — 2 games/ })).toBeTruthy();
    expect(within(nav).getByRole('button', { name: /^WNBA — 1 game/ })).toBeTruthy();
    expect(within(nav).getByRole('button', { name: /^Men’s College — 1 game/ })).toBeTruthy();
    // On the board with nothing in it, the count is a plain zero — not hidden,
    // not invented.
    expect(within(nav).getByRole('button', { name: /^NBL — 0 games/ })).toBeTruthy();

    // The three regions these competitions belong to all appear.
    expect(nav.textContent).toContain('United States');
    expect(nav.textContent).toContain('Oceania');
    expect(nav.textContent).toContain('International');
  });

  it('renders nothing when it is handed no competitions at all', () => {
    const { container } = render(
      <LeagueDirectory chips={[]} matches={BOARD} chipKey={null} onSelect={() => {}} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('reports the count of rows actually on the board', () => {
    render(<LeagueDirectory chips={CHIPS} matches={BOARD} chipKey={null} onSelect={() => {}} />);
    expect(screen.getByText('4 on the board')).toBeTruthy();
  });

  it('selects a competition and clears back to all of them', () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <LeagueDirectory chips={CHIPS} matches={BOARD} chipKey={null} onSelect={onSelect} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^WNBA/ }));
    expect(onSelect).toHaveBeenCalledWith('wnba');

    // With a selection made, pressing the selected competition clears it…
    rerender(<LeagueDirectory chips={CHIPS} matches={BOARD} chipKey="wnba" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /^WNBA/ }));
    expect(onSelect).toHaveBeenLastCalledWith(null);

    // …and an explicit "All competitions" control appears.
    fireEvent.click(screen.getByRole('button', { name: 'All competitions' }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it('marks the selected competition as pressed', () => {
    render(<LeagueDirectory chips={CHIPS} matches={BOARD} chipKey="nba" onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: /^NBA/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /^WNBA/ }).getAttribute('aria-pressed')).toBe('false');
  });

});

function leaders(overrides: Record<string, unknown> = {}) {
  return {
    league: 'nba',
    name: 'NBA',
    sport: 'basketball',
    stat: 'points',
    label: 'PPG',
    players: [
      { name: 'Luka Doncic', headshot: null, position: 'PG', team: 'Los Angeles Lakers', team_logo: null, display: '34.2' },
      { name: 'Shai Gilgeous-Alexander', headshot: null, position: 'SG', team: 'Oklahoma City Thunder', team_logo: null, display: '31.8' },
    ],
    ...overrides,
  };
}

function stubLeaders(body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })),
  );
}

describe('PlayerSpotlight', () => {
  it('renders the league’s leaders with the category the feed named', async () => {
    stubLeaders(leaders());
    render(<PlayerSpotlight league="nba" leagueLabel="NBA" />);

    expect(await screen.findByText('Luka Doncic')).toBeTruthy();
    expect(screen.getByText('Shai Gilgeous-Alexander')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /player details/i })).toBeTruthy();
    // The stat badge is the payload's own label, not a guess.
    expect(screen.getAllByText('PPG').length).toBeGreaterThan(0);
    // Position and team come through, joined.
    expect(screen.getByText('PG · Los Angeles Lakers')).toBeTruthy();
  });

  it('caps the rail at the requested number of players', async () => {
    stubLeaders(
      leaders({
        players: [
          { name: 'Alpha Player', headshot: null, position: 'PG', team: 'X', team_logo: null, display: '1' },
          { name: 'Beta Player', headshot: null, position: 'PG', team: 'X', team_logo: null, display: '2' },
          { name: 'Gamma Player', headshot: null, position: 'PG', team: 'X', team_logo: null, display: '3' },
          { name: 'Delta Player', headshot: null, position: 'PG', team: 'X', team_logo: null, display: '4' },
        ],
      }),
    );
    render(<PlayerSpotlight league="nba" leagueLabel="NBA" limit={2} />);

    await screen.findByText('Alpha Player');
    expect(screen.getByText('Beta Player')).toBeTruthy();
    expect(screen.queryByText('Gamma Player')).toBeNull();
    expect(screen.queryByText('Delta Player')).toBeNull();
  });

  it('says the rail is unavailable instead of painting placeholder players', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 503 })));
    render(<PlayerSpotlight league="nba" leagueLabel="NBA" />);

    expect(await screen.findByText(/Player leaders are unavailable right now/i)).toBeTruthy();
    expect(screen.queryByText('Luka Doncic')).toBeNull();
  });

  it('says so when the category has no players yet', async () => {
    stubLeaders(leaders({ league: 'wnba', name: 'WNBA', players: [] }));
    render(<PlayerSpotlight league="wnba" leagueLabel="WNBA" />);

    expect(await screen.findByText(/No WNBA leader data for this category yet/i)).toBeTruthy();
  });

  it('swaps leagues without printing the last league’s players', async () => {
    // Same component, new league: the old payload must never appear under the
    // new league's heading, not even for a frame while the second read is in
    // flight.
    const fetchMock = vi.fn(async (input: unknown) => {
      const league = new URL(String(input), 'https://scorehub.test').searchParams.get('league') ?? 'nba';
      const player = league === 'wnba' ? 'A’ja Wilson' : 'Luka Doncic';
      return new Response(
        JSON.stringify(leaders({ league, name: league.toUpperCase() === 'WNBA' ? 'WNBA' : 'NBA', players: [
          { name: player, headshot: null, position: 'F', team: 'Club', team_logo: null, display: '30.1' },
        ] })),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const { rerender } = render(<PlayerSpotlight league="nba" leagueLabel="NBA" />);
    expect(await screen.findByText('Luka Doncic')).toBeTruthy();

    rerender(<PlayerSpotlight league="wnba" leagueLabel="WNBA" />);
    expect(screen.queryByText('Luka Doncic')).toBeNull();
    expect(await screen.findByText('A’ja Wilson')).toBeTruthy();
  });

  it('reads the league it was given, and only once per page', async () => {
    // Two rails on one page (the spotlight and the leaders table) share the
    // request through the hook's cache.
    const fetchMock = vi.fn(async (_input: unknown) => new Response(JSON.stringify(leaders()), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);

    render(
      <>
        <PlayerSpotlight league="nba" leagueLabel="NBA" limit={8} />
        <PlayerSpotlight league="nba" leagueLabel="NBA" limit={8} />
      </>,
    );

    await screen.findAllByText('Luka Doncic');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('league=nba');
  });
});
