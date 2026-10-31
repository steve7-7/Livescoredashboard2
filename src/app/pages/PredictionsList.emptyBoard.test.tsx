/**
 * The board's empty slot.
 *
 * A date query that returns nothing used to end the page's main section with
 * "No matches found" — while the Sure Bets feed, already loaded for the hero,
 * held today's picks. This pins the two shapes that decision has to keep
 * honest:
 *
 *   1. board empty, Sure Bets has picks  → the full Sure Bets section fills the
 *      board slot, and the empty panel is not drawn;
 *   2. board empty, Sure Bets empty too  → the empty panel comes back, because
 *      that is when "there is nothing here" is actually true.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const getPredictions = vi.fn();
const getFederations = vi.fn();
const getMarkets = vi.fn();
const getBetigoloHistory = vi.fn();
const fetchSupabaseApi = vi.fn();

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

vi.mock('../services/supabaseApi', () => ({
  fetchSupabaseApi: (...args: unknown[]) => fetchSupabaseApi(...args),
}));

// Crest enrichment is real network I/O and irrelevant here. The factory keeps
// every other export the page imports (`flagcdnFlagForLeague` is read by the
// hero) — a partial mock here fails the whole page, not just the artwork.
vi.mock('../services/espnPredictionAssets', async () => {
  const actual = await vi.importActual<typeof import('../services/espnPredictionAssets')>(
    '../services/espnPredictionAssets'
  );
  return { ...actual, attachPredictionAssets: (rows: any[]) => Promise.resolve(rows) };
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

const SURE_BETS = {
  pagination: { no_of_docs_total: 1, no_of_docs_in_page: 10, page: 1 },
  matches: [
    {
      id: 'sb-1',
      home_team: 'Atalanta',
      away_team: 'Bologna',
      date: '2026-10-31',
      date_time: '2026-10-31T18:30:00Z',
      league: 'ita.1',
      league_name: 'Serie A',
      prediction: '1',
      prediction_odd: 1.72,
      prediction_probability: 71,
      is_finished: false,
    },
  ],
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/predictions']}>
      <PredictionsList />
    </MemoryRouter>
  );
}

beforeEach(() => {
  getPredictions.mockReset();
  getFederations.mockReset();
  getMarkets.mockReset();
  getBetigoloHistory.mockReset();
  fetchSupabaseApi.mockReset();

  getPredictions.mockResolvedValue({ data: [], error: null });
  getFederations.mockResolvedValue({ data: [] });
  getMarkets.mockResolvedValue({ data: [] });
  getBetigoloHistory.mockResolvedValue({ data: [], error: null, rawResponse: null });
  fetchSupabaseApi.mockImplementation((service: string) =>
    service === 'sureBetsLeagues' ? Promise.resolve({ league: [] }) : Promise.resolve(SURE_BETS)
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('PredictionsList empty board', () => {
  it('fills the board slot with the full Sure Bets section instead of an empty panel', async () => {
    renderPage();

    await waitFor(() =>
      expect(screen.getByTestId('board-sure-bets')).toBeTruthy(),
    );

    // The section's own heading, subtitle and card are all there — the full
    // section, not a bare "sure bets available" teaser.
    expect(screen.getByRole('heading', { name: 'Sure bets' })).toBeTruthy();
    expect(
      screen.getByText(/High-confidence picks from the Sure Bets feed/),
    ).toBeTruthy();
    expect(await screen.findByText('Atalanta')).toBeTruthy();

    // The dead-end panel is gone.
    expect(screen.queryByText('No matches found')).toBeNull();
  });

  it('still says there is nothing when both feeds come back empty', async () => {
    fetchSupabaseApi.mockImplementation((service: string) =>
      service === 'sureBetsLeagues'
        ? Promise.resolve({ league: [] })
        : Promise.resolve({ pagination: { no_of_docs_total: 0 }, matches: [] })
    );

    renderPage();

    await waitFor(() => expect(screen.getByText('No matches found')).toBeTruthy());
    expect(screen.queryByTestId('board-sure-bets')).toBeNull();
  });

  it('renders the section once, not twice, when the board has picks', async () => {
    getPredictions.mockResolvedValue({
      data: [
        {
          id: 44,
          home_name: 'Feyenoord',
          away_name: 'VVV-Venlo',
          start_date: '2026-10-31T19:00:00Z',
          competition_name: 'Eredivisie',
          prediction: '1',
          probability: 0.54,
          odds: { '1': 1.22, X: 6.1, '2': 12.2 },
          market: 'gg',
          federation: 'Worldwide',
        },
      ],
      error: null,
    });

    const { container } = renderPage();

    await waitFor(() =>
      expect(container.querySelectorAll('[data-prediction-id]').length).toBe(1),
    );
    await waitFor(() =>
      expect(screen.getAllByRole('heading', { name: 'Sure bets' })).toHaveLength(1),
    );
    // Below the board, not inside its slot.
    expect(screen.queryByTestId('board-sure-bets')).toBeNull();
  });
});
