import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { fetchEspnMatches } from '@/app/services/espnMatches';
import { LiveMatch } from '@/app/data/sportsData';
import { SportsLandingPage } from './SportsLandingPage';

vi.mock('@/app/services/espnMatches', () => ({
  fetchEspnMatches: vi.fn(),
}));

// The stream-listing supplement is a separate quota-limited product; keep the
// page tests offline with an empty listing.
vi.mock('@/app/services/streamMatches', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/streamMatches')>(
    '@/app/services/streamMatches',
  );
  return { ...actual, fetchStreamListingMatches: vi.fn().mockResolvedValue([]) };
});

// The match browser's odds hook polls the odds edge function; the odds feed
// itself is covered by useMatchOdds tests, so it stays stubbed here.
vi.mock('@/app/services/matchOdds', () => ({
  fetchOdds: vi.fn(async () => ({
    success: false,
    bookmaker: '',
    oddsType: 'prematch',
    matches: [],
    error: 'mocked',
  })),
}));

// The per-sport news section below the matches; empty league sets keep the
// hook on seeded headlines so these tests stay offline.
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

const fetchEspnMock = vi.mocked(fetchEspnMatches);

function live(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 9001,
    sport: 'hockey',
    league: 'NHL',
    homeTeam: 'Edmonton Oilers',
    awayTeam: 'Colorado Avalanche',
    homeScore: 3,
    awayScore: 2,
    time: 'P3 12:00',
    status: 'live',
    kickoffAt: '2026-09-20T16:30:00.000Z',
    homeColor: '#FF4C00',
    awayColor: '#6F263D',
    homeAbbr: 'EDM',
    awayAbbr: 'COL',
    ...overrides,
  };
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SportsLandingPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('SportsLandingPage match cards', () => {
  it('shows loading before explicitly labelled sample cards appear', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderAt('/football-live-scores');

    expect(screen.getByText('Updating live data…')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Manchester City versus Liverpool/i })).toBeNull();
    const card = await screen.findByRole('link', {
      name: /View match centre for Manchester City versus Liverpool/i,
    });
    expect(screen.getByText('Demo data — live feed unavailable')).toBeTruthy();

    expect(card).toBeTruthy();
    expect(card.getAttribute('href')).toMatch(/^\/match\//);
  });

  it('replaces the seed snapshot with live feed matches filtered to the page sport', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live(),
        live({
          id: 9002,
          sport: 'basketball',
          league: 'NBA',
          homeTeam: 'Los Angeles Lakers',
          awayTeam: 'Boston Celtics',
        }),
      ],
      leaguesServed: 2,
    });
    renderAt('/nhl-scores');

    // The real feed must be the first result; never flash seed matches before it resolves.
    await waitFor(() => {
      const card = screen.getByRole('link', {
        name: /View match centre for Edmonton Oilers versus Colorado Avalanche/i,
      });
      expect(card.getAttribute('href')).toBe('/match/9001');
    });
    // The NBA match belongs to another page.
    expect(
      screen.queryByRole('link', { name: /Los Angeles Lakers versus Boston Celtics/i }),
    ).toBeNull();
  });

  it('keeps the seed snapshot when the live feed has nothing for the page sport', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({
          id: 9003,
          sport: 'soccer',
          league: 'La Liga',
          homeTeam: 'Real Madrid',
          awayTeam: 'Barcelona',
        }),
      ],
      leaguesServed: 1,
    });
    renderAt('/tennis-scores');

    // ESPN carries no tennis — the seeded tennis snapshot stays put.
    const card = await screen.findByRole('link', {
      name: /View match centre for C\. Alcaraz versus N\. Djokovic/i,
    });
    expect(card).toBeTruthy();
    expect(screen.queryByText(/Real Madrid/)).toBeNull();
  });

  it('shows NFL live-feed matches on the NFL page and excludes college football', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({
          id: 9005,
          sport: 'football',
          // The live feed stamps ESPN's full league name (scoreboard
          // leagues[0].name) — not the short "NFL" label the seeds use.
          league: 'National Football League',
          homeTeam: 'Kansas City Chiefs',
          awayTeam: 'Buffalo Bills',
          homeAbbr: 'KC',
          awayAbbr: 'BUF',
        }),
        live({
          id: 9006,
          sport: 'football',
          league: 'College Football',
          homeTeam: 'Georgia Bulldogs',
          awayTeam: 'Alabama Crimson Tide',
          homeAbbr: 'UGA',
          awayAbbr: 'ALA',
        }),
      ],
      leaguesServed: 2,
    });
    renderAt('/nfl-scores');

    // No seed matchup appears while the real feed is loading.
    await waitFor(() => {
      const card = screen.getByRole('link', {
        name: /View match centre for Kansas City Chiefs versus Buffalo Bills/i,
      });
      expect(card.getAttribute('href')).toBe('/match/9005');
    });
    expect(
      screen.queryByRole('link', { name: /Georgia Bulldogs versus Alabama Crimson Tide/i }),
    ).toBeNull();
  });

  it('treats live NFL rows as live — whatever label the feed stamps them with', async () => {
    // Regression: the page used to filter with `league === 'NFL'`, which the
    // real feed ("National Football League") never matched — so the NFL page
    // silently stayed on its demo fallback during live games.
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({
          id: 9020,
          sport: 'football',
          league: 'National Football League',
          homeTeam: 'Kansas City Chiefs',
          awayTeam: 'Buffalo Bills',
          homeAbbr: 'KC',
          awayAbbr: 'BUF',
        }),
        live({
          id: 9021,
          sport: 'football',
          league: 'NFL',
          homeTeam: 'Dallas Cowboys',
          awayTeam: 'Philadelphia Eagles',
          homeAbbr: 'DAL',
          awayAbbr: 'PHI',
        }),
      ],
      leaguesServed: 2,
    });
    renderAt('/nfl-scores');

    await waitFor(() => {
      expect(
        screen.getByRole('link', { name: /View match centre for Kansas City Chiefs versus Buffalo Bills/i }),
      ).toBeTruthy();
    });
    expect(
      screen.getByRole('link', { name: /View match centre for Dallas Cowboys versus Philadelphia Eagles/i }),
    ).toBeTruthy();
    // Live rows must not be replaced by the seeded demo slate (e.g. 49ers–Seahawks).
    expect(screen.queryByText(/San Francisco 49ers/)).toBeNull();
  });

  it('labels scheduled live-feed matches as upcoming instead of live', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({
          id: 9004,
          sport: 'baseball',
          league: 'MLB',
          homeTeam: 'Chicago Cubs',
          awayTeam: 'St. Louis Cardinals',
          homeAbbr: 'CHC',
          awayAbbr: 'STL',
          homeScore: 0,
          awayScore: 0,
          time: '19:05 ET',
          status: 'scheduled',
        }),
      ],
      leaguesServed: 1,
    });
    renderAt('/mlb-scores');

    const card = await screen.findByRole('link', {
      name: /View match centre for Chicago Cubs versus St. Louis Cardinals/i,
    });
    expect(card.textContent).toContain('Upcoming');
    expect(card.textContent).not.toContain('Live');
  });
});
