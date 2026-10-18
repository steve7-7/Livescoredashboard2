import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MatchStatsPanel } from './MatchStatsPanel';
import { MatchLineupsPanel } from './MatchLineupsPanel';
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
