// The league table on a landing page.
//
// What these tests hold:
//
//   • the groups are the payload's (Eastern/Western, AFC/NFC) — never a
//     hard-coded list of team names;
//   • the columns follow the sport, so football keeps ties and points
//     for/against while basketball shows win percentage and games behind;
//   • a failed read says so, and never shows a seed table.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { LeagueTableSection, formatPct } from './LeagueTableSection';
import { fetchLeagueGroups, type ConferenceGroup } from '@/app/services/espnStandings';

vi.mock('@/app/services/espnStandings', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/espnStandings')>(
    '@/app/services/espnStandings',
  );
  return { ...actual, fetchLeagueGroups: vi.fn() };
});

const fetchMock = vi.mocked(fetchLeagueGroups);

const NFL = { sportPath: 'football', slug: 'nfl', label: 'NFL' };
const NBA = { sportPath: 'basketball', slug: 'nba', label: 'NBA' };

function footballRow(overrides: Record<string, unknown> = {}) {
  return {
    rank: 1,
    team: 'Kansas City Chiefs',
    shortName: 'Chiefs',
    abbr: 'KC',
    logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/kc.png',
    played: 9,
    won: 7,
    drawn: 0,
    lost: 2,
    gf: 241,
    ga: 188,
    gd: 53,
    points: 0,
    ...overrides,
  };
}

function basketballRow(overrides: Record<string, unknown> = {}) {
  return {
    rank: 1,
    team: 'Boston Celtics',
    shortName: 'Celtics',
    abbr: 'BOS',
    logo: 'https://a.espncdn.com/i/teamlogos/nba/500/bos.png',
    played: 8,
    won: 7,
    drawn: 0,
    lost: 1,
    gf: 0,
    ga: 0,
    gd: 0,
    points: 0,
    pct: 0.875,
    ...overrides,
  };
}

const NFL_GROUPS: ConferenceGroup[] = [
  {
    name: 'AFC',
    table: { seasonLabel: 'NFL', rows: [footballRow(), footballRow({ rank: 2, team: 'Buffalo Bills', abbr: 'BUF' })] },
  },
  {
    name: 'NFC',
    table: {
      seasonLabel: 'NFL',
      rows: [footballRow({ rank: 1, team: 'Detroit Lions', abbr: 'DET', won: 8, lost: 1 })],
    },
  },
];

const NBA_GROUPS: ConferenceGroup[] = [
  {
    name: 'Eastern Conference',
    table: { seasonLabel: 'NBA', rows: [basketballRow(), basketballRow({ rank: 2, team: 'New York Knicks', abbr: 'NY', gb: 1.5, pct: 0.75 })] },
  },
  {
    name: 'Western Conference',
    table: { seasonLabel: 'NBA', rows: [basketballRow({ rank: 1, team: 'Denver Nuggets', abbr: 'DEN' })] },
  },
];

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
});

