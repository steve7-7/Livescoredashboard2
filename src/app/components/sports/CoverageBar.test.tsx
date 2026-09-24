import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import CoverageBar from './CoverageBar';
import { ESPN_MATCH_LEAGUES } from '@/app/services/espnMatches';
import { SPORT_LANDINGS, type LiveMatch } from '@/app/data/sportsData';

function m(over: Partial<LiveMatch>): LiveMatch {
  return {
    id: 1,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 0,
    awayScore: 0,
    time: "67'",
    status: 'live',
    homeColor: '#EF0107',
    awayColor: '#034694',
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    ...over,
  };
}

function renderBar(
  matches: LiveMatch[] = [],
  opts: { sport?: 'all' | 'soccer'; onSportChange?: (s: never) => void } = {},
) {
  const onSportChange = opts.onSportChange ?? vi.fn();
  render(
    <MemoryRouter>
      <CoverageBar
        matches={matches}
        sport={opts.sport ?? 'all'}
        onSportChange={onSportChange as (s: never) => void}
      />
    </MemoryRouter>,
  );
  return { onSportChange };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('CoverageBar', () => {
  it('states coverage in registry-derived numbers, never typed constants', () => {
    renderBar();
    const bar = screen.getByTestId('coverage-bar');
    expect(bar.textContent).toContain(
      `${SPORT_LANDINGS.length} sports · ${ESPN_MATCH_LEAGUES.length} competitions tracked`,
    );
    // Nothing is in play in this render — the honest idle line, not a fake.
    expect(screen.getByText('Nothing in play')).toBeTruthy();
  });

  it('shows the idle line when nothing is on the feed', () => {
    renderBar();
    expect(screen.getByText('Nothing in play')).toBeTruthy();
    expect(screen.getByTestId('coverage-bar').textContent).not.toContain('filtered');
  });

  it('reports an active sport filter and can clear it', () => {
    const { onSportChange } = renderBar([m({ status: 'final' })], { sport: 'soccer' });
    expect(screen.getByText(/Board filtered to/)).toBeTruthy();
    expect(screen.getByText(/Board filtered to/).textContent).toContain('Soccer');
    fireEvent.click(screen.getByRole('button', { name: 'Show all sports' }));
    expect(onSportChange).toHaveBeenCalledWith('all');
  });

  it('opens a directory that groups the real board registry by sport', () => {
    renderBar();
    const toggle = screen.getByRole('button', { name: /What we cover/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    // Sample league names and honest "+more" folding where a sport has many
    // boards (soccer carries 160+; the small-slate sports list in full).
    expect(screen.getByText(/Premier League/)).toBeTruthy();
    expect(screen.getAllByText(/\+\d+ more/).length).toBeGreaterThanOrEqual(1);
    const soccerBoards = ESPN_MATCH_LEAGUES.filter((b) => b.sport === 'soccer').length;
    expect(
      screen.getByText(new RegExp(`\\+${soccerBoards - 6} more`)),
    ).toBeTruthy();
    expect(screen.getByText(/Off-season boards list nothing/)).toBeTruthy();
    // Every landing-config sport is represented.
    for (const entry of SPORT_LANDINGS) {
      expect(
        screen.getAllByText(new RegExp(entry.label.split(' ')[0])).length,
        entry.key,
      ).toBeGreaterThan(0);
    }
  });

  it('shows the first-visit ribbon once and remembers the dismissal', () => {
    const { unmount } = render(
      <MemoryRouter>
        <CoverageBar matches={[]} sport="all" onSportChange={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/goal alerts/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Dismiss coverage note/ }));
    expect(screen.queryByText(/goal alerts/)).toBeNull();
    expect(localStorage.getItem('scorehub.coverage-ribbon-dismissed')).toBe('1');
    unmount();

    render(
      <MemoryRouter>
        <CoverageBar matches={[]} sport="all" onSportChange={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/goal alerts/)).toBeNull();
  });
});
