import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const getPredictions = vi.fn();
const getFederations = vi.fn();
const getMarkets = vi.fn();
const getBetigoloHistory = vi.fn();

vi.mock('../services/footballApi', async () => {
  const actual = await vi.importActual<typeof import('../services/footballApi')>(
    '../services/footballApi'
  );
  return {
    ...actual,
    getPredictions: (...args: unknown[]) => getPredictions(...args),
    getFederations: () => getFederations(),
    getMarkets: () => getMarkets(),
  };
});

vi.mock('../services/betigoloApi', async () => {
  const actual = await vi.importActual<typeof import('../services/betigoloApi')>(
    '../services/betigoloApi'
  );
  return { ...actual, getBetigoloHistory: () => getBetigoloHistory() };
});

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));

vi.mock('../hooks/useSavedPredictions', () => ({
  useSavedPredictions: () => ({
    isSaved: () => false,
    toggleSaved: vi.fn(),
    savedPredictions: new Set<string>(),
    loading: false,
  }),
}));

const { PredictionsList } = await import('./PredictionsList');

const LIVEDEV = {
  id: 11,
  home_name: 'Feyenoord',
  away_name: 'VVV-Venlo',
  start_date: '2026-08-30T19:00:00Z',
  competition_name: 'Eredivisie',
  prediction: '1',
  probability: 0.54,
  odds: { '1': 1.22, X: 6.1, '2': 12.2 },
  market: 'gg',
  federation: 'Worldwide',
};

const PREMIER = {
  ...LIVEDEV,
  id: 12,
  home_name: 'Arsenal',
  away_name: 'Chelsea',
  competition_name: 'Premier League',
  prediction: '2',
  odds: { '1': 2.4, X: 3.3, '2': 2.9 },
};

const SERIE_A = {
  ...LIVEDEV,
  id: 13,
  home_name: 'Inter',
  away_name: 'Milan',
  competition_name: 'Serie A',
};

async function renderPage() {
  const utils = render(
    <MemoryRouter initialEntries={['/predictions']}>
      <PredictionsList />
    </MemoryRouter>
  );
  await waitFor(() => expect(utils.container.querySelectorAll('[data-prediction-id]').length).toBe(3));
  return utils;
}

describe('PredictionsList league board', () => {
  beforeEach(() => {
    getPredictions.mockReset();
    getFederations.mockReset();
    getMarkets.mockReset();
    getBetigoloHistory.mockReset();
    getPredictions.mockResolvedValue({ data: [LIVEDEV, PREMIER, SERIE_A], error: null });
    getFederations.mockResolvedValue({ data: [] });
    getMarkets.mockResolvedValue({ data: [] });
    getBetigoloHistory.mockResolvedValue({ data: [], error: null, rawResponse: null });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('lists every league on the feed with its own count', async () => {
    await renderPage();

    const board = screen.getByRole('group', { name: 'Leagues on the board' });
    expect(board.textContent).toContain('3 picks across 3 leagues');
    expect(within(board).getByRole('button', { name: 'Eredivisie — 1 pick' })).toBeTruthy();
    expect(within(board).getByRole('button', { name: 'Premier League — 1 pick' })).toBeTruthy();
    expect(within(board).getByRole('button', { name: 'Serie A — 1 pick' })).toBeTruthy();
    expect(
      within(board).getByRole('button', { name: 'All leagues — 3 picks' }).getAttribute('aria-pressed')
    ).toBe('true');
  });

  it('narrows the grid to the picked league and clears on a second click', async () => {
    const { container } = await renderPage();
    const board = screen.getByRole('group', { name: 'Leagues on the board' });
    const chip = within(board).getByRole('button', { name: 'Premier League — 1 pick' });

    fireEvent.click(chip);
    await waitFor(() =>
      expect(container.querySelectorAll('[data-prediction-id]')).toHaveLength(1)
    );
    expect(container.querySelector('[data-prediction-id]')?.getAttribute('data-prediction-id')).toBe('api-12');
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    // The counts stay honest while the filter is applied.
    expect(board.textContent).toContain('3 picks across 3 leagues');

    fireEvent.click(chip);
    await waitFor(() =>
      expect(container.querySelectorAll('[data-prediction-id]')).toHaveLength(3)
    );
    expect(chip.getAttribute('aria-pressed')).toBe('false');
  });

  it('stays out of the way when the feed carries a single league', async () => {
    getPredictions.mockResolvedValue({ data: [LIVEDEV], error: null });
    const { container } = render(
      <MemoryRouter initialEntries={['/predictions']}>
        <PredictionsList />
      </MemoryRouter>
    );
    await waitFor(() => expect(container.querySelector('[data-prediction-id]')).toBeTruthy());

    expect(screen.queryByRole('group', { name: 'Leagues on the board' })).toBeNull();
  });
});
