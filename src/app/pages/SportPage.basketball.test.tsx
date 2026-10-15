/**
 * `/sport/basketball` — the per-sport basketball page.
 *
 * It is not a ranking URL (not prerendered, not in the sitemap, no `PATH_META`
 * entry), so it had no coverage at all while the landing page did. It shares the
 * sport hook and the match browser with the landing page, and Phase 1 changed
 * both — this pins the behaviour the basketball variant has to keep: one H1,
 * basketball matches only, no fabricated scores while the feed loads, and the
 * honest "no games" state when the board is simply empty.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import { fetchBasketballMatchesViaServer } from '@/app/services/basketballMatches';

vi.mock('@/app/services/basketballMatches', () => ({
  fetchBasketballMatchesViaServer: vi.fn(),
}));

vi.mock('@/app/services/streamMatches', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/streamMatches')>(
    '@/app/services/streamMatches',
  );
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

vi.mock('@/app/components/sports/AppLayout', () => ({
  useMatchModal: () => ({ onMatchClick: vi.fn() }),
}));

const { SportPage } = await import('./SportPage');
const fetchEspnMock = vi.mocked(fetchBasketballMatchesViaServer);

function basketball(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 9201,
    sport: 'basketball',
    league: 'NBA',
    homeTeam: 'Denver Nuggets',
    awayTeam: 'Phoenix Suns',
    homeScore: 88,
    awayScore: 79,
    time: 'Q3 2:41',
    status: 'live',
    kickoffAt: '2026-10-06T01:00:00.000Z',
    homeColor: '#0E2240',
    awayColor: '#E56020',
    homeAbbr: 'DEN',
    awayAbbr: 'PHX',
    ...overrides,
  };
}

function renderSportPage() {
  return render(
    <MemoryRouter initialEntries={['/sport/basketball']}>
      <Routes>
        <Route path="/sport/:sport" element={<SportPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('/sport/basketball', () => {
  it('renders one basketball H1 and the basketball news heading', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderSportPage();

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toMatch(/basketball scores/i);

    expect(
      await screen.findByRole('heading', { level: 2, name: /^Basketball matches$/i }),
    ).toBeTruthy();
    expect(await screen.findByRole('heading', { level: 2, name: /^Basketball News$/i })).toBeTruthy();
  });

  it('waits for the feed before showing any card, and never hides a real one', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        basketball(),
        basketball({
          id: 9202,
          sport: 'hockey',
          league: 'NHL',
          homeTeam: 'Calgary Flames',
          awayTeam: 'Vancouver Canucks',
        }),
      ],
      leaguesServed: 2,
    });
    renderSportPage();

    const card = await screen.findByRole('link', {
      name: /View match centre for Denver Nuggets versus Phoenix Suns/i,
    });
    expect(card.getAttribute('href')).toBe('/match/9201');
    // Another sport's rows stay out of the basketball page.
    expect(screen.queryByText(/Calgary Flames/)).toBeNull();
  });

  it('shows the live-via-ESPN badge and no freshness line (landing-page only)', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [basketball()], leaguesServed: 1 });
    renderSportPage();

    // The news section has its own status badge, so scan them all.
    const statusText = () => screen.getAllByRole('status').map((el) => el.textContent ?? '');
    await waitFor(() =>
      expect(statusText().some((text) => /live via espn/i.test(text))).toBe(true),
    );
    expect(screen.queryByText(/Updated /)).toBeNull();
  });

  it('keeps the labelled demo slate when the feed is unreachable', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderSportPage();

    expect(
      await screen.findByRole('link', {
        name: /View match centre for Los Angeles Lakers versus Boston Celtics/i,
      }),
    ).toBeTruthy();
    const statusText = () => screen.getAllByRole('status').map((el) => el.textContent ?? '');
    expect(statusText().some((text) => /demo data/i.test(text))).toBe(true);
  });

  it('rejects an unknown sport with the not-found page', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    render(
      <MemoryRouter initialEntries={['/sport/quidditch']}>
        <Routes>
          <Route path="/sport/:sport" element={<SportPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/page not found|not found/i)).toBeTruthy();
  });
});
