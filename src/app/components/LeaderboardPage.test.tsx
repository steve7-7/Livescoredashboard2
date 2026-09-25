import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LeaderboardPage } from './LeaderboardPage';

afterEach(cleanup);

describe('predictor leaderboard', () => {
  it('shows verified rankings as unavailable rather than a fabricated leaderboard', () => {
    render(<LeaderboardPage />);
    expect(screen.getByRole('heading', { name: 'No verified rankings yet' })).toBeTruthy();
    expect(screen.queryByText('The Oracle')).toBeNull();
    expect(screen.queryByText('78.5%')).toBeNull();
    // The former time and sport filters did not filter the sample results.
    expect(screen.queryByRole('button', { name: /this week|this month|all time/i })).toBeNull();
  });

  it('reveals clearly labelled fictional samples only on request, without profile links', () => {
    render(<LeaderboardPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Preview sample rankings' }));
    expect(screen.getByText(/Demo only — these 10 profiles/)).toBeTruthy();
    expect(screen.getByText('The Oracle')).toBeTruthy();
    expect(screen.getByText('78.5%')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /The Oracle/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Hide sample rankings' }));
    expect(screen.queryByText('The Oracle')).toBeNull();
  });
});
