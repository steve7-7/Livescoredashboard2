import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import { ScoreUpdates } from './ScoreUpdates';

vi.mock('./sports/HeroSection', () => ({
  LiveMatchTicker: () => <div data-testid="live-ticker">Live match cards</div>,
}));

vi.mock('./LiveTickerStrip', () => ({
  LiveTickerStrip: ({ mode }: { mode: string }) => (
    <div data-testid={`${mode}-ticker`}>{mode} fixture cards</div>
  ),
}));

vi.mock('./RecentResultsSlider', () => ({
  RecentResultsSlider: () => <div data-testid="results-slider">Settled result cards</div>,
}));

afterEach(cleanup);

const matches: LiveMatch[] = [
  {
    id: 1,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Manchester City',
    awayTeam: 'Liverpool',
    homeScore: 2,
    awayScore: 1,
    time: "72'",
    status: 'live',
    homeColor: '#6CABDD',
    awayColor: '#C8102E',
    homeAbbr: 'MCI',
    awayAbbr: 'LIV',
  },
];

const renderScoreUpdates = (testMatches = matches) =>
  render(
    <MemoryRouter>
      <ScoreUpdates matches={testMatches} onMatchClick={vi.fn()} />
    </MemoryRouter>
  );

describe('ScoreUpdates', () => {
  it('shows one shared panel with the live view selected by default', () => {
    renderScoreUpdates();

    expect(screen.getByRole('heading', { name: 'Match center updates' })).toBeTruthy();
    expect(screen.getByRole('tablist', { name: 'Score update views' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Live now/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('live-ticker')).toBeTruthy();
    expect(screen.queryByTestId('upcoming-ticker')).toBeNull();
    expect(screen.queryByTestId('results-slider')).toBeNull();
  });

  it('switches the active content without stacking another ticker section', () => {
    renderScoreUpdates();

    fireEvent.click(screen.getByRole('tab', { name: /Upcoming/ }));
    expect(screen.getByRole('tab', { name: /Upcoming/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('upcoming-ticker')).toBeTruthy();
    expect(screen.queryByTestId('live-ticker')).toBeNull();
    expect(screen.queryByTestId('results-slider')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Results/ }));
    expect(screen.getByTestId('results-slider')).toBeTruthy();
    expect(screen.queryByTestId('upcoming-ticker')).toBeNull();
    expect(screen.getByRole('link', { name: 'View all results' }).getAttribute('href')).toBe('/results');
  });

  it('shows an honest empty state when no match is live', () => {
    renderScoreUpdates(matches.map((match) => ({ ...match, status: 'final' })));

    expect(screen.getByText('No live matches right now')).toBeTruthy();
    expect(screen.queryByTestId('live-ticker')).toBeNull();
  });
});
