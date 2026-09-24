import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { UpcomingMatch } from '@/app/data/sportsData';

/**
 * Guards the UpcomingFixtures section.
 *
 * The section exists because `seoMeta` for /matches promises "upcoming fixtures"
 * but the page never rendered any, while a complete `useUpcomingMatches()` hook
 * sat unused. These assertions cover the grouping contract, both filters, the
 * demo-data disclosure, and the empty state.
 */

const fixtures: UpcomingMatch[] = [
  {
    id: 1,
    sport: 'soccer',
    league: 'Champions League',
    homeTeam: 'PSG',
    awayTeam: 'Arsenal',
    date: 'Mar 9',
    time: '3:00 PM',
    venue: 'Parc des Princes',
    homeAbbr: 'PSG',
    awayAbbr: 'ARS',
    odds: { home: '+120', draw: '+240', away: '+180' },
  },
  {
    id: 2,
    sport: 'basketball',
    league: 'NBA',
    homeTeam: 'Brooklyn Nets',
    awayTeam: 'New York Knicks',
    date: 'Mar 9',
    time: '7:30 PM',
    venue: 'Barclays Center',
    homeAbbr: 'BKN',
    awayAbbr: 'NYK',
    odds: { home: '+5.5', away: '-5.5' },
  },
  {
    id: 3,
    sport: 'football',
    league: 'NFL',
    homeTeam: 'Green Bay Packers',
    awayTeam: 'Chicago Bears',
    date: 'Mar 8',
    time: '1:00 PM',
    venue: 'Lambeau Field',
    homeAbbr: 'GB',
    awayAbbr: 'CHI',
  },
];

let mockSource = 'api-live';
let mockMatches: UpcomingMatch[] = fixtures;

vi.mock('./UpcomingMatchesHook', () => ({
  useUpcomingMatches: () => ({
    matches: mockMatches,
    source: mockSource,
    loading: false,
    error: null,
  }),
}));

const { default: UpcomingFixtures } = await import('./UpcomingFixtures');

function renderSection(activeSport: UpcomingMatch['sport'] | 'all' = 'all', searchQuery = '') {
  return render(<UpcomingFixtures activeSport={activeSport} searchQuery={searchQuery} />);
}

afterEach(cleanup);
beforeEach(() => {
  mockSource = 'api-live';
  mockMatches = fixtures;
});

describe('UpcomingFixtures', () => {
  it('shows a loading state instead of invented fixtures before the feed responds', () => {
    mockSource = 'loading';
    mockMatches = [];
    renderSection();
    expect(screen.getByRole('status').textContent).toContain('Loading upcoming fixtures');
    expect(screen.queryByText('Green Bay Packers')).toBeNull();
    expect(screen.queryByText('No upcoming fixtures')).toBeNull();
  });

  it('renders a labelled section heading and the fixture count', () => {
    const { container } = renderSection();

    expect(screen.getByRole('heading', { level: 2, name: /upcoming fixtures/i })).toBeTruthy();
    expect(screen.getByText('3 fixtures scheduled')).toBeTruthy();
    expect(container.querySelector('#upcoming-fixtures')).toBeTruthy();
  });

  it('groups fixtures under their date label instead of sorting the labels', () => {
    renderSection();

    // "Mar 9" must come first because the feed is already in date order — a
    // lexical sort would place "Mar 9" after "Mar 8" ... and "Mar 10" before it.
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(['Mar 9', 'Mar 8']);

    // PSG renders twice (name + abbreviation badge), so match on the collection.
    expect(screen.getAllByText('PSG').length).toBeGreaterThan(0);
    expect(screen.getByText('Green Bay Packers')).toBeTruthy();
  });

  it('renders odds only when the fixture carries them', () => {
    const { container } = renderSection();

    const cards = container.querySelectorAll('article');
    const withOdds = Array.from(cards).find((card) => card.textContent?.includes('PSG'))!;
    const withoutOdds = Array.from(cards).find((card) =>
      card.textContent?.includes('Green Bay Packers'),
    )!;

    expect(within(withOdds as HTMLElement).getByText('+120')).toBeTruthy();
    expect(within(withOdds as HTMLElement).getByText('+240')).toBeTruthy();
    expect(withoutOdds.textContent).not.toMatch(/\+120/);
  });

  it('filters by the active sport from the URL', () => {
    renderSection('basketball');

    expect(screen.getByText('Brooklyn Nets')).toBeTruthy();
    expect(screen.queryAllByText('PSG')).toHaveLength(0);
    expect(screen.queryByText('Green Bay Packers')).toBeNull();
    expect(screen.getByText('1 fixture scheduled')).toBeTruthy();
  });

  it('matches the search query against teams and league', () => {
    const { unmount } = renderSection('all', 'arsenal');
    expect(screen.getAllByText('PSG').length).toBeGreaterThan(0);
    expect(screen.queryByText('Brooklyn Nets')).toBeNull();
    unmount();

    renderSection('all', 'nba');
    expect(screen.getByText('Brooklyn Nets')).toBeTruthy();
    expect(screen.queryAllByText('PSG')).toHaveLength(0);
  });

  it('shows the empty state when filters exclude everything', () => {
    renderSection('baseball');

    expect(screen.getByText('No upcoming fixtures')).toBeTruthy();
    // The count stays visible and reads zero, matching the LiveScores section.
    expect(screen.getByText('0 fixtures scheduled')).toBeTruthy();
  });

  it('discloses demo data so seed fixtures are not mistaken for a real schedule', () => {
    const { unmount } = renderSection();
    expect(screen.queryByText('Demo schedule')).toBeNull();
    unmount();

    mockSource = 'fallback-demo';
    renderSection();
    expect(screen.getByText('Demo schedule')).toBeTruthy();
  });
});
