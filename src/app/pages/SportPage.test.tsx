import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { fetchEspnMatches } from '@/app/services/espnMatches';

vi.mock('@/app/services/espnMatches', () => ({
  fetchEspnMatches: vi.fn(),
}));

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

vi.mock('@/app/components/sports/AppLayout', () => ({
  useMatchModal: () => ({ onMatchClick: vi.fn() }),
}));

const { SportPage } = await import('./SportPage');

const fetchEspnMock = vi.mocked(fetchEspnMatches);

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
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

describe('SportPage', () => {
  it('renders one h1 naming the sport and its seed matches instantly', () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderAt('/sport/hockey');

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toMatch(/hockey scores/i);
    expect(
      screen.getByRole('link', {
        name: /View match centre for Edmonton Oilers versus Colorado Avalanche/i,
      }),
    ).toBeDefined();
  });

  it('shows an unknown sport as a 404', () => {
    fetchEspnMock.mockResolvedValue({ matches: [], leaguesServed: 0 });
    renderAt('/sport/cricket');

    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/not found/i);
    expect(screen.queryByRole('link', { name: /View match centre for/i })).toBeNull();
  });
});
