import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MatchStatsPanel } from './MatchStatsPanel';
import {
  MatchLineupsPanel,
  parseFormation,
  positionOnHalfPitch,
  shortPosition,
} from './MatchLineupsPanel';
import { MatchFormPanel } from './MatchFormPanel';
import { MatchTablePanel } from './MatchTablePanel';
import { fetchMatchLineups } from '@/app/services/matchLineups';
import type { LiveMatch } from '@/app/data/sportsData';
import type { EspnSummary } from '@/app/services/espnSummary';
vi.mock('@/app/services/matchLineups', () => ({ fetchMatchLineups: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });
const match = { id: 7, sport: 'soccer', status: 'live', homeTeam: 'Home', awayTeam: 'Away' } as LiveMatch;
// Minimal soccer XI the pitch view can layout (1 GK + 10 outfield in a 4-4-2).
const lineups: ReturnType<typeof Object> = {
  home: {
    teamName: 'Home',
    formation: '4-4-2',
    starters: [
      { name: 'No Jersey', position: 'G', number: 1 },
      { name: 'RB' }, { name: 'CB1' }, { name: 'CB2' }, { name: 'LB' },
      { name: 'RM' }, { name: 'CM1' }, { name: 'CM2' }, { name: 'LM' },
      { name: 'ST1' }, { name: 'ST2' },
    ],
    substitutes: [],
  },
  away: { teamName: 'Away', formation: '4-4-2', starters: [], substitutes: [] },
};
const summary = { home: {}, away: {}, lineups } as unknown as EspnSummary;

describe('statistics panel', () => {
  it('does not spin forever when idle or disabled', () => {
    render(<MatchStatsPanel match={match} summary={null} summaryState="idle" edgeStats={null} edgeStatsState="idle" disabled />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('Live statistics are unavailable for demo fixtures.')).toBeTruthy();
  });
  it('renders non-soccer stats, missing values and accurate zero-width bars', () => {
    render(<MatchStatsPanel match={match} summary={{ ...summary, teamStatistics: [
      { key: 'rebounds', label: 'Rebounds', home: '0', away: '20' },
      { key: 'fg', label: 'Field goals', home: '38-82', away: null },
    ] }} summaryState="ready" edgeStats={null} edgeStatsState="unavailable" />);
    expect(screen.getByText('38-82')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
    const bar = screen.getByRole('img', { name: 'Rebounds: home 0, away 20' });
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('0%');
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });
});

describe('lineups panel', () => {
  it('uses ESPN lineups without sending an ESPN ID to the provider', () => {
    // Feed the panel a partial lineup (GK only) so we can assert that players
    // without a shirt number render the em-dash fallback and that the provider
    // client is never invoked when ESPN data is already present.
    const partial = {
      home: {
        teamName: 'Home',
        formation: '4-4-2',
        starters: [{ name: 'No Jersey', position: 'G' }],
        substitutes: [],
      },
      away: { teamName: 'Away', formation: '4-4-2', starters: [], substitutes: [] },
    };
    render(<MatchLineupsPanel match={{ ...match, espnEventId: '7' }} summary={{ ...summary, lineups: partial }} summaryState="ready" />);
    expect(screen.getByText('Jersey')).toBeTruthy();
    // Number-less GK renders an empty shirt-number, not a stray digit.
    expect(screen.queryByText('1')).toBeNull();
    expect(fetchMatchLineups).not.toHaveBeenCalled();
  });
  it('refreshes the shared summary manually and periodically, then cleans up', async () => {
    vi.useFakeTimers();
    const refresh = vi.fn().mockResolvedValue(undefined);
    const view = render(<MatchLineupsPanel match={{ ...match, status: 'scheduled', espnEventId: '7' }} summary={null} summaryState="unavailable" onRefreshSummary={refresh} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Refresh lineups' })); });
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(refresh).toHaveBeenCalledTimes(2);
    view.unmount();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(fetchMatchLineups).not.toHaveBeenCalled();
  });
  it('recovers from a rejected provider request through explicit refresh', async () => {
    vi.mocked(fetchMatchLineups).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(lineups);
    render(<MatchLineupsPanel match={match} />);
    await screen.findByText('Lineups unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh lineups' }));
    // Pitch view shows the surname (last space-separated token) on jerseys.
    await screen.findByText('Jersey');
    expect(fetchMatchLineups).toHaveBeenLastCalledWith(7, { homeName: 'Home', awayName: 'Away' }, { force: true });
  });
  it('skips all fetching and refresh controls for demos', () => {
    render(<MatchLineupsPanel match={match} disabled summary={summary} />);
    expect(screen.getByText('Live lineups are unavailable for demo fixtures.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(fetchMatchLineups).not.toHaveBeenCalled();
  });
  it('ignores a late provider response after switching matches', async () => {
    let resolve!: (value: typeof lineups) => void;
    vi.mocked(fetchMatchLineups).mockImplementationOnce(() => new Promise(r => { resolve = r; })).mockResolvedValueOnce(null);
    const view = render(<MatchLineupsPanel match={match} />);
    view.rerender(<MatchLineupsPanel match={{ ...match, id: 8 }} />);
    await screen.findByText('Lineups unavailable');
    await act(async () => { resolve(lineups); });
    expect(screen.queryByText('No Jersey')).toBeNull();
  });
  it('renders one team-sheet card per side with the formation and a real bench table', () => {
    const soccer = {
      home: {
        teamName: 'Arsenal',
        formation: '4-3-3',
        starters: [
          { name: 'David Raya', position: 'Goalkeeper', number: 22 },
          { name: 'Ben White', position: 'Right Back', number: 4 },
          { name: 'William Saliba', position: 'Centre Back', number: 2 },
          { name: 'Gabriel Magalhaes', position: 'Centre Back', number: 6 },
          { name: 'Oleksandr Zinchenko', position: 'Left Back', number: 35 },
          { name: 'Declan Rice', position: 'Defensive Midfield', number: 41 },
          { name: 'Martin Odegaard', position: 'Midfielder', number: 8 },
          { name: 'Kai Havertz', position: 'Attacking Midfield', number: 29 },
          { name: 'Bukayo Saka', position: 'Right Wing', number: 7 },
          { name: 'Gabriel Jesus', position: 'Forward', number: 9 },
          { name: 'Gabriel Martinelli', position: 'Left Wing', number: 11 },
        ],
        substitutes: [{ name: 'Leandro Trossard', position: 'Forward', number: 19 }],
      },
      away: { teamName: 'Liverpool', formation: '4-2-3-1', starters: [], substitutes: [] },
    };
    render(<MatchLineupsPanel match={{ ...match, espnEventId: '7' }} summary={{ ...summary, lineups: soccer }} summaryState="ready" />);
    // Each side is its own labelled card rather than one shared pitch.
    const home = screen.getByRole('article', { name: 'Arsenal lineup' });
    expect(within(home).getByText('4-3-3')).toBeTruthy();
    expect(screen.getByRole('article', { name: 'Liverpool lineup' })).toBeTruthy();
    // The pitch is a labelled group; each shirt keeps number + full name +
    // position in its accessible name even though only the surname is drawn.
    expect(within(home).getByRole('group', { name: /Arsenal 4-3-3 starting lineup/ })).toBeTruthy();
    expect(within(home).getByRole('img', { name: 'Number 4, Ben White, Right Back' })).toBeTruthy();
    expect(within(home).getByRole('img', { name: 'Number 22, David Raya, Goalkeeper' })).toBeTruthy();
    // Bench is a table so POS / # / Player stay aligned at every width.
    const bench = within(home).getByRole('table');
    expect(within(bench).getByRole('columnheader', { name: 'POS' })).toBeTruthy();
    expect(within(bench).getByRole('cell', { name: 'FW' })).toBeTruthy();
    expect(within(bench).getByRole('cell', { name: 'Leandro Trossard' })).toBeTruthy();
    // No side shows an empty shared pitch, so the away card says so plainly.
    const away = screen.getByRole('article', { name: 'Liverpool lineup' });
    expect(within(away).getByText('Starting XI not reported.')).toBeTruthy();
  });
  it('right-aligns the away column on tablet+ for non-soccer sports that use the list view', () => {
    const nonSoccer = { id: 7, sport: 'basketball', status: 'live', homeTeam: 'Home', awayTeam: 'Away' } as LiveMatch;
    const bballLineups = { home: { teamName: 'Home', starters: [{ name: 'H1' }], substitutes: [] }, away: { teamName: 'Away', starters: [{ name: 'A1' }], substitutes: [] } };
    render(<MatchLineupsPanel match={{ ...nonSoccer, espnEventId: '7' }} summary={{ ...summary, lineups: bballLineups }} summaryState="ready" />);
    expect(screen.getByText('Away').parentElement?.className).toContain('sm:text-right');
    expect(screen.getByText('Away').parentElement?.className).not.toMatch(/(?:^| )text-right(?: |$)/);
  });
});

describe('small-screen match context', () => {
  it('wraps long head-to-head names instead of truncating them', () => {
    const homeTeam = 'Oklahoma City Thunder';
    const awayTeam = 'Golden State Warriors';
    const game = { id: 'meeting-1', date: '2026-09-20T12:00:00Z', completed: true,
      homeTeam, awayTeam, homeScore: 103, awayScore: 99 };
    render(<MatchFormPanel match={{ ...match, homeTeam, awayTeam }} formHome={[]} formAway={[]}
      formState="ready" h2h={{ games: [game], homeWins: 1, draws: 0, awayWins: 0 }} />);
    expect(screen.getByText(`${homeTeam} wins`).className).toContain('break-words');
    const meeting = screen.getByText('103 - 99').closest('li');
    expect(meeting?.className).toContain('grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]');
    expect(within(meeting as HTMLElement).getByText(awayTeam).className).toContain('break-words');
  });

  it('keeps the standings table scrollable and keyboard-accessible on narrow screens', () => {
    const row = { rank: 1, team: 'Home', shortName: 'Home', abbr: 'HOM', played: 12,
      won: 8, drawn: 2, lost: 2, gf: 21, ga: 9, gd: 12, points: 26 };
    render(<MatchTablePanel match={match} summary={null} formHome={[]} formAway={[]}
      table={{ rows: [row], seasonLabel: '2026' }}
      tableRef={{ sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' }} tableState="ready" />);
    expect(screen.getByText(/Swipe sideways to see all standings columns/)).toBeTruthy();
    const region = screen.getByRole('region', { name: 'Scrollable league standings' });
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(region.className).toContain('overflow-x-auto');
  });
});

describe('lineup pitch layout', () => {
  const xi = (names: Array<[string, string]>) =>
    names.map(([name, position], index) => ({ name, position, number: index + 1 }));

  it('parses only well-formed 10-outfield-player formations', () => {
    expect(parseFormation('4-3-3')).toEqual([4, 3, 3]);
    expect(parseFormation('4 - 2 - 3 - 1')).toEqual([4, 2, 3, 1]);
    expect(parseFormation('3-2-3-2')).toEqual([3, 2, 3, 2]);
    expect(parseFormation('4-4-3')).toEqual([]);
    expect(parseFormation('not-published')).toEqual([]);
    expect(parseFormation(undefined)).toEqual([]);
  });

  it('maps provider position labels onto the compact bench codes', () => {
    expect(shortPosition('Goalkeeper')).toBe('GK');
    expect(shortPosition('Centre Back')).toBe('DF');
    expect(shortPosition('Defensive Midfield')).toBe('MF');
    expect(shortPosition('Right Wing')).toBe('FW');
    expect(shortPosition('CDM')).toBe('MF');
    expect(shortPosition(undefined)).toBe('—');
  });

  it('places keeper deepest, defenders behind midfielders and attackers highest', () => {
    const side = {
      teamName: 'Home',
      formation: '4-3-3',
      starters: xi([
        ['Keeper', 'Goalkeeper'],
        ['Right Back', 'Right Back'], ['CB One', 'Centre Back'], ['CB Two', 'Centre Back'], ['Left Back', 'Left Back'],
        ['Mid One', 'Defensive Midfield'], ['Mid Two', 'Midfielder'], ['Mid Three', 'Attacking Midfield'],
        ['Wing One', 'Right Wing'], ['Striker', 'Forward'], ['Wing Two', 'Left Wing'],
      ]),
      substitutes: [],
    };
    const placed = positionOnHalfPitch(side);
    expect(placed).toHaveLength(11);
    const byName = (surname: string) => placed.find((p) => p.player.name === surname)!;
    expect(byName('Keeper').isGk).toBe(true);
    expect(byName('Keeper').xPct).toBe(50);
    expect(byName('Keeper').yPct).toBeGreaterThan(byName('CB One').yPct);
    expect(byName('CB One').yPct).toBeGreaterThan(byName('Mid One').yPct);
    expect(byName('Mid One').yPct).toBeGreaterThan(byName('Striker').yPct);
    // Slots stay on the pitch and split the row evenly.
    for (const p of placed) {
      expect(p.xPct).toBeGreaterThanOrEqual(0);
      expect(p.xPct).toBeLessThanOrEqual(100);
      expect(p.xPct - p.slotPct / 2).toBeGreaterThanOrEqual(0);
      expect(p.xPct + p.slotPct / 2).toBeLessThanOrEqual(100);
    }
    const defenders = placed.filter((p) => p.player.position === 'Centre Back');
    expect(defenders[0].xPct).not.toBe(defenders[1].xPct);
  });

  it('groups out-of-order starters by role before assigning formation rows', () => {
    const side = {
      teamName: 'Home',
      formation: '4-4-2',
      starters: xi([
        ['Keeper', 'Goalkeeper'],
        ['Striker One', 'Forward'], ['Striker Two', 'Forward'],
        ['Left Back', 'Left Back'], ['CB One', 'Centre Back'], ['CB Two', 'Centre Back'], ['Right Back', 'Right Back'],
        ['Left Mid', 'Left Wing'], ['Mid One', 'Midfielder'], ['Mid Two', 'Midfielder'], ['Right Mid', 'Right Wing'],
      ]),
      substitutes: [],
    };
    const placed = positionOnHalfPitch(side);
    const defendersY = placed.filter((p) => /Back|Centre Back/.test(p.player.position)).map((p) => p.yPct);
    const strikersY = placed.filter((p) => p.player.position === 'Forward').map((p) => p.yPct);
    expect(new Set(defendersY)).toHaveLength(1);
    expect(placed.find((p) => p.player.name === 'Striker One')!.yPct).toBeLessThan(placed.find((p) => p.player.name === 'Keeper')!.yPct);
    expect(defendersY[0]).toBeGreaterThan(strikersY[0]);
  });

  it('gives a five-line formation five distinct outfield rows without overlap', () => {
    const side = {
      teamName: 'Home',
      formation: '3-2-2-2-1',
      starters: xi([
        ['Keeper', 'Goalkeeper'],
        ['CB One', 'Centre Back'], ['CB Two', 'Centre Back'], ['CB Three', 'Centre Back'],
        ['Mid One', 'Defensive Midfield'], ['Mid Two', 'Defensive Midfield'],
        ['Wing One', 'Right Wing'], ['Wing Two', 'Left Wing'],
        ['Ten One', 'Attacking Midfield'], ['Ten Two', 'Attacking Midfield'],
        ['Striker', 'Forward'],
      ]),
      substitutes: [],
    };
    const rows = [...new Set(positionOnHalfPitch(side).filter((p) => !p.isGk).map((p) => p.yPct))];
    expect(rows).toHaveLength(5);
    expect(Math.min(...rows)).toBeGreaterThan(10);
    expect(Math.max(...rows)).toBeLessThan(80);
    // The widest gap between consecutive rows leaves room for a shirt + label.
    const sorted = [...rows].sort((a, b) => a - b);
    const tightest = Math.min(...sorted.slice(1).map((y, i) => y - sorted[i]));
    expect(tightest).toBeGreaterThan(10);
  });

  it('falls back to a flat shape when the formation is missing or the XI is partial', () => {
    const partial = {
      teamName: 'Home',
      formation: undefined,
      starters: xi([['Keeper', 'Goalkeeper'], ['Defender', 'Centre Back']]),
      substitutes: [],
    };
    const placed = positionOnHalfPitch(partial);
    expect(placed).toHaveLength(2);
    expect(placed[0].isGk).toBe(true);
    expect(placed[0].xPct).toBe(50);
  });
});
