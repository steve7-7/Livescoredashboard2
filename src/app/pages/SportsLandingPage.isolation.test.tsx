/**
 * Section-level error isolation on the basketball landing page.
 *
 * The page is a search landing surface: a crash while rendering the match list
 * or the news rail must never blank the H1 and the crawlable copy around it,
 * and must never take the other section down with it. Both failure modes are
 * simulated by making one section throw during render.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

/** Which section is forced to explode in this test. */
const state: { throws: 'hook' | 'news' | 'none' } = { throws: 'none' };

vi.mock('@/app/services/espnMatches', () => ({
  fetchEspnMatches: vi.fn(async () => ({ matches: [], leaguesServed: 1 })),
}));
vi.mock('@/app/services/streamMatches', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/app/services/streamMatches')>();
  return { ...actual, fetchStreamListingMatches: vi.fn().mockResolvedValue([]) };
});
vi.mock('@/app/services/matchOdds', () => ({
  fetchOdds: vi.fn(async () => ({
    success: false,
    bookmaker: '',
    oddsType: 'prematch',
    matches: [],
    error: 'mocked',
  })),
}));
vi.mock('@/app/services/espnNews', () => ({
  fetchEspnNews: vi.fn(),
  ESPN_NEWS_LEAGUES_BY_SPORT: {
    soccer: [],
    basketball: [],
    football: [],
    baseball: [],
    hockey: [],
    tennis: [],
  },
}));

vi.mock('@/app/hooks/useSportPageMatches', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/app/hooks/useSportPageMatches')>();
  return {
    ...actual,
    useSportPageMatches: (...args: Parameters<typeof actual.useSportPageMatches>) => {
      if (state.throws === 'hook') throw new Error('feed exploded');
      return actual.useSportPageMatches(...args);
    },
  };
});

vi.mock('@/app/components/sports/SportNewsSection', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/app/components/sports/SportNewsSection')>();
  const MaybeThrowing = (props: Parameters<typeof actual.SportNewsSection>[0]) => {
    if (state.throws === 'news') throw new Error('news exploded');
    return actual.SportNewsSection(props);
  };
  // The landing page imports the default export; the named one is kept for any
  // module that uses it.
  return { ...actual, SportNewsSection: actual.SportNewsSection, default: MaybeThrowing };
});

const { SportsLandingPage } = await import('./SportsLandingPage');

function renderNbaScores() {
  return render(
    <MemoryRouter initialEntries={['/nba-scores']}>
      <SportsLandingPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  state.throws = 'none';
  // The boundary logs the caught error by design; keep the test output clean.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('/nba-scores section isolation', () => {
  it('keeps the H1, the crawlable copy and the news rail when the match list crashes', async () => {
    state.throws = 'hook';
    renderNbaScores();

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('NBA Scores');
    expect(screen.getByText('Basketball coverage')).toBeTruthy();
    expect(screen.getByText(/Couldn't load the basketball scores section/)).toBeTruthy();
    // The rest of the page is still there: jump nav and the news heading.
    expect(screen.getByRole('navigation', { name: 'Jump to section' })).toBeTruthy();
    expect(await screen.findByRole('heading', { level: 2, name: /^NBA News$/i })).toBeTruthy();
  });

  it('keeps the match list when only the news rail crashes', async () => {
    state.throws = 'news';
    renderNbaScores();

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('NBA Scores');
    expect(
      await screen.findByRole('heading', { level: 2, name: /^Basketball matches$/i }),
    ).toBeTruthy();
    expect(screen.getByText(/Couldn't load the basketball news section/)).toBeTruthy();
  });

  it('renders both sections when nothing fails', async () => {
    renderNbaScores();

    expect(
      await screen.findByRole('heading', { level: 2, name: /^Basketball matches$/i }),
    ).toBeTruthy();
    expect(await screen.findByRole('heading', { level: 2, name: /^NBA News$/i })).toBeTruthy();
    expect(screen.queryByText(/Couldn't load/)).toBeNull();
  });
});
