import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { liveMatches, upcomingMatches } from '@/app/data/sportsData';

/**
 * Guards the Match Center rebuild.
 *
 * This page used to compose a parallel set of stale "classic" components that
 * had been missed by the design-token sweep. Those rendered two stacked heroes,
 * triple-nested containers, ~90 hardcoded colours, a bogus `cricket` sport tab,
 * and no `<h1>` at all.
 *
 * The assertions below pin the behaviours that regressed, so a future edit can't
 * quietly reintroduce them.
 */

let mockMatches = liveMatches;
let mockSource = 'api-live';
const mockSetFeed = vi.fn();

vi.mock('@/app/components/sports/ScoreSimulator', () => ({
  useScoreSimulator: () => ({
    matches: mockMatches,
    source: mockSource,
    loading: false,
    error: null,
  }),
}));

vi.mock('@/app/context/AlertsContext', () => ({
  useAlerts: () => ({ setFeed: mockSetFeed }),
}));

vi.mock('@/app/components/sports/AppLayout', () => ({
  useMatchModal: () => ({ onMatchClick: vi.fn() }),
}));

// The shared LiveScores section stars favourite teams, which normally comes from
// FavoriteTeamsProvider (itself nested under AuthProvider). Stubbed here so this
// test stays about Match Center's composition and layout.
vi.mock('@/app/hooks/useFavoriteTeams', () => ({
  useFavoriteTeams: () => ({ favorites: [], replaceFavorites: vi.fn() }),
}));

// UpcomingFixtures polls the edge function through useUpcomingMatches; stubbed
// so this test stays synchronous and about composition, not network fallback.
vi.mock('@/app/components/sports/UpcomingMatchesHook', () => ({
  useUpcomingMatches: () => ({
    matches: upcomingMatches,
    source: 'api-live',
    loading: false,
    error: null,
  }),
}));

const { MatchCenter } = await import('./MatchCenter');

function renderPage(entry = '/matches') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <MatchCenter />
    </MemoryRouter>,
  );
}

afterEach(cleanup);
beforeEach(() => { vi.clearAllMocks(); mockSource = 'api-live'; mockMatches = liveMatches; });

describe('MatchCenter layout', () => {
  it.each(['loading', 'fallback-demo', 'cache'])('does not send %s scores to followed-team alerts', (source) => {
    mockSource = source;
    renderPage();
    expect(mockSetFeed).not.toHaveBeenCalled();
  });

  it('sends only real feed results to followed-team alerts', () => {
    renderPage();
    expect(mockSetFeed).toHaveBeenCalledWith(mockMatches);
  });

  it('renders exactly one h1, and it names the page', () => {
    renderPage();

    const headings = screen.getAllByRole('heading', { level: 1 });
    // The classic page rendered no h1 at all.
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toMatch(/match center/i);
  });

  it('does not stack a second hero banner above the scores', () => {
    const { container } = renderPage();

    // The marketing hero belongs to the dashboard only. Its absence here is the
    // fix for the two-heroes-in-a-row bug.
    expect(screen.queryByText(/every moment/i)).toBeNull();

    // And no full-bleed gradient banner should be repeated inside the page.
    const gradients = container.querySelectorAll(
      '[class*="from-emerald-600"], [class*="from-emerald-500"]',
    );
    expect(gradients).toHaveLength(0);
  });

  it('does not nest its own width container around the sections', () => {
    const { container } = renderPage();

    // Each section brings its own `max-w-7xl` container. A wrapper here used to
    // double the padding and narrow the page versus every other route.
    const sections = container.querySelectorAll('section');
    expect(sections.length).toBeGreaterThanOrEqual(2);

    // The page header carries a container; nothing else should wrap the sections.
    const wrappers = container.querySelectorAll(':scope > div.max-w-7xl, :scope > div.mx-auto.max-w-7xl');
    expect(wrappers).toHaveLength(0);
  });

  it('shows popular leagues above live scores, then fixtures and standings', () => {
    const { container } = renderPage();

    expect(screen.getByRole('heading', { level: 2, name: 'Popular Leagues' })).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: /live scores/i })).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: /upcoming fixtures/i })).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: /standings/i })).toBeDefined();

    // The horizontal strip keeps league links near the top without placing a
    // twelve-card grid ahead of scores on narrow screens.
    const ids = Array.from(container.querySelectorAll('section[id]')).map((s) => s.id);
    expect(ids).toEqual(['popular-leagues', 'live-scores', 'upcoming-fixtures', 'standings']);
  });

  it('passes the unfiltered feed to the league shortcuts for their board counts', () => {
    mockMatches = [
      { ...liveMatches[0], espnLeagueSlug: 'soccer/eng.1' },
      { ...liveMatches[1], espnLeagueSlug: 'soccer/eng.1' },
      { ...liveMatches[2], espnLeagueSlug: 'basketball/nba' },
    ];
    renderPage('/matches?sport=tennis');

    const leagues = screen.getByRole('region', { name: 'Popular Leagues' });
    const premierLeague = within(leagues).getByRole('link', { name: /Premier League/ });
    expect(premierLeague.getAttribute('href')).toBe('/premier-league-live-scores');
    expect(premierLeague.textContent).toContain('2 on the board');
    expect(within(leagues).getByRole('link', { name: /NBA/ }).textContent).toContain('1 on the board');
    expect(within(leagues).queryByRole('link', { name: /View All/ })).toBeNull();
  });

  it('does not advertise a sport the app does not support', () => {
    renderPage();

    // `cricket` came from the stale mock data model; it is not in the Sport type,
    // the header nav, or the live API.
    expect(screen.queryByText(/cricket/i)).toBeNull();
  });

  it('renders the sport filter from the URL', () => {
    // ?sport= is the shareable filter contract; the page must pass it through.
    renderPage('/matches?sport=tennis');

    // The filter is applied, so non-tennis fixtures drop out of the list.
    const heading = screen.getByRole('heading', { level: 2, name: /live scores/i });
    expect(heading).toBeDefined();

    const tennisMatches = mockMatches.filter((m) => m.sport === 'tennis');
    expect(tennisMatches.length).toBeGreaterThan(0);
    // The section reports how many of the filtered matches it is showing.
    expect(screen.getByText(`${tennisMatches.length} matches found`)).toBeDefined();
  });
});
