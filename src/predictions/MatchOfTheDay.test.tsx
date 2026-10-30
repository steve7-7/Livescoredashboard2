/**
 * The featured pick must be a *real* pick.
 *
 * The card shipped as a fixed mock — Inter Milan vs Juventus, invented points,
 * xG, goals, clean sheets and an invented "Odds Boost 1.35 → 1.40" — and it
 * rendered for anyone with one upcoming tip. These tests assert the opposite
 * contract:
 *
 *   1. the fixture, selection and price come from the tip that was passed in;
 *   2. form pills and tallies appear only when the feed supplied them;
 *   3. nothing appears that the feed cannot back — no boost block, no TV badge,
 *      no xG, no placeholder clubs;
 *   4. with no upcoming tips the section renders nothing at all.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { featuredTip, formStatRows, MatchOfTheDay } from './MatchOfTheDay';
import type { FormStats, Tip } from '@/types/goaledge';

function tip(overrides: Partial<Tip> = {}): Tip {
  return {
    id: 'tip-1',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    league: 'English Premier League',
    country: 'England',
    flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
    matchTime: '1 Nov, 17:30',
    odds: '1.85',
    confidence: 64,
    confidenceLabel: 'Medium',
    prediction: 'Arsenal to win',
    predictionType: '1X2',
    status: 'upcoming',
    isPremium: false,
    tipster: 'Market consensus',
    homeForm: ['W', 'D', 'W', 'L', 'W'],
    awayForm: ['L', 'D', 'L', 'W', 'D'],
    homeFormStats: { played: 5, won: 3, drawn: 1, lost: 1, goalsFor: 9, goalsAgainst: 4, cleanSheets: 2 },
    awayFormStats: { played: 5, won: 1, drawn: 2, lost: 2, goalsFor: 5, goalsAgainst: 7, cleanSheets: 1 },
    ...overrides,
  };
}

const addToSlip = vi.fn();
const view = vi.fn();

function renderCard(tips: Tip[], extra: { inSlip?: boolean; onView?: boolean } = {}) {
  const { container } = render(
    <MatchOfTheDay
      tips={tips}
      onAddToSlip={addToSlip}
      onView={extra.onView === false ? undefined : view}
      inSlip={extra.inSlip}
    />,
  );
  return container;
}

afterEach(() => {
  cleanup();
  addToSlip.mockReset();
  view.mockReset();
});

describe('featuredTip', () => {
  it('picks the highest-confidence upcoming tip', () => {
    const low = tip({ id: 'low', confidence: 41 });
    const high = tip({ id: 'high', confidence: 88 });
    expect(featuredTip([low, high])?.id).toBe('high');
  });

  it('ignores settled tips even when they score higher', () => {
    const settled = tip({ id: 'settled', confidence: 99, status: 'won' });
    const open = tip({ id: 'open', confidence: 55 });
    expect(featuredTip([settled, open])?.id).toBe('open');
  });

  it('keeps feed order on a tie, which is soonest kick-off first', () => {
    const first = tip({ id: 'first', confidence: 60, matchTime: '1 Nov, 15:00' });
    const second = tip({ id: 'second', confidence: 60, matchTime: '1 Nov, 18:00' });
    expect(featuredTip([first, second])?.id).toBe('first');
  });

  it('skips a tip with no team names and returns null when nothing is usable', () => {
    expect(featuredTip([tip({ homeTeam: '' })])).toBeNull();
    expect(featuredTip([])).toBeNull();
    expect(featuredTip([tip({ status: 'lost' })])).toBeNull();
  });
});

describe('formStatRows', () => {
  const home: FormStats = { played: 5, won: 3, drawn: 1, lost: 1, goalsFor: 9, goalsAgainst: 4, cleanSheets: 2 };
  const away: FormStats = { played: 5, won: 1, drawn: 2, lost: 2, goalsFor: 5, goalsAgainst: 7, cleanSheets: 1 };

  it('reports only the fields the feed publishes', () => {
    expect(formStatRows(home, away).map((r) => r.label)).toEqual(['Wins', 'Goals scored', 'Clean sheets']);
    expect(formStatRows(home, away)[0]).toEqual({ label: 'Wins', home: 3, away: 1 });
  });

  it('returns nothing when either side has no stats, so the block is omitted', () => {
    expect(formStatRows(home, null)).toEqual([]);
    expect(formStatRows(undefined, away)).toEqual([]);
    expect(formStatRows(home, { ...away, played: 0 })).toEqual([]);
  });
});

describe('MatchOfTheDay', () => {
  it('features the real fixture, selection and price', () => {
    renderCard([tip({ odds: '1.85', prediction: 'Arsenal to win' })]);
    expect(screen.getByText('Arsenal')).toBeTruthy();
    expect(screen.getByText('Chelsea')).toBeTruthy();
    expect(screen.getByText('Arsenal to win')).toBeTruthy();
    expect(screen.getByText('1.85')).toBeTruthy();
    expect(screen.getByText(/English Premier League/)).toBeTruthy();
  });

  it('shows the confidence the tip states', () => {
    renderCard([tip({ confidence: 64, confidenceLabel: 'Medium' })]);
    expect(screen.getByText(/Top pick · 64%/)).toBeTruthy();
    expect(screen.getByText(/64% · Medium/)).toBeTruthy();
  });

  it('renders the feed form pills and the tallies behind them', () => {
    renderCard([tip()]);
    expect(screen.getAllByTitle('Win').length).toBeGreaterThan(0);
    expect(screen.getByText('3W · 1D · 1L')).toBeTruthy();
    expect(screen.getByText('1W · 2D · 2L')).toBeTruthy();
    // Real per-side totals, not placeholders.
    expect(screen.getByText('9')).toBeTruthy();
    expect(screen.getByText('5')).toBeTruthy();
  });

  it('omits the stat block entirely when the feed carries no form stats', () => {
    renderCard([tip({ homeFormStats: null, awayFormStats: null, homeForm: undefined, awayForm: undefined })]);
    expect(screen.queryByText('Goals scored')).not.toBeTruthy();
    expect(screen.queryByText('Clean sheets')).not.toBeTruthy();
    expect(screen.queryByText('Wins')).not.toBeTruthy();
    // The card itself still renders — it just shows less.
    expect(screen.getByText('Arsenal')).toBeTruthy();
  });

  it('shows a head-to-head line only when the sides have met', () => {
    renderCard([tip({ headToHeadRecord: { games: 6, homeWins: 3, draws: 2, awayWins: 1 } })]);
    expect(screen.getByText(/Head to head in 6 meetings/)).toBeTruthy();

    cleanup();
    renderCard([tip({ headToHeadRecord: null })]);
    expect(screen.queryByText(/Head to head/)).not.toBeTruthy();
  });

  it('no longer prints the invented spotlight content', () => {
    renderCard([tip()]);
    for (const gone of [
      'Inter Milan',
      'Juventus',
      '62 pts',
      '52 pts',
      'xG (Last 5)',
      'BOOSTED',
      'Odds Boost Applied',
      'LIVE ON TV',
      'Double Chance: Home/Draw',
    ]) {
      expect(screen.queryByText(new RegExp(gone.replace(/[().]/g, '\\$&')))).not.toBeTruthy();
    }
    expect(document.body.textContent).not.toContain('1.35');
    expect(document.body.textContent).not.toContain('1.40');
  });

  it('falls back to team initials when a crest is missing', () => {
    renderCard([tip({ homeTeamCrest: undefined, awayTeamCrest: undefined })]);
    // One-word names abbreviate to their first three letters.
    expect(screen.getAllByText(/ARS/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/CHE/).length).toBeGreaterThan(0);
  });

  it('adds the featured tip itself to the slip', () => {
    const featured = tip({ id: 'featured' });
    renderCard([featured]);
    screen.getByRole('button', { name: /Add to Bet Slip/ }).click();
    expect(addToSlip).toHaveBeenCalledTimes(1);
    expect(addToSlip.mock.calls[0][0].id).toBe('featured');
  });

  it('opens the detail drawer for the featured tip', () => {
    const featured = tip({ id: 'featured' });
    renderCard([featured]);
    screen.getByRole('button', { name: /Full Analysis/ }).click();
    expect(view.mock.calls[0][0].id).toBe('featured');
  });

  it('hides the analysis button when the board passes no handler', () => {
    renderCard([tip()], { onView: false });
    expect(screen.queryByRole('button', { name: /Full Analysis/ })).not.toBeTruthy();
  });

  it('marks a pick already on the slip', () => {
    renderCard([tip()], { inSlip: true });
    expect(screen.getByRole('button', { name: /On your slip/ })).toBeTruthy();
  });

  it('renders nothing when no tip is upcoming', () => {
    const { container } = render(
      <MatchOfTheDay tips={[]} onAddToSlip={addToSlip} onView={view} />,
    );
    expect(container.firstChild).toBeNull();
  });
});