describe('LeagueTableSection', () => {
  it('renders the conferences the feed named and switches between them', async () => {
    fetchMock.mockResolvedValue(NFL_GROUPS);
    render(<LeagueTableSection league={NFL} kind="football" title="NFL standings" />);

    expect(await screen.findByText('Kansas City Chiefs')).toBeTruthy();
    // Group names come from the payload, not from a list in the component.
    const picker = screen.getByRole('group', { name: 'Standings group' });
    expect(within(picker).getByRole('button', { name: 'AFC' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(within(picker).getByRole('button', { name: 'NFC' }));

    expect(screen.getByText('Detroit Lions')).toBeTruthy();
    expect(screen.queryByText('Kansas City Chiefs')).toBeNull();
    expect(within(picker).getByRole('button', { name: 'NFC' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('shows ties and points for/against on a football table', async () => {
    fetchMock.mockResolvedValue([
      { name: 'AFC', table: { seasonLabel: 'NFL', rows: [footballRow({ drawn: 1, won: 6, lost: 2 })] } },
    ]);
    render(<LeagueTableSection league={NFL} kind="football" title="NFL standings" />);

    await screen.findByText('Kansas City Chiefs');
    const table = screen.getByRole('table');
    for (const header of ['W', 'L', 'T', 'PCT', 'PF', 'PA']) {
      expect(within(table).getByRole('columnheader', { name: header })).toBeTruthy();
    }
    // PCT from the record when the feed does not publish one: 6-2-1 → .667.
    expect(within(table).getByRole('row', { name: /Kansas City Chiefs/ }).textContent).toContain('.667');
    expect(within(table).getByRole('row', { name: /Kansas City Chiefs/ }).textContent).toContain('241');
  });

  it('shows win percentage and games behind on a basketball table, with no tie column', async () => {
    fetchMock.mockResolvedValue(NBA_GROUPS);
    render(<LeagueTableSection league={NBA} kind="basketball" title="NBA standings" />);

    await screen.findByText('Boston Celtics');
    const table = screen.getByRole('table');
    expect(within(table).queryByRole('columnheader', { name: 'T' })).toBeNull();
    expect(within(table).queryByRole('columnheader', { name: 'PF' })).toBeNull();
    expect(within(table).getByRole('columnheader', { name: 'GB' })).toBeTruthy();
    expect(within(table).getByRole('row', { name: /New York Knicks/ }).textContent).toContain('1.5');
    // The conference leader is not "0 games behind" — the cell reads as a dash.
    expect(within(table).getByRole('row', { name: /Boston Celtics/ }).textContent).toContain('—');
  });

  it('drops the games-behind column when the table has no games behind', async () => {
    fetchMock.mockResolvedValue([
      { name: 'NBA', table: { seasonLabel: 'NBA', rows: [basketballRow()] } },
    ]);
    render(<LeagueTableSection league={NBA} kind="basketball" title="NBA standings" />);

    await screen.findByText('Boston Celtics');
    const table = screen.getByRole('table');
    expect(within(table).queryByRole('columnheader', { name: 'GB' })).toBeNull();
    expect(within(table).getByRole('columnheader', { name: 'PCT' })).toBeTruthy();
  });

  it('says the table is unavailable instead of rendering a seed table', async () => {
    fetchMock.mockResolvedValue(null);
    render(<LeagueTableSection league={NFL} kind="football" title="NFL standings" />);

    expect(
      await screen.findByText(/The NFL table is not available right now/),
    ).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    // No invented team may appear while the feed has none.
    expect(screen.queryByText('Kansas City Chiefs')).toBeNull();
  });

  it('retries on request instead of waiting for the failure window', async () => {
    fetchMock.mockResolvedValueOnce(null).mockResolvedValueOnce(NFL_GROUPS);
    render(<LeagueTableSection league={NFL} kind="football" title="NFL standings" />);

    const retry = await screen.findByRole('button', { name: /try again/i });
    fireEvent.click(retry);

    expect(await screen.findByText('Kansas City Chiefs')).toBeTruthy();
    // The second read is a deliberate retry, so it must not be refused by the
    // short failure backoff the service applies to background callers.
    expect(fetchMock.mock.calls[1][1]).toEqual({ force: true });
  });

  it('reads a different league when the competition changes', async () => {
    fetchMock.mockResolvedValueOnce(NBA_GROUPS).mockResolvedValueOnce([
      { name: 'WNBA', table: { seasonLabel: 'WNBA', rows: [basketballRow({ team: 'Las Vegas Aces', abbr: 'LV' })] } },
    ]);

    const { rerender } = render(
      <LeagueTableSection league={NBA} kind="basketball" title="NBA standings" />,
    );
    await screen.findByText('Boston Celtics');

    rerender(
      <LeagueTableSection
        league={{ sportPath: 'basketball', slug: 'wnba', label: 'WNBA' }}
        kind="basketball"
        title="WNBA standings"
      />,
    );

    expect(await screen.findByText('Las Vegas Aces')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Boston Celtics')).toBeNull();
  });

  it('exposes the section as a jump target when given an id', async () => {
    fetchMock.mockResolvedValue(NBA_GROUPS);
    render(<LeagueTableSection league={NBA} kind="basketball" title="NBA standings" id="landing-standings" />);

    await screen.findByText('Boston Celtics');
    const section = document.getElementById('landing-standings');
    expect(section).toBeTruthy();
    expect(section!.getAttribute('tabindex')).toBe('-1');
    expect(
      screen.getByRole('heading', { level: 2, name: 'NBA standings' }).getAttribute('id'),
    ).toBe('landing-standings-heading');
  });

  it('formats a win percentage the way a record table does', () => {
    const row = { ...footballRow({ won: 7, lost: 2, drawn: 0 }) };
    expect(formatPct(row)).toBe('.778');
    expect(formatPct({ ...row, won: 9, lost: 0, drawn: 0 })).toBe('1.000');
    expect(formatPct({ ...row, won: 0, lost: 9, drawn: 0 })).toBe('.000');
    // A published percentage always wins over the computed one.
    expect(formatPct({ ...row, pct: 0.5 })).toBe('.500');
  });

  it('never leaves a stale table on screen while the next league loads', async () => {
    let release: (groups: ConferenceGroup[] | null) => void = () => {};
    fetchMock
      .mockResolvedValueOnce(NBA_GROUPS)
      .mockImplementationOnce(() => new Promise((resolve) => {
        release = resolve;
      }));

    const { rerender } = render(
      <LeagueTableSection league={NBA} kind="basketball" title="NBA standings" />,
    );
    await screen.findByText('Boston Celtics');

    rerender(
      <LeagueTableSection
        league={{ sportPath: 'basketball', slug: 'wnba', label: 'WNBA' }}
        kind="basketball"
        title="WNBA standings"
      />,
    );

    // The NBA row is gone the moment the league changes — the previous
    // competition's table must never sit under the new heading.
    await waitFor(() => expect(screen.queryByText('Boston Celtics')).toBeNull());

    release(null);
    expect(await screen.findByText(/The WNBA table is not available right now/)).toBeTruthy();
  });
});
