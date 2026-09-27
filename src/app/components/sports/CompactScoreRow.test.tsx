import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import { CompactScoreRow } from './CompactScoreRow';

const baseMatch: LiveMatch = {
  id: 1, sport: 'soccer', league: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
  homeAbbr: 'ARS', awayAbbr: 'CHE', homeColor: '#c8102e', awayColor: '#144481',
  homeScore: 0, awayScore: 0, status: 'live', time: "12'",
};

function Row({ match }: { match: LiveMatch }) {
  return (
    <MemoryRouter>
      <CompactScoreRow
        match={match}
        isFavorite={false}
        onToggleFavorite={vi.fn()}
        onClick={vi.fn()}
        testId="row"
      />
    </MemoryRouter>
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('match row goal flash', () => {
  it('flashes only when a refreshed score actually moves', () => {
    vi.useFakeTimers();
    const { rerender, getByTestId } = render(<Row match={baseMatch} />);
    // Mounting is not a goal.
    expect(getByTestId('row').className).not.toContain('goal-flash');

    // A refresh that moves the score washes the row…
    rerender(<Row match={{ ...baseMatch, homeScore: 1 }} />);
    expect(getByTestId('row').className).toContain('goal-flash');

    // …and settles after the flash window.
    act(() => {
      vi.advanceTimersByTime(4100);
    });
    expect(getByTestId('row').className).not.toContain('goal-flash');

    // A no-change refresh never flashes again.
    rerender(<Row match={{ ...baseMatch, homeScore: 1 }} />);
    expect(getByTestId('row').className).not.toContain('goal-flash');
  });

  it('re-arms when a second goal arrives mid-flash', () => {
    vi.useFakeTimers();
    const { rerender, getByTestId } = render(<Row match={baseMatch} />);
    rerender(<Row match={{ ...baseMatch, homeScore: 1 }} />);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    rerender(<Row match={{ ...baseMatch, homeScore: 2 }} />);
    expect(getByTestId('row').className).toContain('goal-flash');
    act(() => {
      vi.advanceTimersByTime(4100);
    });
    expect(getByTestId('row').className).not.toContain('goal-flash');
  });
});
